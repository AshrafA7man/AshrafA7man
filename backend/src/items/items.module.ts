import {
  BadRequestException, Body, ConflictException, Controller, Get, Injectable, Module, NotFoundException,
  Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ItemKind, Prisma, Role } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, Min, MinLength, NotEquals } from 'class-validator';
import { Roles } from '../common/auth.decorators';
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
  constructor(private prisma: PrismaService) {}

  list(q: ItemQuery) {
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
      items.map(({ custodyBalances, ...i }) => ({
        ...i,
        inCustodyQty: custodyBalances.reduce((s, b) => s + b.qty, 0),
      })),
    );
  }

  async create(dto: CreateItemDto) {
    if (dto.sku && (await this.prisma.item.findUnique({ where: { sku: dto.sku } }))) {
      throw new ConflictException('كود الصنف مستخدم بالفعل');
    }
    return this.prisma.item.create({ data: { ...dto, price: dto.price ?? 0, name: dto.name.trim() } });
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

  async adjustStock(id: number, dto: StockAdjustDto) {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.item.findUnique({ where: { id } });
      if (!item) throw new NotFoundException('الصنف غير موجود');
      if (item.warehouseQty + dto.delta < 0) {
        throw new BadRequestException(`الرصيد في المخزن (${item.warehouseQty}) لا يكفي`);
      }
      return tx.item.update({ where: { id }, data: { warehouseQty: { increment: dto.delta } } });
    });
  }
}

@Roles(Role.ADMIN)
@Controller('items')
class ItemsController {
  constructor(private items: ItemsService) {}
  @Get() list(@Query() q: ItemQuery) { return this.items.list(q); }
  @Get(':id') get(@Param('id', ParseIntPipe) id: number) { return this.items.get(id); }
  @Post() create(@Body() dto: CreateItemDto) { return this.items.create(dto); }
  @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateItemDto) { return this.items.update(id, dto); }
  @Post(':id/stock') stock(@Param('id', ParseIntPipe) id: number, @Body() dto: StockAdjustDto) { return this.items.adjustStock(id, dto); }
}

@Module({ controllers: [ItemsController], providers: [ItemsService] })
export class ItemsModule {}
