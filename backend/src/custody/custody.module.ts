import {
  BadRequestException, Body, Controller, Get, Injectable, Module, Param, ParseIntPipe, Post, Query,
} from '@nestjs/common';
import { CashMovementType, CustodyMovementType, ItemKind, Prisma, Role, StockMoveType, SupervisorStockMoveType } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { CASH_SIGN } from '../common/cash';
import { HOLDER_ROLES, isSupervisor, teamMember } from '../common/team';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { pageArgs, paged } from '../common/pagination';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { decrementCustody, incrementCustody, recordMovement } from './custody.ops';
import { changeMainStock, LowAlert, notifyLowStock } from '../stock/main-stock';
import { takeSupervisorStock } from '../stock/supervisor-stock.module';

class CustodyLineDto {
  @Type(() => Number) @IsInt() itemId!: number;
  @Type(() => Number) @IsInt() @Min(1, { message: 'الكمية لازم تكون 1 على الأقل' }) qty!: number;
}

class CustodyTransferDto {
  @Type(() => Number) @IsInt() technicianId!: number;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => CustodyLineDto)
  lines!: CustodyLineDto[];
  @IsOptional() @IsString() note?: string;
}

/** مدير الفنيين اشترى قطعة: صنف موجود (itemId) أو صنف جديد مش متسجل (name + price) */
class PurchaseDto {
  @IsOptional() @Type(() => Number) @IsInt() itemId?: number;
  @IsOptional() @IsString() @MinLength(2, { message: 'اكتب اسم القطعة' }) @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(20) unit?: string;
  /** سعر البيع للعميل (للصنف الجديد) */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0, { message: 'سعر البيع لازم يكون صفر أو أكتر' }) price?: number;
  /** سعر الشراء للقطعة الواحدة (اختياري، مطلوب بس لو اتدفعت من النقدية) */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0, { message: 'سعر الشراء لازم يكون صفر أو أكتر' }) cost?: number;
  @Type(() => Number) @IsInt() @Min(1, { message: 'الكمية لازم تكون 1 على الأقل' }) qty!: number;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  /** اتدفعت من النقدية اللي مع مدير الفنيين: بتتسجل مصروف */
  @IsOptional() @IsBoolean() paidFromCash?: boolean;
  /** تتضاف لعهدة فني في الفريق على طول بدل عهدة مدير الفنيين */
  @IsOptional() @Type(() => Number) @IsInt() technicianId?: number;
}

