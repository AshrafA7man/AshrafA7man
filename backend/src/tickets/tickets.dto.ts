import { Transform, Type } from 'class-transformer';
import { IsArray, IsEnum, IsIn, IsInt, IsOptional, IsString, Min, MinLength, ValidateNested } from 'class-validator';
import { MachineKind, TicketStatus, TicketType } from '@prisma/client';

export class CreateTicketDto {
  /** البلاغ دايماً صيانة (طلبات الحبر اتلغت) */
  @IsOptional() @IsEnum(TicketType, { message: 'طلبات الحبر اتلغت، اطلب صيانة بدلها' })
  type?: TicketType;

  /** رقم الماكينة أو رقم الشاسيه (واحد منهم مطلوب) */
  @IsOptional() @Type(() => Number) @IsInt()
  machineId?: number;

  @IsOptional() @IsString()
  serialNumber?: string;

  @IsString() @MinLength(2, { message: 'وصف المشكلة مطلوب' })
  description!: string;

  @IsOptional() @IsArray() @IsString({ each: true })
  images?: string[];

  /** صورة ورقة التست */
  @IsOptional() @IsString()
  testSheetUrl?: string;

  /** قراءة العداد من ورقة التست */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  counter?: number;

  /** للمدير: تعيين فني مباشرة */
  @IsOptional() @Type(() => Number) @IsInt()
  technicianId?: number;

  /** عنوان العميل (مطلوب لو العميل لسه ملوش عنوان) */
  @IsOptional() @IsString()
  address?: string;
}

export class RouteDto {
  /** null = إلغاء التحويل */
  @IsOptional() @Type(() => Number) @IsInt() supervisorId?: number | null;
}

export class AssignDto {
  @Type(() => Number) @IsInt()
  technicianId!: number;

  @IsOptional() @IsString()
  note?: string;
}

export class NoteDto {
  @IsOptional() @IsString()
  note?: string;
}

export class ReasonDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString() @MinLength(2, { message: 'السبب مطلوب' })
  reason!: string;
}

export class UpdateTicketDto {
  @IsOptional() @IsEnum(TicketType) type?: TicketType;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) images?: string[];
}

export class TicketQuery {
  @IsOptional() @IsEnum(TicketStatus) status?: TicketStatus;
  /** open = كل البلاغات غير المغلقة */
  @IsOptional() @IsString() scope?: 'open' | 'closed';
  @IsOptional() @IsEnum(TicketType) type?: TicketType;
  @IsOptional() @Type(() => Number) @IsInt() technicianId?: number;
  /** فلتر بمدير الفنيين: رقم مدير معيّن، أو 'any' لكل البلاغات المحوّلة لمديرين، أو 'none' للي مش محوّلة */
  @IsOptional() @IsString() supervisor?: string;
  @IsOptional() @Type(() => Number) @IsInt() customerId?: number;
  @IsOptional() @Type(() => Number) @IsInt() machineId?: number;
  @IsOptional() @IsString() search?: string;
  /** created = الأحدث إنشاءً الأول (الافتراضي: آخر تحديث) */
  @IsOptional() @IsIn(['created', 'updated']) sort?: 'created' | 'updated';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

export class QuickCustomerDto {
  @IsString() @MinLength(2, { message: 'اسم العميل مطلوب' }) name!: string;
  @IsString() phone!: string;
  @IsOptional() @IsString() address?: string;
}

export class QuickMachineDto {
  @IsOptional() @IsString() brand?: string;
  @IsString() @MinLength(1, { message: 'الموديل مطلوب' }) model!: string;
  @IsOptional() @IsEnum(MachineKind, { message: 'نوع الجهاز غير صحيح' }) kind?: MachineKind;
  @IsOptional() @Type(() => Number) @IsInt() catalogId?: number;
  @IsOptional() @IsString() serialNumber?: string;
}

/** المدير: بلاغ مع عميل و/أو ماكينة جديدة في عملية واحدة */
export class QuickTicketDto {
  @IsOptional() @IsEnum(TicketType, { message: 'طلبات الحبر اتلغت، اطلب صيانة بدلها' }) type?: TicketType;
  @IsString() @MinLength(2, { message: 'وصف المشكلة مطلوب' }) description!: string;
  @IsOptional() @Type(() => Number) @IsInt() technicianId?: number;
  /** عميل موجود، أو newCustomer */
  @IsOptional() @Type(() => Number) @IsInt() customerId?: number;
  @IsOptional() @ValidateNested() @Type(() => QuickCustomerDto) newCustomer?: QuickCustomerDto;
  @ValidateNested() @Type(() => QuickMachineDto) newMachine!: QuickMachineDto;
  /** عنوان العميل (مطلوب لو العميل لسه ملوش عنوان) */
  @IsOptional() @IsString() address?: string;
}
