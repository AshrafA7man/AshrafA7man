import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class NewReadingDto {
  @Type(() => Number) @IsInt({ message: 'رقم العداد لازم يكون رقم صحيح' }) @Min(0)
  counter!: number;

  /** صورة ورقة التست */
  @IsOptional() @IsString()
  imageUrl?: string;

  @IsOptional() @IsString()
  notes?: string;

  @IsOptional() @Type(() => Number) @IsInt()
  ticketId?: number;
}
