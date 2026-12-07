import {
  BadRequestException, Body, Controller, Get, Injectable, Module, Param, ParseIntPipe, Post, Query,
} from '@nestjs/common';
import { CustodyMovementType, Prisma, Role } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsEnum, IsInt, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { pageArgs, paged } from '../common/pagination';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { decrementCustody, decrementWarehouse, incrementCustody, recordMovement } from './custody.ops';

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
    const tech = await this.prisma.user.findFirst({ where: { id: dto.technicianId, role: Role.TECHNICIAN, deletedAt: null } });
    if (!tech) throw new BadRequestException('الفني غير موجود');
    const ids = dto.lines.map((l) => l.itemId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('في صنف مكرر، اجمع الكميات في سطر واحد');
    const items = await this.prisma.item.findMany({ where: { id: { in: ids } } });
    if (items.length !== ids.length) throw new BadRequestException('صنف غير موجود');
    return { tech, items: new Map(items.map((i) => [i.id, i])) };
  }

  /** صرف من المخزن لعهدة الفني */
  async issue(admin: AuthUser, dto: CustodyTransferDto) {
    const { tech, items } = await this.loadContext(dto);
    await this.prisma.$transaction(async (tx) => {
      for (const l of dto.lines) {
        const item = items.get(l.itemId)!;
        await decrementWarehouse(tx, l.itemId, l.qty, item.name);
        await incrementCustody(tx, tech.id, l.itemId, l.qty);
        await recordMovement(tx, { technicianId: tech.id, itemId: l.itemId, type: CustodyMovementType.ISSUE, qty: l.qty, createdById: admin.id, note: dto.note });
      }
    });
    const summary = dto.lines.map((l) => `${items.get(l.itemId)!.name} × ${l.qty}`).join('، ');
    await this.notifications.notifyUsers([tech.id], {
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
        await tx.item.update({ where: { id: l.itemId }, data: { warehouseQty: { increment: l.qty } } });
        await recordMovement(tx, { technicianId: tech.id, itemId: l.itemId, type: CustodyMovementType.RETURN, qty: l.qty, createdById: admin.id, note: dto.note });
      }
    });
    return this.balances(tech.id);
  }

  /** ملخص عهدة كل الفنيين (للمدير) */
  async summary() {
    const [techs, balances] = await Promise.all([
      this.prisma.user.findMany({ where: { role: Role.TECHNICIAN, deletedAt: null }, select: { id: true, name: true, active: true }, orderBy: { name: 'asc' } }),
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
    return this.prisma.custodyBalance.findMany({
      where: { technicianId, qty: { gt: 0 } },
      include: { item: true },
      orderBy: { item: { name: 'asc' } },
    });
  }

  async movements(user: AuthUser, q: MovementQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.CustodyMovementWhereInput = {};
    if (user.role === Role.TECHNICIAN) where.technicianId = user.id;
    else if (q.technicianId) where.technicianId = q.technicianId;
    if (q.itemId) where.itemId = q.itemId;
    if (q.type) where.type = q.type;
    const [items, total] = await Promise.all([
      this.prisma.custodyMovement.findMany({
        where,
        include: {
          item: { select: { id: true, name: true, unit: true } },
          technician: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true } },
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
  constructor(private custody: CustodyService) {}

  /** الفني يشوف عهدته */
  @Roles(Role.TECHNICIAN) @Get('me')
  mine(@CurrentUser() u: AuthUser) { return this.custody.balances(u.id); }

  @Roles(Role.ADMIN) @Get('summary')
  summary() { return this.custody.summary(); }

  @Roles(Role.ADMIN) @Get('technicians/:id')
  ofTechnician(@Param('id', ParseIntPipe) id: number) { return this.custody.balances(id); }

  @Roles(Role.ADMIN, Role.TECHNICIAN) @Get('movements')
  movements(@CurrentUser() u: AuthUser, @Query() q: MovementQuery) { return this.custody.movements(u, q); }

  @Roles(Role.ADMIN) @Post('issue')
  issue(@CurrentUser() u: AuthUser, @Body() dto: CustodyTransferDto) { return this.custody.issue(u, dto); }

  @Roles(Role.ADMIN) @Post('return')
  ret(@CurrentUser() u: AuthUser, @Body() dto: CustodyTransferDto) { return this.custody.returnToWarehouse(u, dto); }
}

@Module({ controllers: [CustodyController], providers: [CustodyService], exports: [CustodyService] })
export class CustodyModule {}
