import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseIntPipe, Post, Query,
} from '@nestjs/common';
import { Prisma, Role, StockMoveType, SupervisorStockMoveType } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsInt, IsOptional, IsString, MaxLength, Min, MinLength, NotEquals, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { pageArgs, paged } from '../common/pagination';
import { isSupervisor } from '../common/team';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { changeMainStock, crossed, LowAlert, notifyLowStock } from './main-stock';

type Tx = Prisma.TransactionClient;

/** زيادة رصيد صنف في مخزن مدير الفنيين وتسجيل الحركة */
export async function addSupervisorStock(
  tx: Tx,
  d: { supervisorId: number; itemId: number; qty: number; type: SupervisorStockMoveType; createdById: number; note?: string | null },
) {
  await tx.supervisorStock.upsert({
    where: { supervisorId_itemId: { supervisorId: d.supervisorId, itemId: d.itemId } },
    create: { supervisorId: d.supervisorId, itemId: d.itemId, qty: d.qty },
    update: { qty: { increment: d.qty } },
  });
  await tx.supervisorStockMovement.create({
    data: { supervisorId: d.supervisorId, itemId: d.itemId, type: d.type, qty: d.qty, createdById: d.createdById, note: d.note || null },
  });
}

/** خصم من مخزن مدير الفنيين (تحديث مشروط عشان الرصيد ميبقاش بالسالب) */
export async function takeSupervisorStock(
  tx: Tx,
  d: { supervisorId: number; itemId: number; qty: number; itemName: string; type: SupervisorStockMoveType; createdById: number; technicianId?: number; note?: string | null },
) {
  const r = await tx.supervisorStock.updateMany({
    where: { supervisorId: d.supervisorId, itemId: d.itemId, qty: { gte: d.qty } },
    data: { qty: { decrement: d.qty } },
  });
  if (r.count === 0) throw new BadRequestException(`رصيد مخزن المدير لا يكفي للصنف: ${d.itemName}`);
  await tx.supervisorStockMovement.create({
    data: { supervisorId: d.supervisorId, itemId: d.itemId, type: d.type, qty: -d.qty, technicianId: d.technicianId, createdById: d.createdById, note: d.note || null },
  });
  const b = await tx.supervisorStock.findUniqueOrThrow({
    where: { supervisorId_itemId: { supervisorId: d.supervisorId, itemId: d.itemId } },
    include: { item: { select: { name: true, unit: true, minStock: true } } },
  });
  return crossed(b.qty + d.qty, b.qty, b.item.minStock)
    ? { itemId: d.itemId, name: b.item.name, unit: b.item.unit, qty: b.qty, min: b.item.minStock, supervisorId: d.supervisorId }
    : null;
}

class StockLineDto {
  @Type(() => Number) @IsInt() itemId!: number;
  @Type(() => Number) @IsInt() @Min(1, { message: 'الكمية لازم تكون 1 على الأقل' }) qty!: number;
}

class StockTransferDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => StockLineDto)
  lines!: StockLineDto[];
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

class StockAdjustDto {
  @Type(() => Number) @IsInt() itemId!: number;
  @Type(() => Number) @IsInt() @NotEquals(0) delta!: number;
  @IsString() @MinLength(2, { message: 'اكتب سبب التسوية' }) @MaxLength(500) note!: string;
}

class MovesQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

@Injectable()
export class SupervisorStockService {
  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  private async supervisor(id: number) {
    const sup = await this.prisma.user.findFirst({ where: { id, role: Role.SUPERVISOR, deletedAt: null } });
    if (!sup) throw new NotFoundException('مدير الفنيين غير موجود');
    return sup;
  }

