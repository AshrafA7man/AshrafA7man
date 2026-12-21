import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Injectable, Module, NotFoundException,
  Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ItemKind, Prisma, Role, StockMoveType, SupervisorStockMoveType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, MinLength, NotEquals } from 'class-validator';
import { pageArgs, paged } from '../common/pagination';
import { changeMainStock, notifyLowStock } from '../stock/main-stock';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { isSupervisor } from '../common/team';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { addSupervisorStock } from '../stock/supervisor-stock.module';

class CreateItemDto {
  @IsString() @MinLength(2, { message: 'اسم الصنف مطلوب' }) name!: string;
  @IsOptional() @IsString() sku?: string;
  @IsOptional() @IsEnum(ItemKind) kind?: ItemKind;
  @IsOptional() @IsString() unit?: string;
  /** اختياري: لو اتحدد، الفني ميقدرش يبيع بأقل منه */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0, { message: 'سعر البيع لازم يكون صفر أو أكتر' }) price?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0, { message: 'سعر التكلفة لازم يكون صفر أو أكتر' }) cost?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) warehouseQty?: number;
  /** حد إعادة الطلب (0 = بدون تنبيه) */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) minStock?: number;
}

class UpdateItemDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() sku?: string;
  @IsOptional() @IsEnum(ItemKind) kind?: ItemKind;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) price?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) cost?: number;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) minStock?: number;
}

