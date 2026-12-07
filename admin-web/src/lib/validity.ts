/**
 * رسائل التحقق بالعربي بدل رسايل المتصفح الإنجليزي ("Please fill out this field"...).
 * بتشتغل على كل الخانات في اللوحة كلها: لو الخانة جوه <Field> الرسالة بتظهر تحتها بالأحمر،
 * ولو لوحدها بتظهر في فقاعة المتصفح بس بالعربي.
 */
type El = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const decimalsOf = (step: string) => (step.includes('.') ? step.split('.')[1].length : 0);

export function arabicMessage(el: El): string {
  const v = el.validity;
  if (v.valueMissing) {
    if (el instanceof HTMLSelectElement) return 'اختار من القايمة';
    if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) return 'لازم تختار';
    if (el instanceof HTMLInputElement && el.type === 'file') return 'اختار ملف';
    return 'الخانة دي مطلوبة';
  }
  if (el instanceof HTMLInputElement) {
    if (v.badInput) return el.type === 'number' ? 'اكتب رقم صحيح' : 'القيمة مش صحيحة';
    if (v.typeMismatch) return el.type === 'email' ? 'اكتب إيميل صحيح (مثلاً name@example.com)' : 'الصيغة مش صحيحة';
    if (v.rangeUnderflow) return `أقل قيمة مسموحة ${el.min}`;
    if (v.rangeOverflow) return `أكبر قيمة مسموحة ${el.max}`;
    if (v.stepMismatch) {
      const d = decimalsOf(el.step || '1');
      return d === 0 ? 'اكتب رقم صحيح من غير كسور' : `اكتب رقم بحد أقصى ${d} رقم بعد العلامة العشرية`;
    }
    if (v.patternMismatch) return el.title || 'الصيغة مش صحيحة';
  }
  if (v.tooShort) return `لازم ${(el as HTMLInputElement).minLength} حروف على الأقل (كتبت ${el.value.length})`;
  if (v.tooLong) return `بحد أقصى ${(el as HTMLInputElement).maxLength} حرف`;
  return el.validationMessage || 'القيمة مش صحيحة';
}

let installed = false;
export function installArabicValidation() {
  if (installed) return;
  installed = true;
  document.addEventListener('invalid', (e) => {
    const el = e.target as El;
    if (!el || !('validity' in el)) return;
    // لو فيه رسالة مخصوصة من الكود سيبها
    if (el.validity.customError && el.dataset.arMsg !== el.validationMessage) return;
    el.setCustomValidity('');
    const msg = arabicMessage(el);
    el.dataset.arMsg = msg;
    el.setCustomValidity(msg);
  }, true);
  const clear = (e: Event) => {
    const el = e.target as El;
    if (el && 'setCustomValidity' in el && el.dataset?.arMsg) {
      el.setCustomValidity('');
      delete el.dataset.arMsg;
    }
  };
  document.addEventListener('input', clear, true);
  document.addEventListener('change', clear, true);
}
