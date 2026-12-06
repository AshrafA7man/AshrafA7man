import { Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsEnum, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { CustomerType } from '@prisma/client';

export class CreateTechnicianDto {
  @IsString() @MinLength(2) name!: string;
  @IsEmail({}, { message: 'الإيميل غير صحيح' }) email!: string;
  @IsOptional() @IsString() phone?: string;
  /** كلمة سر مؤقتة، الفني هيغيّرها أول ما يدخل */
  @IsString() @MinLength(6, { message: 'كلمة السر لازم تكون 6 حروف على الأقل' }) password!: string;
}

export class UpdateUserDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() companyName?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsEnum(CustomerType) customerType?: CustomerType;
  @IsOptional() @IsString() customerTypeOther?: string;
  /** للفني: تفعيل تتبع الموقع المباشر */
  @IsOptional() @IsBoolean() trackLocation?: boolean;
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
  @IsOptional() @IsEnum(CustomerType) customerType?: CustomerType;
  @IsOptional() @IsString() customerTypeOther?: string;
}

export class UserQuery {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsEnum(CustomerType) customerType?: CustomerType;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}
