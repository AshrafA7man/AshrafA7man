/** توحيد صيغة رقم التليفون: إزالة المسافات والشرطات وتحويل الأرقام العربية */
export function normalizePhone(input: string): string {
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  return input
    .trim()
    .replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d)))
    .replace(/[\s\-()]/g, '');
}

export const PHONE_REGEX = /^\+?\d{8,15}$/;
