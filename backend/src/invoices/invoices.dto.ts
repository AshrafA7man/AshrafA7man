import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Matches, Min, ValidateNested,
} from 'class-validator';
import { InvoiceStatus, InvoiceType, PaymentMethod } from '@prisma/client';

export class ServiceLineDto {
  /** صنف من العهدة. لو فاضي يبقى بند خدمة (مصنعية / زيارة) */
  @IsOptional() @Type(() => Number) @IsInt()
  itemId?: number;

  @IsOptional() @IsString()
  description?: string;

  @Type(() => Number) @IsInt() @Min(1)
  qty!: number;

  /** مطلوب لبنود الخدمة. لبنود الأصناف بياخد سعر الصنف (المدير بس يقدر يغيّره) */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  unitPrice?: number;

  /** مشمول بالضمان / العقد. لو مش محدد بيتحدد حسب حالة الماكينة */
  @IsOptional() @IsBoolean()
  covered?: boolean;
}

export class CreateServiceInvoiceDto {
  @Type(() => Number) @IsInt()
  ticketId!: number;

  @IsArray() @ArrayMinSize(1, { message: 'الفاتورة لازم يكون فيها بند واحد على الأقل' })
  @ValidateNested({ each: true }) @Type(() => ServiceLineDto)
  lines!: ServiceLineDto[];

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  discount?: number;

  @IsOptional() @IsString()
  notes?: string;

  /** المدير: العميل دفع وقت عمل الفاتورة */
  @IsOptional() @IsBoolean()
  collectNow?: boolean;

  /** المدير أكّد إن الدفع اتعمل قبل موافقة العميل من التطبيق */
  @IsOptional() @IsBoolean()
  confirmUnapproved?: boolean;

  /** الفلوس وصلت الإدارة مباشرة (مش مع الفني) */
  @IsOptional() @IsBoolean()
  paidToOffice?: boolean;

  @IsOptional() @IsEnum(PaymentMethod, { message: 'طريقة الدفع غير صحيحة' })
  method?: PaymentMethod;

  /** كود فريد من موبايل الفني: لو الفاتورة اتبعتت مرتين (مزامنة بعد انقطاع النت) متتكررش */
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9_-]{8,64}$/, { message: 'كود الفاتورة غير صحيح' })
  clientRef?: string;

  /** وقت عمل الفاتورة على الموبايل وهو من غير نت */
  @IsOptional() @IsDateString({}, { message: 'وقت الفاتورة غير صحيح' })
  offlineCreatedAt?: string;
}

export class ExtraLineDto {
  @IsString() description!: string;
  @Type(() => Number) @IsInt() @Min(1) qty!: number;
  @Type(() => Number) @IsNumber() @Min(0) unitPrice!: number;
}

export class CreateRentalInvoiceDto {
  @Type(() => Number) @IsInt()
  machineId!: number;

  @Type(() => Number) @IsInt() @Min(0)
  previousCounter!: number;

  @Type(() => Number) @IsInt() @Min(0)
  currentCounter!: number;

  @IsDateString() periodStart!: string;
  @IsDateString() periodEnd!: string;

  /** لو مش محددين بياخدوا قيم العقد */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) baseFee?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) baseCopies?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) extraCopyPrice?: number;

  /** بنود إضافية (مثلاً رسوم أخرى) */
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ExtraLineDto)
  extraLines?: ExtraLineDto[];

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  discount?: number;

  @IsOptional() @IsString()
  notes?: string;
}

export class RentalPreviewQuery {
  @Type(() => Number) @IsInt()
  machineId!: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  currentCounter?: number;
}

export class PayDto {
  /** لو فاضي = الباقي كله */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }, { message: 'المبلغ غير صحيح' }) @Min(0.01, { message: 'المبلغ لازم يكون أكبر من صفر' })
  amount?: number;

  @IsOptional() @IsEnum(PaymentMethod, { message: 'طريقة الدفع غير صحيحة' })
  method?: PaymentMethod;

  @IsOptional() @IsDateString({}, { message: 'تاريخ الدفع غير صحيح' })
  paidAt?: string;

  /** للمدير: لو الفلوس اتحصّلت عن طريق فني، تتسجل في عهدته النقدية */
  @IsOptional() @Type(() => Number) @IsInt()
  collectedByTechnicianId?: number;

  /** المدير أكّد إن الدفع اتعمل قبل موافقة العميل من التطبيق */
  @IsOptional() @IsBoolean()
  confirmUnapproved?: boolean;

  @IsOptional() @IsString()
  note?: string;
}

export class CancelDto {
  @IsString() reason!: string;
}

export class InvoiceQuery {
  @IsOptional() @IsEnum(InvoiceType) type?: InvoiceType;
  @IsOptional() @IsEnum(InvoiceStatus) status?: InvoiceStatus;
  @IsOptional() @Type(() => Number) @IsInt() customerId?: number;
  @IsOptional() @Type(() => Number) @IsInt() technicianId?: number;
  @IsOptional() @Type(() => Number) @IsInt() machineId?: number;
  @IsOptional() @Type(() => Number) @IsInt() ticketId?: number;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}