class MovementQuery {
  @IsOptional() @Type(() => Number) @IsInt() technicianId?: number;
  @IsOptional() @Type(() => Number) @IsInt() itemId?: number;
  @IsOptional() @IsEnum(CustodyMovementType) type?: CustodyMovementType;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

@Injectable()
export class CustodyService {
  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  private async loadContext(dto: CustodyTransferDto) {
    const tech = await this.prisma.user.findFirst({ where: { id: dto.technicianId, role: { in: HOLDER_ROLES }, deletedAt: null } });
    if (!tech) throw new BadRequestException('الفني غير موجود');
    const ids = dto.lines.map((l) => l.itemId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('في صنف مكرر، اجمع الكميات في سطر واحد');
    const items = await this.prisma.item.findMany({ where: { id: { in: ids } } });
    if (items.length !== ids.length) throw new BadRequestException('صنف غير موجود');
    return { tech, items: new Map(items.map((i) => [i.id, i])) };
  }

  /**
   * صرف لعهدة الفني: الإدارة من المخزن الرئيسي، ومدير الفنيين من مخزنه هو
   * (لنفسه أو لفني في فريقه).
   */
  async issue(admin: AuthUser, dto: CustodyTransferDto) {
    const sup = isSupervisor(admin);
    if (sup && dto.technicianId !== admin.id) await teamMember(this.prisma, admin.id, dto.technicianId);
    const { tech, items } = await this.loadContext(dto);
    const alerts = await this.prisma.$transaction(async (tx) => {
      const out: (LowAlert | null)[] = [];
      for (const l of dto.lines) {
        const item = items.get(l.itemId)!;
        if (sup) {
          out.push(await takeSupervisorStock(tx, { supervisorId: admin.id, itemId: l.itemId, qty: l.qty, itemName: item.name, type: SupervisorStockMoveType.ISSUE, createdById: admin.id, technicianId: tech.id, note: dto.note }));
        } else {
          out.push(await changeMainStock(tx, { itemId: l.itemId, delta: -l.qty, itemName: item.name, type: StockMoveType.ISSUE, userId: tech.id, createdById: admin.id, note: dto.note }));
        }
        await incrementCustody(tx, tech.id, l.itemId, l.qty);
        const note = sup ? [`من مخزن ${admin.name}`, dto.note].filter(Boolean).join(' - ') : dto.note;
        await recordMovement(tx, { technicianId: tech.id, itemId: l.itemId, type: CustodyMovementType.ISSUE, qty: l.qty, createdById: admin.id, note });
      }
      return out;
    });
    await notifyLowStock(this.prisma, this.notifications, alerts);
    const summary = dto.lines.map((l) => `${items.get(l.itemId)!.name} × ${l.qty}`).join('، ');
    if (tech.id !== admin.id) await this.notifications.notifyUsers([tech.id], {
      title: 'تم إضافة أصناف لعهدتك',
      body: summary.slice(0, 200),
      data: { type: 'custody' },
    });
    return this.balances(tech.id);
  }

  /** مرتجع من عهدة الفني للمخزن */
  async returnToWarehouse(admin: AuthUser, dto: CustodyTransferDto) {
    const { tech, items } = await this.loadContext(dto);
    await this.prisma.$transaction(async (tx) => {
      for (const l of dto.lines) {
        const item = items.get(l.itemId)!;
        await decrementCustody(tx, tech.id, l.itemId, l.qty, item.name);
        await changeMainStock(tx, { itemId: l.itemId, delta: l.qty, type: StockMoveType.RETURN, userId: tech.id, createdById: admin.id, note: dto.note });
        await recordMovement(tx, { technicianId: tech.id, itemId: l.itemId, type: CustodyMovementType.RETURN, qty: l.qty, createdById: admin.id, note: dto.note });
      }
    });
    return this.balances(tech.id);
  }

  /**
   * مدير الفنيين يصرف قطع من عهدته لفني في فريقه (give)، أو يستلمها منه (take).
   * الكمية بتنتقل بين العهدتين وبتتسجل حركتين: خروج من واحد ودخول للتاني.
   */
  async transfer(user: AuthUser, dto: CustodyTransferDto, direction: 'give' | 'take') {
    const tech = await teamMember(this.prisma, user.id, dto.technicianId);
    const { items } = await this.loadContext(dto);
    const [from, to] = direction === 'give' ? [user.id, tech.id] : [tech.id, user.id];
    await this.prisma.$transaction(async (tx) => {
      for (const l of dto.lines) {
        const item = items.get(l.itemId)!;
        await decrementCustody(tx, from, l.itemId, l.qty, item.name);
        await incrementCustody(tx, to, l.itemId, l.qty);
        await tx.custodyMovement.create({ data: { technicianId: from, itemId: l.itemId, type: CustodyMovementType.TRANSFER_OUT, qty: l.qty, peerId: to, createdById: user.id, note: dto.note } });
        await tx.custodyMovement.create({ data: { technicianId: to, itemId: l.itemId, type: CustodyMovementType.TRANSFER_IN, qty: l.qty, peerId: from, createdById: user.id, note: dto.note } });
      }
    });
    const summary = dto.lines.map((l) => `${items.get(l.itemId)!.name} × ${l.qty}`).join('، ');
    await this.notifications.notifyUsers([tech.id], {
      title: direction === 'give' ? `${user.name} صرف لك قطع غيار` : `${user.name} استلم منك قطع غيار`,
      body: summary.slice(0, 200),
      data: { type: 'custody' },
    });
    return this.balances(tech.id);
  }

  /**
   * مدير الفنيين اشترى قطعة (ممكن تكون مش متسجلة في المخزن) وضافها لعهدته،
   * أو لعهدة فني في فريقه على طول (technicianId). مبتتخصمش من المخزن.
   */
  async purchase(user: AuthUser, dto: PurchaseDto) {
    if (!dto.itemId && !dto.name?.trim()) throw new BadRequestException('اختار القطعة أو اكتب اسمها');
    const tech = dto.technicianId && dto.technicianId !== user.id ? await teamMember(this.prisma, user.id, dto.technicianId) : null;
    const holderId = tech?.id ?? user.id;
    if (dto.paidFromCash && !dto.cost) throw new BadRequestException('اكتب سعر الشراء عشان يتخصم من النقدية');
    const cost = dto.cost ?? 0;
    const total = new Prisma.Decimal(cost).mul(dto.qty);
    const result = await this.prisma.$transaction(async (tx) => {
      let item;
      if (dto.itemId) {
        item = await tx.item.findUnique({ where: { id: dto.itemId } });
        if (!item) throw new BadRequestException('الصنف غير موجود');
      } else {
        const name = dto.name!.trim();
        item = await tx.item.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
        if (item) throw new BadRequestException(`القطعة "${item.name}" متسجلة بالفعل، اختارها من القايمة`);
        item = await tx.item.create({ data: { name, unit: dto.unit?.trim() || 'قطعة', kind: ItemKind.PART, price: dto.price ?? 0, cost } });
      }
      if (dto.paidFromCash && total.greaterThan(0)) {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
        const rows = await tx.cashMovement.groupBy({ by: ['type'], where: { technicianId: user.id }, _sum: { amount: true } });
        const bal = rows.reduce((s, r) => s.add(new Prisma.Decimal(r._sum.amount ?? 0).mul(CASH_SIGN[r.type])), new Prisma.Decimal(0));
        if (bal.lessThan(total)) throw new BadRequestException(`النقدية اللي معاك (${bal.toFixed(2)} ج.م) أقل من تمن القطع (${total.toFixed(2)} ج.م)`);
        await tx.cashMovement.create({
          data: { technicianId: user.id, type: CashMovementType.EXPENSE, amount: total, note: `شراء ${item.name} × ${dto.qty}${dto.note ? ` - ${dto.note}` : ''}`, createdById: user.id },
        });
      }
      await incrementCustody(tx, holderId, item.id, dto.qty);
      await tx.custodyMovement.create({
        data: { technicianId: holderId, itemId: item.id, type: CustodyMovementType.PURCHASE, qty: dto.qty, createdById: user.id, note: [dto.cost ? `سعر الشراء ${dto.cost} ج.م` : null, dto.note].filter(Boolean).join(' - ') },
      });
      return { item, isNew: !dto.itemId };
    });
    await this.notifications.notifyAdmins({
      title: result.isNew ? `${user.name} ضاف قطعة جديدة مش متسجلة` : `${user.name} اشترى قطع غيار`,
      body: `${result.item.name} × ${dto.qty}${tech ? ` لعهدة ${tech.name}` : ''}${total.gt(0) ? ` (${total.toFixed(2)} ج.م)` : ''}${dto.paidFromCash ? ' من النقدية اللي معاه' : ''}`,
      data: { type: 'technician', id: String(holderId) },
    });
    if (tech) {
      await this.notifications.notifyUsers([tech.id], {
        title: `${user.name} ضاف قطع لعهدتك`,
        body: `${result.item.name} × ${dto.qty}`,
        data: { type: 'custody' },
      });
    }
    return this.balances(holderId);
  }

  /** الأصناف اللي مدير الفنيين يقدر يختار منها وهو بيسجّل شراء */
  catalog() {
    return this.prisma.item.findMany({ where: { active: true }, select: { id: true, name: true, unit: true, price: true }, orderBy: { name: 'asc' } });
  }

  /** ملخص العهدة: الإدارة كل الفنيين ومديرين الفنيين، ومدير الفنيين فريقه */
  async summary(supervisorId?: number) {
    const [techs, balances] = await Promise.all([
      this.prisma.user.findMany({
        where: supervisorId ? { supervisors: { some: { id: supervisorId } }, role: Role.TECHNICIAN, deletedAt: null } : { role: { in: HOLDER_ROLES }, deletedAt: null },
        select: { id: true, name: true, active: true, role: true },
        orderBy: [{ role: 'desc' }, { name: 'asc' }],
      }),
      this.prisma.custodyBalance.findMany({ where: { qty: { gt: 0 } }, include: { item: { select: { id: true, name: true, unit: true, price: true } } } }),
    ]);
    return techs.map((t) => {
      const mine = balances.filter((b) => b.technicianId === t.id);
      return {
        ...t,
        items: mine.map((b) => ({ itemId: b.itemId, name: b.item.name, unit: b.item.unit, qty: b.qty })),
        totalQty: mine.reduce((s, b) => s + b.qty, 0),
        value: mine.reduce((s, b) => s + b.qty * Number(b.item.price), 0),
      };
    });
  }

  balances(technicianId: number) {
    return this.prisma.custodyBalance
      .findMany({
        where: { technicianId, qty: { gt: 0 } },
        include: { item: true },
        orderBy: { item: { name: 'asc' } },
      })
      // الفني ومدير الفنيين ميشوفوش تكلفة/سعر شراء الأصناف
      .then((rows) => rows.map(({ item: { cost: _cost, ...item }, ...b }) => ({ ...b, item })));
  }

  async movements(user: AuthUser, q: MovementQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.CustodyMovementWhereInput = {};
    if (user.role === Role.TECHNICIAN) where.technicianId = user.id;
    else if (isSupervisor(user)) {
      if (q.technicianId && q.technicianId !== user.id) await teamMember(this.prisma, user.id, q.technicianId);
      where.technicianId = q.technicianId ?? user.id;
    } else if (q.technicianId) where.technicianId = q.technicianId;
    if (q.itemId) where.itemId = q.itemId;
    if (q.type) where.type = q.type;
    const [items, total] = await Promise.all([
      this.prisma.custodyMovement.findMany({
        where,
        include: {
          item: { select: { id: true, name: true, unit: true } },
          technician: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true } },
          peer: { select: { id: true, name: true } },
          invoice: { select: { id: true, ticketId: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.custodyMovement.count({ where }),
    ]);
    return paged(items, total, page, pageSize);
  }
}

@Controller('custody')
class CustodyController {
  constructor(private custody: CustodyService, private prisma: PrismaService) {}

  /** الفني أو مدير الفنيين يشوف عهدته */
  @Roles(Role.TECHNICIAN, Role.SUPERVISOR) @Get('me')
  mine(@CurrentUser() u: AuthUser) { return this.custody.balances(u.id); }

  @Roles(Role.ADMIN) @Get('summary')
  summary() { return this.custody.summary(); }

  @Roles(Role.SUPERVISOR) @Get('team')
  team(@CurrentUser() u: AuthUser) { return this.custody.summary(u.id); }

  @Roles(Role.SUPERVISOR) @Get('catalog')
  catalog() { return this.custody.catalog(); }

  @Roles(Role.ADMIN, Role.SUPERVISOR) @Get('technicians/:id')
  async ofTechnician(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    if (isSupervisor(u)) await teamMember(this.prisma, u.id, id);
    return this.custody.balances(id);
  }

  @Roles(Role.SUPERVISOR) @Post('give')
  give(@CurrentUser() u: AuthUser, @Body() dto: CustodyTransferDto) { return this.custody.transfer(u, dto, 'give'); }

  @Roles(Role.SUPERVISOR) @Post('take')
  take(@CurrentUser() u: AuthUser, @Body() dto: CustodyTransferDto) { return this.custody.transfer(u, dto, 'take'); }

  @Roles(Role.SUPERVISOR) @Post('purchase')
  purchase(@CurrentUser() u: AuthUser, @Body() dto: PurchaseDto) { return this.custody.purchase(u, dto); }

  @Roles(Role.ADMIN, Role.TECHNICIAN, Role.SUPERVISOR) @Get('movements')
  movements(@CurrentUser() u: AuthUser, @Query() q: MovementQuery) { return this.custody.movements(u, q); }

  @Roles(Role.ADMIN, Role.SUPERVISOR) @Post('issue')
  issue(@CurrentUser() u: AuthUser, @Body() dto: CustodyTransferDto) { return this.custody.issue(u, dto); }

  @Roles(Role.ADMIN) @Post('return')
  ret(@CurrentUser() u: AuthUser, @Body() dto: CustodyTransferDto) { return this.custody.returnToWarehouse(u, dto); }
}

@Module({ controllers: [CustodyController], providers: [CustodyService], exports: [CustodyService] })
export class CustodyModule {}
