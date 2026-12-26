export const money = (v: string | number | null | undefined) =>
  `${Number(v ?? 0).toLocaleString('ar-EG-u-nu-latn', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ج.م`;

export const num = (v: number | null | undefined) => Number(v ?? 0).toLocaleString('ar-EG-u-nu-latn');

export const date = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString('ar-EG-u-nu-latn', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

export const dateTime = (v?: string | null) =>
  v ? new Date(v).toLocaleString('ar-EG-u-nu-latn', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

/** تاريخ بصيغة yyyy-mm-dd لحقول input[type=date] */
export const isoDate = (v?: string | Date | null) => {
  if (!v) return '';
  const d = new Date(v);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

/** الاسم الأساسي للعميل: اسم الجهة/الشركة لو موجود، وإلا اسم العميل */
export const customerName = (c?: { name?: string | null; companyName?: string | null } | null) =>
  (c?.companyName?.trim() || c?.name || '').trim();

/** اسم الشخص المسؤول: بيتعرض تحت اسم الجهة لو فيه جهة، وإلا null */
export const contactName = (c?: { name?: string | null; companyName?: string | null } | null) =>
  c?.companyName?.trim() && c?.name?.trim() ? c.name.trim() : null;
