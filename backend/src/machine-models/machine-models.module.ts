import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, Injectable, Module, NotFoundException,
  Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { MachineKind, Prisma, PrismaClient, Role } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { Public, Roles } from '../common/auth.decorators';
import { PrismaService } from '../prisma/prisma.service';

class CreateMachineModelDto {
  @IsString() @MinLength(1, { message: 'الماركة مطلوبة' }) brand!: string;
  @IsString() @MinLength(1, { message: 'الموديل مطلوب' }) model!: string;
  @IsEnum(MachineKind, { message: 'اختار نوع الجهاز: ماكينة تصوير أو طابعة أو مالتي' }) kind!: MachineKind;
  @IsOptional() @IsString() imageUrl?: string;
}

class UpdateMachineModelDto {
  @IsOptional() @IsString() @MinLength(1, { message: 'الماركة مطلوبة' }) brand?: string;
  @IsOptional() @IsString() @MinLength(1, { message: 'الموديل مطلوب' }) model?: string;
  @IsOptional() @IsEnum(MachineKind, { message: 'نوع الجهاز غير صحيح' }) kind?: MachineKind;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

class MachineModelQuery {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsEnum(MachineKind) kind?: MachineKind;
  @IsOptional() @IsString() includeInactive?: string;
}

type Db = PrismaClient | Prisma.TransactionClient;

/** يتأكد إن الموديل المختار موجود في القايمة (لو اتبعت) */
export async function checkCatalogId(db: Db, catalogId?: number | null) {
  if (catalogId == null) return null;
  const found = await db.machineModel.findUnique({ where: { id: catalogId }, select: { id: true } });
  if (!found) throw new BadRequestException('الموديل المختار مش موجود في القايمة، اكتب الاسم والموديل يدوي');
  return catalogId;
}

/** صورة الموديل بتتعرض مع الماكينة */
export const catalogBriefSelect = { select: { id: true, imageUrl: true } } as const;

@Injectable()
export class MachineModelsService {
  constructor(private prisma: PrismaService) {}

  list(q: MachineModelQuery) {
    const where: Prisma.MachineModelWhereInput = {};
    if (q.includeInactive !== 'true') where.active = true;
    if (q.kind) where.kind = q.kind;
    const words = (q.search ?? '').trim().split(/\s+/).filter(Boolean);
    if (words.length) {
      // كل كلمة لازم تكون في الماركة أو الموديل: "kyocera 4002" تلاقي TASKalfa 4002
      where.AND = words.map((w) => ({
        OR: [{ brand: { contains: w, mode: 'insensitive' } }, { model: { contains: w, mode: 'insensitive' } }],
      }));
    }
    return this.prisma.machineModel.findMany({
      where,
      orderBy: [{ brand: 'asc' }, { model: 'asc' }],
      include: { _count: { select: { machines: true } } },
    });
  }

  private async assertUnique(brand: string, model: string, exceptId?: number) {
    const other = await this.prisma.machineModel.findFirst({
      where: { brand: { equals: brand, mode: 'insensitive' }, model: { equals: model, mode: 'insensitive' } },
    });
    if (other && other.id !== exceptId) throw new ConflictException('الموديل ده موجود بالفعل في القايمة');
  }

  async create(dto: CreateMachineModelDto) {
    const brand = dto.brand.trim(), model = dto.model.trim();
    await this.assertUnique(brand, model);
    return this.prisma.machineModel.create({ data: { ...dto, brand, model, imageUrl: dto.imageUrl || null } });
  }

  async update(id: number, dto: UpdateMachineModelDto) {
    const cur = await this.prisma.machineModel.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException('الموديل غير موجود');
    const brand = dto.brand?.trim() ?? cur.brand, model = dto.model?.trim() ?? cur.model;
    await this.assertUnique(brand, model, id);
    return this.prisma.machineModel.update({
      where: { id },
      data: { ...dto, brand, model, ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl || null } : {}) },
    });
  }

  /** لو فيه ماكينات مربوطة بيه بيتوقف بس (عشان الصورة تفضل ظاهرة معاها) */
  async remove(id: number) {
    const cur = await this.prisma.machineModel.findUnique({ where: { id }, include: { _count: { select: { machines: true } } } });
    if (!cur) throw new NotFoundException('الموديل غير موجود');
    if (cur._count.machines > 0) {
      await this.prisma.machineModel.update({ where: { id }, data: { active: false } });
      return { deleted: false, deactivated: true };
    }
    await this.prisma.machineModel.delete({ where: { id } });
    return { deleted: true, deactivated: false };
  }
}

@Controller('machine-models')
class MachineModelsController {
  constructor(private models: MachineModelsService) {}
  /** عامة: العميل بيختار منها وهو بيسجل حساب جديد (أسماء موديلات بس، مفيهاش بيانات حد) */
  @Public() @Get() list(@Query() q: MachineModelQuery) { return this.models.list(q); }
  @Roles(Role.ADMIN) @Post() create(@Body() dto: CreateMachineModelDto) { return this.models.create(dto); }
  @Roles(Role.ADMIN) @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateMachineModelDto) { return this.models.update(id, dto); }
  @Roles(Role.ADMIN) @Delete(':id') remove(@Param('id', ParseIntPipe) id: number) { return this.models.remove(id); }
}

@Module({ controllers: [MachineModelsController], providers: [MachineModelsService] })
export class MachineModelsModule {}
