import type { MouseEvent } from 'react';

/** الصف كله يفتح التفاصيل، إلا لو الضغطة على زرار/لينك/اختيار جوه الصف أو المستخدم بيحدد نص */
export function rowClick(e: MouseEvent, go: () => void) {
  if ((e.target as HTMLElement).closest('a,button,select,input,textarea,label,[role="listbox"]')) return;
  if (window.getSelection()?.toString()) return;
  go();
}
