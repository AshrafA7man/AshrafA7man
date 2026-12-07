import { Type } from 'class-transformer';
import {
  IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, Min, MinLength, ValidateIf, ValidateNested,
} from 'class-validator';
import { MachineOwnership, MachineStatus } from '@prisma/client';

/** موقع الماكينة على الخريطة */
export class MachineLocationDto {
  @Type(() => Number) @IsNumber({}, { message: 'الموقع غير صحيح' }) @Min(-90) @Max(90)
  lat!: number;

  @Type(() => Number) @IsNumber({}, { message: 'الموقع غير صحيح' }) @Min(-180) @Max(180)
  lng!: number;

  /** وصف المكان (الدور، علامة مميزة...) — اختياري */
  @IsOptional() @IsString()
  location?: string;
}

/** بيانات ماكينة يضيفها العميل (أثناء التسجيل أو بعده) */
export class NewMachineDto {
  @IsOptional() @IsString()
  brand?: string;

  @IsString() @MinLength(1, { message: 'الموديل مطلوب' })
  model!: string;

  /** مطلوب للضمان والإيجار، واختياري للماكينات الملك */
  @ValidateIf((o) => o.ownership !== MachineOwnership.OWNED || !!o.serialNumber)
  @IsString({ message: 'رقم الشاسيه مطلوب لماكينات الضمان والإيجار' })
  @MinLength(3, { message: 'رقم الشاسيه لازم يكون 3 حروف على الأقل' })
  serialNumber?: string;

  @IsEnum(MachineOwnership, { message: 'نوع الماكينة غير صحيح' })
  ownership!: MachineOwnership;

  @IsOptional() @IsString()
  location?: string;

  /** الموقع على الخريطة: الاتنين مع بعض أو ولا واحد */
  @ValidateIf((o) => o.lat != null || o.lng != null)
  @Type(() => Number) @IsNumber({}, { message: 'الموقع غير صحيح' }) @Min(-90) @Max(90)
  lat?: number;

  @ValidateIf((o) => o.lat != null || o.lng != null)
  @Type(() => Number) @IsNumber({}, { message: 'الموقع غير صحيح' }) @Min(-180) @Max(180)
  lng?: number;

  @IsOptional() @IsString()
  notes?: string;

  @IsOptional() @IsString()
  testSheetUrl?: string;

  /** قراءة العداد من ورقة التست (اختياري) */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  counter?: number;
}

export class ContractDto {
  @Type(() => Number) @IsNumber() @Min(0)
  baseFee!: number;

  @Type(() => Number) @IsInt() @Min(0)
  baseCopies!: number;

  @Type(() => Number) @IsNumber() @Min(0)
  extraCopyPrice!: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  initialCounter?: number;

  @IsDateString()
  startDate!: string;

  @IsOptional() @IsDateString()
  endDate?: string;
}

/** موافقة المدير على ماكينة ضمان أو إيجار */
export class ApproveMachineDto {
  /** المدير يقدر يغيّر النوع لو العميل اختار غلط */
  @IsOptional() @IsEnum(MachineOwnership)
  ownership?: MachineOwnership;

  @IsOptional() @IsDateString()
  warrantyStart?: string;

  @IsOptional() @IsDateString()
  warrantyEnd?: string;

  @IsOptional() @ValidateNested() @Type(() => ContractDto)
  contract?: ContractDto;
}

export class RejectMachineDto {
  @IsString() @MinLength(2, { message: 'سبب الرفض مطلوب' })
  reason!: string;
}

/** إضافة ماكينة من المدير مباشرة (تتفعّل على طول) */
export class AdminCreateMachineDto extends NewMachineDto {
  @Type(() => Number) @IsInt()
  customerId!: number;

  @IsOptional() @IsDateString()
  warrantyStart?: string;

  @IsOptional() @IsDateString()
  warrantyEnd?: string;

  @IsOptional() @ValidateNested() @Type(() => ContractDto)
  contract?: ContractDto;
}

export class UpdateMachineDto {
  @IsOptional() @IsString() brand?: string;
  @IsOptional() @IsString() model?: string;
  @IsOptional() @IsString() serialNumber?: string;
  @IsOptional() @IsEnum(MachineOwnership) ownership?: MachineOwnership;
  @IsOptional() @IsEnum(MachineStatus) status?: MachineStatus;
  @IsOptional() @IsString() location?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsDateString() warrantyStart?: string | null;
  @IsOptional() @IsDateString() warrantyEnd?: string | null;
  @IsOptional() @ValidateNested() @Type(() => ContractDto) contract?: ContractDto;
}

export class MachineQuery {
  @IsOptional() @IsEnum(MachineStatus) status?: MachineStatus;
  @IsOptional() @IsEnum(MachineOwnership) ownership?: MachineOwnership;
  @IsOptional() @Type(() => Number) @IsInt() customerId?: number;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}
