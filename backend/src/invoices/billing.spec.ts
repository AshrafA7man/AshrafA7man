import { computeRental, invoiceTotals, lineTotal } from './billing';

describe('computeRental', () => {
  const contract = { baseFee: 1000, baseCopies: 1000, extraCopyPrice: 1.5 };

  it('يحسب المبلغ الثابت فقط لو النسخ أقل من الأساسي', () => {
    const r = computeRental({ ...contract, previousCounter: 5000, currentCounter: 5800 });
    expect(r.copies).toBe(800);
    expect(r.extraCopies).toBe(0);
    expect(r.total.toString()).toBe('1000');
  });

  it('يحسب المبلغ الثابت فقط لو النسخ تساوي الأساسي بالظبط', () => {
    const r = computeRental({ ...contract, previousCounter: 0, currentCounter: 1000 });
    expect(r.extraCopies).toBe(0);
    expect(r.total.toNumber()).toBe(1000);
  });

  it('يضيف سعر النسخ الزيادة', () => {
    const r = computeRental({ ...contract, previousCounter: 5000, currentCounter: 6200 });
    expect(r.copies).toBe(1200);
    expect(r.extraCopies).toBe(200);
    expect(r.extraAmount.toNumber()).toBe(300);
    expect(r.total.toNumber()).toBe(1300);
  });

  it('يتعامل مع الكسور بدقة', () => {
    const r = computeRental({ baseFee: '999.99', baseCopies: 0, extraCopyPrice: '0.1', previousCounter: 0, currentCounter: 3 });
    expect(r.total.toString()).toBe('1000.29');
  });

  it('يرفض لو العداد الحالي أقل من السابق', () => {
    expect(() => computeRental({ ...contract, previousCounter: 100, currentCounter: 50 })).toThrow();
  });

  it('يقبل صفر نسخ', () => {
    const r = computeRental({ ...contract, previousCounter: 100, currentCounter: 100 });
    expect(r.copies).toBe(0);
    expect(r.total.toNumber()).toBe(1000);
  });
});

describe('invoice totals', () => {
  it('البند المشمول بالضمان إجماليه صفر', () => {
    expect(lineTotal({ qty: 2, unitPrice: 150, covered: true }).toNumber()).toBe(0);
    expect(lineTotal({ qty: 2, unitPrice: 150, covered: false }).toNumber()).toBe(300);
  });

  it('يجمع البنود ويطرح الخصم', () => {
    const t = invoiceTotals(
      [
        { qty: 1, unitPrice: 200, covered: false },
        { qty: 3, unitPrice: '33.33', covered: false },
        { qty: 1, unitPrice: 500, covered: true },
      ],
      50,
    );
    expect(t.subtotal.toString()).toBe('299.99');
    expect(t.total.toString()).toBe('249.99');
  });

  it('يرفض الخصم الأكبر من الإجمالي', () => {
    expect(() => invoiceTotals([{ qty: 1, unitPrice: 10, covered: false }], 11)).toThrow();
  });

  it('يرفض الكمية الصفر أو الكسرية', () => {
    expect(() => lineTotal({ qty: 0, unitPrice: 10, covered: false })).toThrow();
    expect(() => lineTotal({ qty: 1.5, unitPrice: 10, covered: false })).toThrow();
  });
});