/** تعديل رصيد المخزن: موجب = إضافة (توريد)، سالب = خصم (تالف / تسوية) */
class StockAdjustDto {
  @Type(() => Number) @IsInt() @NotEquals(0) delta!: number;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

class MovesQuery {
  @IsOptional() @Type(() => Number) @IsInt() itemId?: number;
  @IsOptional() @IsEnum(StockMoveType) type?: StockMoveType;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

class ItemQuery {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsEnum(ItemKind) kind?: ItemKind;
  @IsOptional() @IsString() includeInactive?: string;
}

@Injectable()
export class ItemsService {
  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  list(q: ItemQuery, user?: AuthUser) {
    const where: Prisma.ItemWhereInput = {};
    if (q.includeInactive !== 'true') where.active = true;
    if (q.kind) where.kind = q.kind;
    if (q.search) {
      where.OR = [
        { name: { contains: q.search, mode: 'insensitive' } },
        { sku: { contains: q.search, mode: 'insensitive' } },
      ];
    }
    // مدير الفنيين: "رصيد المخزن" هو رصيد مخزنه هو، ومن غير سعر الشراء ولا أرصدة باقي الفنيين
    if (user && isSupervisor(user)) {
      return this.prisma.item.findMany({
        where,
        orderBy: { name: 'asc' },
        include: { supervisorStock: { where: { supervisorId: user.id }, select: { qty: true } } },
      }).then((items) => items.map(({ supervisorStock, cost: _cost, ...i }) => ({ ...i, warehouseQty: supervisorStock[0]?.qty ?? 0 })));
    }
    return this.prisma.item.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        custodyBalances: { where: { qty: { gt: 0 } }, select: { qty: true } },
        supervisorStock: { where: { qty: { gt: 0 } }, select: { qty: true } },
      },
    }).then((items) =>
      items.map(({ custodyBalances, supervisorStock, ...i }) => ({
        ...i,
        inCustodyQty: custodyBalances.reduce((s, b) => s + b.qty, 0),
        inSupervisorsQty: supervisorStock.reduce((s, b) => s + b.qty, 0),
      })),
    );
  }

  async create(dto: CreateItemDto, user?: AuthUser) {
    if (dto.sku && (await this.prisma.item.findUnique({ where: { sku: dto.sku } }))) {
      throw new ConflictException('كود الصنف مستخدم بالفعل');
    }
    const name = dto.name.trim();
    if (user && isSupervisor(user)) {
      const same = await this.prisma.item.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
      if (same) throw new ConflictException(`الصنف "${same.name}" متسجل بالفعل، زوّد الكمية بتاعته`);
      // الصنف بيتسجل في القايمة، والكمية بتدخل مخزن المدير مش المخزن الرئيسي
      const qty = dto.warehouseQty ?? 0;
      const item = await this.prisma.$transaction(async (tx) => {
        const created = await tx.item.create({ data: { ...dto, warehouseQty: 0, price: dto.price ?? 0, name } });
        if (qty > 0) await addSupervisorStock(tx, { supervisorId: user.id, itemId: created.id, qty, type: SupervisorStockMoveType.ADD, createdById: user.id, note: 'صنف جديد' });
        return created;
      });
      await this.notifications.notifyAdmins({
        title: `${user.name} ضاف صنف جديد لمخزنه`,
        body: `${item.name}${qty ? ` × ${qty}` : ''}`,
        data: { type: 'technician', id: String(user.id) },
      });
      return { ...item, warehouseQty: qty };
    }
    const qty = dto.warehouseQty ?? 0;
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.item.create({ data: { ...dto, warehouseQty: 0, price: dto.price ?? 0, name } });
      if (qty > 0) await changeMainStock(tx, { itemId: item.id, delta: qty, type: StockMoveType.CREATE, createdById: user?.id, note: 'رصيد افتتاحي' });
      return { ...item, warehouseQty: qty };
    });
  }

  async update(id: number, dto: UpdateItemDto) {
    await this.get(id);
    if (dto.sku) {
      const other = await this.prisma.item.findUnique({ where: { sku: dto.sku } });
      if (other && other.id !== id) throw new ConflictException('كود الصنف مستخدم بالفعل');
    }
    return this.prisma.item.update({ where: { id }, data: dto });
  }

  async get(id: number) {
    const item = await this.prisma.item.findUnique({
      where: { id },
      include: { custodyBalances: { where: { qty: { gt: 0 } }, include: { technician: { select: { id: true, name: true } } } } },
    });
    if (!item) throw new NotFoundException('الصنف غير موجود');
    return item;
  }

  async adjustStock(id: number, dto: StockAdjustDto, user?: AuthUser) {
    if (user && isSupervisor(user)) return this.addToSupervisor(id, dto, user);
    const note = dto.note?.trim();
    if (dto.delta < 0 && (!note || note.length < 2)) throw new BadRequestException('اكتب سبب الخصم (تالف، فرق جرد...)');
    const { item, alert } = await this.prisma.$transaction(async (tx) => {
      const item = await tx.item.findUnique({ where: { id } });
      if (!item) throw new NotFoundException('الصنف غير موجود');
      const alert = await changeMainStock(tx, {
        itemId: id, delta: dto.delta, type: dto.delta > 0 ? StockMoveType.ADD : StockMoveType.ADJUST, createdById: user?.id, note,
        errorMessage: `الرصيد في المخزن (${item.warehouseQty}) لا يكفي`,
      });
      return { item: await tx.item.findUniqueOrThrow({ where: { id } }), alert };
    });
    await notifyLowStock(this.prisma, this.notifications, [alert]);
    return item;
  }

  /** سجل حركة المخزن الرئيسي (كل الأصناف أو صنف واحد) */
  async movements(q: MovesQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.StockMovementWhereInput = {};
    if (q.itemId) where.itemId = q.itemId;
    if (q.type) where.type = q.type;
    const [items, total] = await Promise.all([
      this.prisma.stockMovement.findMany({
        where,
        include: {
          item: { select: { id: true, name: true, unit: true } },
          user: { select: { id: true, name: true, role: true } },
          createdBy: { select: { id: true, name: true } },
        },
        orderBy: { id: 'desc' },
        skip,
        take,
      }),
      this.prisma.stockMovement.count({ where }),
    ]);
    return paged(items, total, page, pageSize);
  }

  /** مدير الفنيين يزوّد مخزنه هو بس، والخصم من الإدارة */
  private async addToSupervisor(id: number, dto: StockAdjustDto, user: AuthUser) {
    if (dto.delta < 0) throw new ForbiddenException('مدير الفنيين يقدر يضيف للمخزن بس، الخصم من الإدارة');
    const item = await this.prisma.item.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('الصنف غير موجود');
    await this.prisma.$transaction((tx) => addSupervisorStock(tx, { supervisorId: user.id, itemId: id, qty: dto.delta, type: SupervisorStockMoveType.ADD, createdById: user.id, note: dto.note }));
    const qty = (await this.prisma.supervisorStock.findUnique({ where: { supervisorId_itemId: { supervisorId: user.id, itemId: id } } }))!.qty;
    await this.notifications.notifyAdmins({
      title: `${user.name} ضاف لمخزنه`,
      body: `${item.name} × ${dto.delta} (رصيده دلوقتي ${qty})${dto.note ? ` - ${dto.note}` : ''}`,
      data: { type: 'technician', id: String(user.id) },
    });
    const { cost: _cost, ...rest } = item;
    return { ...rest, warehouseQty: qty };
  }
}

/** مدير الفنيين: يشوف مخزنه، ويضيف له أصناف وكميات (من غير خصم ولا تعديل) */
@Controller('items')
class ItemsController {
  constructor(private items: ItemsService) {}
  @Roles(Role.ADMIN, Role.SUPERVISOR) @Get() list(@CurrentUser() u: AuthUser, @Query() q: ItemQuery) { return this.items.list(q, u); }
  @Roles(Role.ADMIN) @Get('movements') moves(@Query() q: MovesQuery) { return this.items.movements(q); }
  @Roles(Role.ADMIN) @Get(':id') get(@Param('id', ParseIntPipe) id: number) { return this.items.get(id); }
  @Roles(Role.ADMIN, Role.SUPERVISOR) @Post() create(@CurrentUser() u: AuthUser, @Body() dto: CreateItemDto) { return this.items.create(dto, u); }
  @Roles(Role.ADMIN) @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateItemDto) { return this.items.update(id, dto); }
  @Roles(Role.ADMIN, Role.SUPERVISOR) @Post(':id/stock') stock(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: StockAdjustDto) { return this.items.adjustStock(id, dto, u); }
}

@Module({ controllers: [ItemsController], providers: [ItemsService] })
export class ItemsModule {}