  private async items(lines: StockLineDto[]) {
    const ids = lines.map((l) => l.itemId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('في صنف مكرر، اجمع الكميات في سطر واحد');
    const items = await this.prisma.item.findMany({ where: { id: { in: ids } } });
    if (items.length !== ids.length) throw new BadRequestException('صنف غير موجود');
    return new Map(items.map((i) => [i.id, i]));
  }

  /** أرصدة مخزن المدير */
  balances(supervisorId: number) {
    return this.prisma.supervisorStock.findMany({
      where: { supervisorId, qty: { gt: 0 } },
      include: { item: true },
      orderBy: { item: { name: 'asc' } },
    });
  }

  /** ملخص مخازن المديرين للإدارة */
  async summary() {
    const [sups, stock] = await Promise.all([
      this.prisma.user.findMany({ where: { role: Role.SUPERVISOR, deletedAt: null }, select: { id: true, name: true, location: { select: { name: true } } }, orderBy: { name: 'asc' } }),
      this.prisma.supervisorStock.findMany({ where: { qty: { gt: 0 } }, include: { item: { select: { price: true } } } }),
    ]);
    return sups.map((s) => {
      const mine = stock.filter((b) => b.supervisorId === s.id);
      return { ...s, totalQty: mine.reduce((a, b) => a + b.qty, 0), value: mine.reduce((a, b) => a + b.qty * Number(b.item.price), 0) };
    });
  }

  /** الإدارة تحوّل من المخزن الرئيسي لمخزن المدير */
  async fromMain(admin: AuthUser, supervisorId: number, dto: StockTransferDto) {
    const sup = await this.supervisor(supervisorId);
    const items = await this.items(dto.lines);
    const alerts = await this.prisma.$transaction(async (tx) => {
      const out: (LowAlert | null)[] = [];
      for (const l of dto.lines) {
        out.push(await changeMainStock(tx, { itemId: l.itemId, delta: -l.qty, itemName: items.get(l.itemId)!.name, type: StockMoveType.TO_SUPERVISOR, userId: sup.id, createdById: admin.id, note: dto.note }));
        await addSupervisorStock(tx, { supervisorId: sup.id, itemId: l.itemId, qty: l.qty, type: SupervisorStockMoveType.FROM_MAIN, createdById: admin.id, note: dto.note });
      }
      return out;
    });
    await notifyLowStock(this.prisma, this.notifications, alerts);
    await this.notifications.notifyUsers([sup.id], {
      title: 'الإدارة ضافت أصناف لمخزنك',
      body: dto.lines.map((l) => `${items.get(l.itemId)!.name} × ${l.qty}`).join('، ').slice(0, 200),
      data: { type: 'stock' },
    });
    return this.balances(sup.id);
  }

  /** الإدارة ترجّع من مخزن المدير للمخزن الرئيسي */
  async toMain(admin: AuthUser, supervisorId: number, dto: StockTransferDto) {
    const sup = await this.supervisor(supervisorId);
    const items = await this.items(dto.lines);
    const alerts = await this.prisma.$transaction(async (tx) => {
      const out: (LowAlert | null)[] = [];
      for (const l of dto.lines) {
        out.push(await takeSupervisorStock(tx, { supervisorId: sup.id, itemId: l.itemId, qty: l.qty, itemName: items.get(l.itemId)!.name, type: SupervisorStockMoveType.TO_MAIN, createdById: admin.id, note: dto.note }));
        await changeMainStock(tx, { itemId: l.itemId, delta: l.qty, type: StockMoveType.FROM_SUPERVISOR, userId: sup.id, createdById: admin.id, note: dto.note });
      }
      return out;
    });
    await notifyLowStock(this.prisma, this.notifications, alerts);
    return this.balances(sup.id);
  }

  /** تسوية من الإدارة: تالف أو فرق جرد (بسبب مكتوب) */
  async adjust(admin: AuthUser, supervisorId: number, dto: StockAdjustDto) {
    const sup = await this.supervisor(supervisorId);
    const item = await this.prisma.item.findUnique({ where: { id: dto.itemId } });
    if (!item) throw new BadRequestException('صنف غير موجود');
    const alert = await this.prisma.$transaction(async (tx) => {
      const base = { supervisorId: sup.id, itemId: item.id, type: SupervisorStockMoveType.ADJUST, createdById: admin.id, note: dto.note };
      if (dto.delta > 0) { await addSupervisorStock(tx, { ...base, qty: dto.delta }); return null; }
      return takeSupervisorStock(tx, { ...base, qty: -dto.delta, itemName: item.name });
    });
    await notifyLowStock(this.prisma, this.notifications, [alert]);
    return this.balances(sup.id);
  }

  async movements(user: AuthUser, supervisorId: number, q: MovesQuery) {
    if (isSupervisor(user) && user.id !== supervisorId) throw new ForbiddenException();
    const { skip, take, page, pageSize } = pageArgs(q);
    const where = { supervisorId };
    const [items, total] = await Promise.all([
      this.prisma.supervisorStockMovement.findMany({
        where,
        include: {
          item: { select: { id: true, name: true, unit: true } },
          technician: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.supervisorStockMovement.count({ where }),
    ]);
    return paged(items, total, page, pageSize);
  }
}

@Controller('supervisor-stock')
class SupervisorStockController {
  constructor(private s: SupervisorStockService) {}

  @Roles(Role.ADMIN) @Get()
  summary() { return this.s.summary(); }

  @Roles(Role.SUPERVISOR) @Get('me/movements')
  myMoves(@CurrentUser() u: AuthUser, @Query() q: MovesQuery) { return this.s.movements(u, u.id, q); }

  @Roles(Role.ADMIN) @Get(':id')
  balances(@Param('id', ParseIntPipe) id: number) { return this.s.balances(id); }

  @Roles(Role.ADMIN) @Get(':id/movements')
  moves(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Query() q: MovesQuery) { return this.s.movements(u, id, q); }

  @Roles(Role.ADMIN) @Post(':id/from-main')
  fromMain(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: StockTransferDto) { return this.s.fromMain(u, id, dto); }

  @Roles(Role.ADMIN) @Post(':id/to-main')
  toMain(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: StockTransferDto) { return this.s.toMain(u, id, dto); }

  @Roles(Role.ADMIN) @Post(':id/adjust')
  adjust(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: StockAdjustDto) { return this.s.adjust(u, id, dto); }
}

@Module({ controllers: [SupervisorStockController], providers: [SupervisorStockService] })
export class SupervisorStockModule {}
