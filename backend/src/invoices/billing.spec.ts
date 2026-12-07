import { invoiceTotals, lineTotal } from './billing';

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
