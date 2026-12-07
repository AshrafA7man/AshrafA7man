import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

const D = Prisma.Decimal;
type Num = number | string | Prisma.Decimal;

const round2 = (d: Prisma.Decimal) => d.toDecimalPlaces(2, D.ROUND_HALF_UP);

export interface LineInput {
  qty: number;
  unitPrice: Num;
  covered: boolean;
}

/** إجمالي البند: صفر لو مشمول بالضمان */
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
