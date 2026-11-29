import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

const D = Prisma.Decimal;
type Num = number | string | Prisma.Decimal;

const round2 = (d: Prisma.Decimal) => d.toDecimalPlaces(2, D.ROUND_HALF_UP);

export interface RentalInput {
  baseFee: Num;
  baseCopies: number;
  extraCopyPrice: Num;
  previousCounter: number;
  currentCounter: number;
}

export interface RentalResult {
  copies: number;
  extraCopies: number;
  baseFee: Prisma.Decimal;
  extraAmount: Prisma.Decimal;
  total: Prisma.Decimal;
}

/**
 * حساب فاتورة الإيجار:
 * النسخ = العداد الحالي − العداد السابق
 * الإجمالي = المبلغ الثابت + (النسخ الزيادة عن الأساسي × سعر النسخة الزيادة)
 * مثال: أساسي 1000 نسخة بـ 1000 جنيه، والعميل طبع 1200 بسعر 1.5 للزيادة
 *       = 1000 + 200 × 1.5 = 1300 جنيه
 */
export function computeRental(input: RentalInput): RentalResult {
  const { previousCounter, currentCounter, baseCopies } = input;
  if (!Number.isInteger(previousCounter) || !Number.isInteger(currentCounter) || previousCounter < 0) {
    throw new BadRequestException('قراءات العداد غير صحيحة');
  }
  if (currentCounter < previousCounter) {
    throw new BadRequestException(`العداد الحالي (${currentCounter}) أقل من العداد السابق (${previousCounter})`);
  }
  if (!Number.isInteger(baseCopies) || baseCopies < 0) throw new BadRequestException('عدد النسخ الأساسي غير صحيح');
  const copies = currentCounter - previousCounter;
  const extraCopies = Math.max(0, copies - baseCopies);
  const baseFee = round2(new D(input.baseFee));
  const extraAmount = round2(new D(input.extraCopyPrice).mul(extraCopies));
  return { copies, extraCopies, baseFee, extraAmount, total: baseFee.add(extraAmount) };
}

export interface LineInput {
  qty: number;
  unitPrice: Num;
  covered: boolean;
}

/** إجمالي البند: صفر لو مشمول بالضمان / العقد */
export function lineTotal(l: LineInput): Prisma.Decimal {
  if (!Number.isInteger(l.qty) || l.qty < 1) throw new BadRequestException('الكمية لازم تكون رقم صحيح أكبر من صفر');
  const price = new D(l.unitPrice);
  if (price.isNegative()) throw new BadRequestException('السعر لا يمكن أن يكون بالسالب');
  return l.covered ? new D(0) : round2(price.mul(l.qty));
}

export function invoiceTotals(lines: LineInput[], discount: Num = 0) {
  const totals = lines.map(lineTotal);
  const subtotal = totals.reduce((s, t) => s.add(t), new D(0));
  const disc = round2(new D(discount));
  if (disc.isNegative()) throw new BadRequestException('الخصم لا يمكن أن يكون بالسالب');
  if (disc.greaterThan(subtotal)) throw new BadRequestException('الخصم أكبر من إجمالي الفاتورة');
  return { lineTotals: totals, subtotal, discount: disc, total: subtotal.sub(disc) };
}
