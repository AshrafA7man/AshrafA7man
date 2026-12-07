/** توحيد صيغة رقم التليفون: إزالة المسافات والشرطات وتحويل الأرقام العربية و+20 لـ 0 */
export function normalizePhone(input: string): string {
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  return input
    .trim()
    .replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d)))
    .replace(/[\s\-()]/g, '')
    .replace(/^(\+|00)20(?=1)/, '0');
}

/** موبايل مصري: 11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015 */
export const PHONE_REGEX = /^01[0125]\d{8}$/;
