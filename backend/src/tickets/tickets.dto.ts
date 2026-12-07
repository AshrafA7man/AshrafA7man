import { Transform } from 'class-transformer';
import { Type } from 'class-transformer';
import { IsArray, IsEnum, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { TicketStatus, TicketType } from '@prisma/client';

export class CreateTicketDto {
  @IsEnum(TicketType, { message: 'نوع الطلب غير صحيح' })
  type!: TicketType;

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
  @IsOptional() @Type(() => Number) @IsInt() customerId?: number;
  @IsOptional() @Type(() => Number) @IsInt() machineId?: number;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}
