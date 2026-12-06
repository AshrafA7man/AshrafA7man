import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsEnum, IsOptional, IsString, Matches, MinLength, ValidateIf, ValidateNested,
} from 'class-validator';
import { CustomerType } from '@prisma/client';
import { NewMachineDto } from '../machines/machine.dto';

export class LoginDto {
  /** الإيميل (للمدير والفني) أو رقم التليفون (للعميل) */
  @IsString() @MinLength(3)
  identifier!: string;

  @IsString() @MinLength(1)
  password!: string;
}

export class RegisterCustomerDto {
  @IsString() @MinLength(2, { message: 'الاسم مطلوب' })
  name!: string;

  @IsString()
  @Matches(/^[+\d\s\-()٠-٩]{8,20}$/, { message: 'رقم التليفون غير صحيح' })
  phone!: string;

  @IsString() @MinLength(6, { message: 'كلمة السر لازم تكون 6 حروف على الأقل' })
  password!: string;

  @IsOptional() @IsString()
  address?: string;

  @IsOptional() @IsString()
  companyName?: string;

  /** تصنيف العميل: فردي / حكومي / تجاري / أخرى */
  @IsEnum(CustomerType, { message: 'اختار تصنيف العميل' })
  customerType!: CustomerType;

  /** مطلوب لو التصنيف "أخرى" */
  @ValidateIf((o) => o.customerType === CustomerType.OTHER)
  @IsString() @MinLength(2, { message: 'اكتب التصنيف' })
  customerTypeOther?: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'لازم تضيف ماكينة أو طابعة واحدة على الأقل' })
  @ValidateNested({ each: true })
  @Type(() => NewMachineDto)
  machines!: NewMachineDto[];
}

export class ChangePasswordDto {
  @IsString()
  currentPassword!: string;

  @IsString() @MinLength(6, { message: 'كلمة السر لازم تكون 6 حروف على الأقل' })
  newPassword!: string;
}

export class UpdateProfileDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() companyName?: string;
  @IsOptional() @IsEnum(CustomerType) customerType?: CustomerType;
  @IsOptional() @IsString() customerTypeOther?: string;
}
