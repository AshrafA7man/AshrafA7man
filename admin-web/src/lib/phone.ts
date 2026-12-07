/** أرقام عربي/فارسي ← إنجليزي، وشيل المسافات والشرط */
export function normalizePhone(v: string) {
  return v
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-()]/g, '')
    .replace(/^\+?20(?=1)/, '0');
}

/** موبايل مصري: 11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015 */
export const EG_MOBILE = /^01[0125]\d{8}$/;

export function phoneError(v: string, required = true): string | null {
  const p = normalizePhone(v);
  if (!p) return required ? 'رقم التليفون مطلوب' : null;
  if (!/^\d+$/.test(p)) return 'رقم التليفون أرقام بس';
  if (p.length !== 11) return `رقم التليفون 11 رقم (كتبت ${p.length})`;
  if (!EG_MOBILE.test(p)) return 'لازم يبدأ بـ 010 أو 011 أو 012 أو 015';
  return null;
}
