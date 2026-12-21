import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsEmail, IsEnum, IsIn, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';

export class CreateTechnicianDto {
  @IsString() @MinLength(2) name!: string;
  @IsEmail({}, { message: 'الإيميل غير صحيح' }) email!: string;
  @IsOptional() @IsString() phone?: string;
  /** كلمة سر مؤقتة، الفني هيغيّرها أول ما يدخل */
  @IsString() @MinLength(6, { message: 'كلمة السر لازم تكون 6 حروف على الأقل' }) password!: string;
  /** SUPERVISOR = مدير فنيين */
  @IsOptional() @IsIn(['TECHNICIAN', 'SUPERVISOR']) role?: 'TECHNICIAN' | 'SUPERVISOR';
  /** للفني: مديرين الفنيين اللي تبعهم (ممكن أكتر من واحد) */
  @IsOptional() @IsArray() @Type(() => Number) @IsInt({ each: true }) supervisorIds?: number[];
  /** لمدير الفنيين: نقطة الاستلام */
  @IsOptional() @Type(() => Number) @IsInt() locationId?: number;
}

export class UpdateUserDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() companyName?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  /** للفني: تفعيل تتبع الموقع المباشر */
  @IsOptional() @IsBoolean() trackLocation?: boolean;
  /** للفني: مديرين الفنيين اللي تبعهم ([] = من غير مدير) */
  @IsOptional() @IsArray() @Type(() => Number) @IsInt({ each: true }) supervisorIds?: number[];
  /** لمدير الفنيين: نقطة الاستلام (null = من غير) */
  @IsOptional() @Type(() => Number) locationId?: number | null;
}

export class ResetPasswordDto {
  @IsString() @MinLength(6, { message: 'كلمة السر لازم تكون 6 حروف على الأقل' }) password!: string;
}

export class CreateCustomerDto {
  @IsString() @MinLength(2) name!: string;
  @IsString() phone!: string;
  @IsString() @MinLength(6) password!: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() companyName?: string;
}

export class UserQuery {
  @IsOptional() @IsString() search?: string;
  /** للفنيين: all = الفنيين ومديرين الفنيين، SUPERVISOR = المديرين بس. الافتراضي الفنيين بس */
  @IsOptional() @IsIn(['all', 'TECHNICIAN', 'SUPERVISOR']) role?: string;
  @IsOptional() @Type(() => Number) @IsInt() supervisorId?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}
