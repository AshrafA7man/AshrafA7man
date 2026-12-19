import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Injectable, Module, NotFoundException,
  Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ItemKind, Prisma, Role } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, Min, MinLength, NotEquals } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { isSupervisor } from '../common/team';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

class CreateItemDto {
  @IsString() @MinLength(2, { message: 'اسم الصنف مطلوب' }) name!: string;
  @IsOptional() @IsString() sku?: string;
  @IsOptional() @IsEnum(ItemKind) kind?: ItemKind;
  @IsOptional() @IsString() unit?: string;
  /** اختياري: لو اتحدد، الفني ميقدرش يبيع بأقل منه */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0, { message: 'سعر البيع لازم يكون صفر أو أكتر' }) price?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0, { message: 'سعر التكلفة لازم يكون صفر أو أكتر' }) cost?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) warehouseQty?: number;
}

class UpdateItemDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() sku?: string;
  @IsOptional() @IsEnum(ItemKind) kind?: ItemKind;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) price?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) cost?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}

/** تعديل رصيد المخزن: موجب = إضافة (توريد)، سالب = خصم (تالف / تسوية) */
class StockAdjustDto {
  @Type(() => Number) @IsInt() @NotEquals(0) delta!: number;
  @IsOptional() @IsString() note?: string;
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
    return this.prisma.item.findMany({
      where,
      orderBy: { name: 'asc' },
      include: { custodyBalances: { where: { qty: { gt: 0 } }, select: { qty: true } } },
    }).then((items) =>
      items.map(({ custodyBalances, cost, ...i }) => ({
        ...i,
        // سعر الشراء للإدارة بس
        ...(user && isSupervisor(user) ? {} : { cost }),
        inCustodyQty: custodyBalances.reduce((s, b) => s + b.qty, 0),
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
    }
    const item = await this.prisma.item.create({ data: { ...dto, price: dto.price ?? 0, name } });
    if (user && isSupervisor(user)) {
      await this.notifications.notifyAdmins({
        title: `${user.name} ضاف صنف جديد للمخزن`,
        body: `${item.name}${item.warehouseQty ? ` × ${item.warehouseQty}` : ''}`,
        data: { type: 'item', id: String(item.id) },
      });
    }
    return item;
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
    const supervisor = !!user && isSupervisor(user);
    // مدير الفنيين يزوّد المخزن بس، الخصم للإدارة
    if (supervisor && dto.delta < 0) throw new ForbiddenException('مدير الفنيين يقدر يضيف للمخزن بس، الخصم من الإدارة');
    const updated = await this.prisma.$transaction(async (tx) => {
      const item = await tx.item.findUnique({ where: { id } });
      if (!item) throw new NotFoundException('الصنف غير موجود');
      if (item.warehouseQty + dto.delta < 0) {
        throw new BadRequestException(`الرصيد في المخزن (${item.warehouseQty}) لا يكفي`);
      }
      return tx.item.update({ where: { id }, data: { warehouseQty: { increment: dto.delta } } });
    });
    if (supervisor) {
      await this.notifications.notifyAdmins({
        title: `${user!.name} ضاف للمخزن`,
        body: `${updated.name} × ${dto.delta} (الرصيد دلوقتي ${updated.warehouseQty})${dto.note ? ` - ${dto.note}` : ''}`,
        data: { type: 'item', id: String(updated.id) },
      });
    }
    return updated;
  }
}

/** مدير الفنيين: يشوف المخزن، ويضيف أصناف وكميات (من غير خصم ولا تعديل) */
@Controller('items')
class ItemsController {
  constructor(private items: ItemsService) {}
  @Roles(Role.ADMIN, Role.SUPERVISOR) @Get() list(@CurrentUser() u: AuthUser, @Query() q: ItemQuery) { return this.items.list(q, u); }
  @Roles(Role.ADMIN) @Get(':id') get(@Param('id', ParseIntPipe) id: number) { return this.items.get(id); }
  @Roles(Role.ADMIN, Role.SUPERVISOR) @Post() create(@CurrentUser() u: AuthUser, @Body() dto: CreateItemDto) { return this.items.create(dto, u); }
  @Roles(Role.ADMIN) @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateItemDto) { return this.items.update(id, dto); }
  @Roles(Role.ADMIN, Role.SUPERVISOR) @Post(':id/stock') stock(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: StockAdjustDto) { return this.items.adjustStock(id, dto, u); }
}

@Module({ controllers: [ItemsController], providers: [ItemsService] })
export class ItemsModule {}
