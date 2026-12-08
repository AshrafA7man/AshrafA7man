import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsEnum, IsOptional, IsString, Matches, MinLength, ValidateIf, ValidateNested,
} from 'class-validator';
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

  /** مطلوبة إلا لو بيسجل بحساب جوجل */
  @ValidateIf((o) => !o.googleIdToken || o.password !== undefined)
  @IsString() @MinLength(6, { message: 'كلمة السر لازم تكون 6 حروف على الأقل' })
  password?: string;

  /** التسجيل بحساب جوجل: التوكن اللي رجع من جوجل */
  @IsOptional() @IsString()
  googleIdToken?: string;

  @IsOptional() @IsString()
  address?: string;

  @IsOptional() @IsString()
  companyName?: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'لازم تضيف ماكينة أو طابعة واحدة على الأقل' })
  @ValidateNested({ each: true })
  @Type(() => NewMachineDto)
  machines!: NewMachineDto[];
}

export class GoogleTokenDto {
  @IsString() @MinLength(10)
  idToken!: string;
}

export class GoogleClientDto {
  @IsString()
  clientId!: string;
}

export class ChangePasswordDto {
  /** مش مطلوبة لو الحساب اتعمل بجوجل ومعندوش كلمة سر */
  @IsOptional() @IsString()
  currentPassword?: string;

  @IsString() @MinLength(6, { message: 'كلمة السر لازم تكون 6 حروف على الأقل' })
  newPassword!: string;
}

export class UpdateProfileDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() companyName?: string;
}
