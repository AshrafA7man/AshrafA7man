import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import { QuickCustomerDto, QuickMachineDto } from '../tickets/tickets.dto';
import { DepositStatus, PaymentMethod, WorkshopStatus } from '@prisma/client';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// ---------- أماكن الصيانة ----------
export class LocationDto {
  @Transform(trim) @IsString() @MinLength(2, { message: 'اسم المكان مطلوب' }) @MaxLength(80)
  name!: string;
  @IsOptional() @Transform(trim) @IsString() address?: string;
  @IsOptional() @Transform(trim) @IsString() phone?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng?: number | null;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() sortOrder?: number;
}

export class UpdateLocationDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(2, { message: 'اسم المكان مطلوب' }) @MaxLength(80) name?: string;
  @IsOptional() @Transform(trim) @IsString() address?: string;
  @IsOptional() @Transform(trim) @IsString() phone?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng?: number | null;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() sortOrder?: number;
}

// ---------- طلبات الصيانة الداخلية ----------
/** العميل بيطلب يسلّم ماكينته في مكان صيانة */
export class RequestWorkshopDto {
  @Type(() => Number) @IsInt({ message: 'اختار الماكينة' }) machineId!: number;
  @Type(() => Number) @IsInt({ message: 'اختار مكان الصيانة' }) locationId!: number;
  @Transform(trim) @IsString() @MinLength(2, { message: 'اكتب وصف المشكلة' }) description!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) images?: string[];
  /** هيسلّم الماكينة امتى (اختياري) */
  @IsOptional() @IsDateString({}, { message: 'التاريخ غير صحيح' }) dropOffAt?: string;
}

/** المدير بيسجل ماكينة استلمها في مكان الصيانة على طول (أو بيعمل طلب نيابة عن العميل) */
export class AdminWorkshopDto extends RequestWorkshopDto {
  /** ماكينة موجودة، أو newMachine (مع عميل موجود أو newCustomer) */
  @IsOptional() @Type(() => Number) @IsInt({ message: 'اختار الماكينة' }) declare machineId: number;
  @IsOptional() @Type(() => Number) @IsInt({ message: 'اختار العميل' }) customerId?: number;
  @IsOptional() @ValidateNested() @Type(() => QuickCustomerDto) newCustomer?: QuickCustomerDto;
  @IsOptional() @ValidateNested() @Type(() => QuickMachineDto) newMachine?: QuickMachineDto;
  /** RECEIVED = الماكينة اتسلمت دلوقتي، ACCEPTED = مستنيين العميل يجيبها */
  @IsOptional() @IsIn(['ACCEPTED', 'RECEIVED']) status?: 'ACCEPTED' | 'RECEIVED';
  @IsOptional() @Transform(trim) @IsString() accessories?: string;
  @IsOptional() @Type(() => Number) @IsInt() technicianId?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) estimatedCost?: number;
}

export class UpdateWorkshopDto {
  @IsOptional() @Type(() => Number) @IsInt() locationId?: number;
  /** null = بدون فني */
  @IsOptional() @Type(() => Number) technicianId?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) estimatedCost?: number | null;
  @IsOptional() @Transform(trim) @IsString() accessories?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) description?: string;
}

export class AcceptWorkshopDto {
  @IsOptional() @Transform(trim) @IsString() note?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) estimatedCost?: number;
  @IsOptional() @Type(() => Number) @IsInt() locationId?: number;
}

export class WorkshopStatusDto {
  @IsIn(['RECEIVED', 'IN_REPAIR', 'READY', 'DELIVERED'], { message: 'الحالة غير صحيحة' })
  status!: 'RECEIVED' | 'IN_REPAIR' | 'READY' | 'DELIVERED';
  @IsOptional() @Transform(trim) @IsString() note?: string;
  /** وقت الاستلام: الحاجات اللي اتسلمت مع الماكينة */
  @IsOptional() @Transform(trim) @IsString() accessories?: string;
  /** التسليم والفاتورة لسه عليها فلوس: المدير أكد إنه هيسلّم برضه */
  @IsOptional() @IsBoolean() force?: boolean;
}

export class WorkshopReasonDto {
  @Transform(trim) @IsString() @MinLength(2, { message: 'اكتب السبب' }) reason!: string;
}

export class WorkshopNoteDto {
  @Transform(trim) @IsString() @MinLength(1, { message: 'اكتب الملاحظة' }) note!: string;
}

export class WorkshopQuery {
  @IsOptional() @IsEnum(WorkshopStatus) status?: WorkshopStatus;
  /** open = كل اللي لسه متسلمش للعميل */
  @IsOptional() @IsIn(['open', 'all']) scope?: 'open' | 'all';
  @IsOptional() @Type(() => Number) @IsInt() locationId?: number;
  @IsOptional() @Type(() => Number) @IsInt() customerId?: number;
  @IsOptional() @Type(() => Number) @IsInt() machineId?: number;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

// ---------- العربون ----------
export class DepositDto {
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }, { message: 'المبلغ غير صحيح' }) @Min(1, { message: 'المبلغ لازم يكون أكبر من صفر' })
  amount!: number;
  @IsEnum(PaymentMethod, { message: 'اختار طريقة الدفع' }) method!: PaymentMethod;
  /** صورة إيصال التحويل */
  @IsOptional() @IsString() receiptUrl?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) note?: string;
}

export class DepositQuery {
  @IsOptional() @IsEnum(DepositStatus) status?: DepositStatus;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}
