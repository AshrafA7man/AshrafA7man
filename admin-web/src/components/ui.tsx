import { ButtonHTMLAttributes, createContext, forwardRef, InputHTMLAttributes, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useBlocker } from 'react-router-dom';
import { fileUrl, uploadImage } from '../lib/api';
import type { Tone } from '../lib/labels';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------- Button ----------
type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
const variants: Record<Variant, string> = {
  primary: 'bg-ink text-white hover:bg-ink-hover disabled:bg-ink-mute/40',
  secondary: 'border border-hairline-input bg-white text-ink hover:bg-canvas-soft disabled:text-ink-mute',
  danger: 'bg-danger text-white hover:brightness-95 disabled:opacity-50',
  success: 'bg-success text-white hover:brightness-95 disabled:opacity-50',
  ghost: 'text-ink-secondary hover:bg-canvas-soft',
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean }>(function Button({
  variant = 'primary', size = 'md', loading, className, children, disabled, ...rest
}, ref) {
  return (
    <button
      ref={ref}
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition disabled:cursor-not-allowed',
        size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-9 px-3.5 text-sm',
        variants[variant],
        className,
      )}
    >
      {loading && <Spinner small />}
      {children}
    </button>
  );
});

// ---------- Badge ----------
const tones: Record<Tone, string> = {
  gray: 'bg-canvas-soft text-ink-secondary ring-hairline',
  blue: 'bg-brand-ice text-primary ring-primary/15',
  amber: 'bg-[#fdf4e3] text-warning ring-warning/15',
  green: 'bg-[#eaf5ee] text-success ring-success/15',
  red: 'bg-[#fcecee] text-danger ring-danger/15',
  violet: 'bg-[#f0eefa] text-progress ring-progress/15',
};
const dots: Record<Tone, string> = {
  gray: 'bg-ink-mute', blue: 'bg-primary', amber: 'bg-warning', green: 'bg-success', red: 'bg-danger', violet: 'bg-progress',
};
export function Badge({ tone = 'gray', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[12px] font-medium ring-1 ring-inset', tones[tone])}>
      <span className={cx('h-1.5 w-1.5 rounded-full', dots[tone])} />
      {children}
    </span>
  );
}

// ---------- Layout bits ----------
export function Card({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 px-5 pb-1 pt-4">
          <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
          <div className="flex flex-wrap gap-2">{actions}</div>
        </header>
      )}
      <div className={title || actions ? 'px-5 pb-5 pt-3' : 'p-5'}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold leading-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-mute">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  return <span className={cx('inline-block animate-spin rounded-full border-2 border-current border-t-transparent', small ? 'h-3.5 w-3.5' : 'h-6 w-6 text-primary')} />;
}

export function Loading() {
  return <div className="flex justify-center py-16"><Spinner /></div>;
}

export function Empty({ children = 'لا توجد بيانات' }: { children?: ReactNode }) {
  return <div className="py-12 text-center text-sm text-ink-mute">{children}</div>;
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return <div className="rounded-lg border border-danger/20 bg-[#fcecee] px-3 py-2 text-sm text-danger">{(error as Error).message}</div>;
}

/**
 * خانة بعنوان. لو الخانة اللي جواها فيها required/min/minLength... والمستخدم داس حفظ،
 * الرسالة بتظهر تحتها بالعربي بدل فقاعة المتصفح (انظر lib/validity).
 */
export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: ReactNode; error?: string | null }) {
  const [native, setNative] = useState<string | null>(null);
  const shown = error ?? native;
  return (
    <label
      className="block"
      onInvalidCapture={(e) => {
        const el = e.target as HTMLInputElement;
        e.preventDefault(); // من غير فقاعة المتصفح
        setNative(el.validationMessage);
        if (el.form && el.form.querySelector(':invalid') === el) el.focus();
      }}
      onInputCapture={() => native && setNative(null)}
      onChangeCapture={() => native && setNative(null)}
    >
      <span className="label">{label}</span>
      {children}
      {shown ? <span className="mt-1 block text-xs font-medium text-danger" role="alert">{shown}</span>
        : hint && <span className="mt-1 block text-xs text-ink-mute">{hint}</span>}
    </label>
  );
}

/**
 * خانة تاريخ بصيغة يوم/شهر/سنة (المتصفح كان بيعرضها mm/dd/yyyy).
 * القيمة جوه yyyy-mm-dd زي input type=date، وزرار التقويم بيفتح منتقي المتصفح.
 */
export function DateInput({ value, onChange, required, min, max, className, title, ...rest }: {
  value: string; onChange: (v: string) => void; required?: boolean; min?: string; max?: string; className?: string; title?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'min' | 'max'>) {
  const toText = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
  const [text, setText] = useState(toText(value));
  const picker = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (toText(value) !== text && (value || text.length >= 10)) setText(toText(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const parse = (t: string): string | null => {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
    if (!m) return null;
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  const validate = (t: string) => {
    const el = textRef.current;
    if (!el) return;
    const iso = parse(t);
    let msg = '';
    if (t && !iso) msg = 'اكتب التاريخ يوم/شهر/سنة، مثلاً 07/12/2026';
    else if (iso && min && iso < min) msg = `التاريخ لازم يكون من ${toText(min)} أو بعده`;
    else if (iso && max && iso > max) msg = `التاريخ لازم يكون لحد ${toText(max)}`;
    el.setCustomValidity(msg);
  };
  useEffect(() => validate(text), [text, min, max]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={cx('relative', className)}>
      <input
        {...rest}
        ref={textRef}
        className="input num pl-10"
        dir="ltr"
        inputMode="numeric"
        placeholder="يوم/شهر/سنة"
        title={title}
        required={required}
        value={text}
        onChange={(e) => {
          // بيحط الـ / لوحده: 07122026 ← 07/12/2026
          let t = e.target.value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[^\d/]/g, '');
          if (!t.includes('/') && t.length > 2) t = t.length > 4 ? `${t.slice(0, 2)}/${t.slice(2, 4)}/${t.slice(4, 8)}` : `${t.slice(0, 2)}/${t.slice(2)}`;
          t = t.slice(0, 10);
          setText(t);
          const iso = parse(t);
          if (iso) onChange(iso);
          else if (!t) onChange('');
        }}
        onBlur={() => { const iso = parse(text); if (iso) setText(toText(iso)); }}
      />
      <button type="button" tabIndex={-1} aria-label="اختار من التقويم"
        className="absolute inset-y-0 left-0 flex w-9 items-center justify-center text-ink-mute hover:text-ink"
        onClick={() => { const p = picker.current; if (!p) return; try { p.showPicker(); } catch { p.focus(); } }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
      </button>
      <input ref={picker} type="date" tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 h-0 w-0 opacity-0"
        value={value} min={min} max={max} onChange={(e) => { onChange(e.target.value); setText(toText(e.target.value)); }} />
    </div>
  );
}

/** حقل تليفون: كيبورد أرقام على الموبايل */
export function PhoneInput({ value, onChange, invalid, ...rest }: { value: string; onChange: (v: string) => void; invalid?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <input {...rest} className={cx('input num', invalid && 'border-danger focus:border-danger focus:ring-danger/15')} type="tel" inputMode="numeric" autoComplete="tel"
      dir="ltr" maxLength={14} placeholder="01xxxxxxxxx" value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined} />
  );
}

/** كلمة سر مخفية مع زرار إظهار */
export function PasswordInput({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...rest} className="input pl-16" dir="ltr" type={show ? 'text' : 'password'} autoComplete="new-password" value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" onClick={() => setShow(!show)} className="absolute inset-y-0 left-1 my-1 rounded-md px-2 text-xs font-medium text-ink-secondary hover:bg-canvas-soft">
        {show ? 'إخفاء' : 'إظهار'}
      </button>
    </div>
  );
}

/**
 * بحث بقائمة عائمة فوق الحقول (مش بتزق النموذج)، والتنقل بالأسهم والاختيار بـ Enter.
 */
export function Combo<T>({
  value, onChange, items, onPick, renderItem, getKey, loading, empty, placeholder, autoFocus, minChars = 2,
}: {
  value: string; onChange: (v: string) => void; items: T[] | undefined; onPick: (item: T) => void;
  renderItem: (item: T) => ReactNode; getKey: (item: T) => string | number; loading?: boolean; empty?: ReactNode;
  placeholder?: string; autoFocus?: boolean; minChars?: number;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = items ?? [];
  const show = open && value.trim().length >= minChars;
  useEffect(() => setActive(0), [items]);
  const pick = (it: T) => { onPick(it); setOpen(false); };
  return (
    <div className="relative">
      <input
        className="input"
        role="combobox"
        aria-expanded={show}
        aria-autocomplete="list"
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!show) { if (e.key === 'ArrowDown') setOpen(true); return; }
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, list.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          else if (e.key === 'Enter') { e.preventDefault(); if (list[active]) pick(list[active]); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); }
        }}
      />
      {show && (
        <div role="listbox" onMouseDown={(e) => e.preventDefault()} className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-lg border border-hairline bg-white shadow-level-2">
          {loading && !items ? <div className="p-3 text-center text-sm text-ink-mute">جاري البحث...</div>
            : !list.length ? <div className="p-3 text-center text-sm text-ink-mute">{empty ?? 'مفيش نتائج'}</div>
              : list.map((it, i) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  key={getKey(it)}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(it)}
                  className={cx('block w-full border-b border-hairline px-3 py-2.5 text-right last:border-0', i === active ? 'bg-brand-ice' : 'bg-white')}
                >
                  {renderItem(it)}
                </button>
              ))}
        </div>
      )}
    </div>
  );
}

export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-hairline py-2.5 text-sm last:border-0">
      <span className="text-ink-mute">{label}</span>
      <span className="text-left font-medium text-ink">{children}</span>
    </div>
  );
}

export function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-center gap-2 pt-4 text-sm">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>السابق</Button>
      <span className="text-ink-mute">صفحة {page} من {pages}</span>
      <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>التالي</Button>
    </div>
  );
}

export function StatCard({ label, value, tone = 'blue', onClick, hint }: { label: string; value: ReactNode; tone?: Tone; onClick?: () => void; hint?: ReactNode }) {
  return (
    <button onClick={onClick} disabled={!onClick} className="card p-4 text-right transition enabled:hover:border-hairline-input enabled:hover:bg-canvas-soft">
      <div className="flex items-center gap-2 text-[13px] text-ink-mute"><span className={cx('h-1.5 w-1.5 rounded-full', dots[tone])} />{label}</div>
      <div className="num mt-1.5 text-2xl font-semibold leading-tight text-ink">{value}</div>
      {hint && <div className="mt-1 text-xs text-ink-mute">{hint}</div>}
    </button>
  );
}

// ---------- Modal ----------
/**
 * نافذة: العنوان ثابت فوق، والمحتوى بس اللي بيتمرر (فالضغط على شريط التمرير
 * مش بيقفلها). الضغط على الخلفية مش بيقفل، وEscape أو ✕ بيسألوا الأول لو اتكتب حاجة.
 */
// ---------- Confirm ----------
type ConfirmOpts = { title: string; body?: ReactNode; confirmText?: string; cancelText?: string; danger?: boolean };
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
/** نافذة تأكيد بنفس تصميم اللوحة بدل window.confirm */
export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const ask = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const done = (v: boolean) => { state?.resolve(v); setState(null); };
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // في التأكيدات الخطيرة الفوكس على "رجوع" عشان Enter بالغلط ميمسحش حاجة
  useEffect(() => { if (state) (state.danger ? cancelRef : okRef).current?.focus(); }, [state]);
  useEffect(() => {
    if (!state) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); done(false); } };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      {state && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center bg-shell/40 p-4 pt-[18vh]" role="presentation">
          <div role="alertdialog" aria-modal="true" aria-label={state.title} className="card w-full max-w-sm p-5 shadow-level-2">
            <h3 className="text-base font-semibold text-ink">{state.title}</h3>
            {state.body && <div className="mt-2 text-sm leading-relaxed text-ink-secondary">{state.body}</div>}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button ref={cancelRef} variant="secondary" onClick={() => done(false)}>{state.cancelText ?? 'رجوع'}</Button>
              <Button ref={okRef} variant={state.danger ? 'danger' : 'primary'} onClick={() => done(true)}>{state.confirmText ?? 'تأكيد'}</Button>
            </div>
          </div>
        </div>
      )}
    </ConfirmCtx.Provider>
  );
}

/**
 * منع ضياع اللي اتكتب: لو isDirty() بترجع true، الخروج من الصفحة (لينك، رجوع، تحديث، قفل التاب)
 * بيسأل الأول.
 */
export function useLeaveGuard(isDirty: () => boolean, active = true) {
  const confirm = useConfirm();
  const blocker = useBlocker(({ currentLocation, nextLocation }) => active && isDirty() && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    confirm({ title: 'تسيب الصفحة؟', body: 'البيانات اللي كتبتها هتضيع.', confirmText: 'سيبها', danger: true })
      .then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker, confirm]);
  useEffect(() => {
    if (!active) return;
    const h = (e: BeforeUnloadEvent) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [active, isDirty]);
}

/** بيتعرض بس والنافذة مفتوحة، عشان الراوتر بيدعم blocker واحد بس في نفس الوقت */
function LeaveGuard({ isDirty }: { isDirty: () => boolean }) {
  useLeaveGuard(isDirty);
  return null;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const dirty = useRef(false);
  const confirm = useConfirm();
  const isDirty = useCallback(() => dirty.current, []);
  const tryClose = useCallback(async () => {
    if (dirty.current && !(await confirm({ title: 'تجاهل التغييرات؟', body: 'اللي كتبته في النافذة دي هيضيع.', confirmText: 'تجاهل', cancelText: 'كمّل الكتابة', danger: true }))) return;
    onClose();
  }, [onClose, confirm]);

  useEffect(() => {
    if (!open) return;
    dirty.current = false;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); tryClose(); } };
    window.addEventListener('keydown', h);
    // الصفحة اللي ورا متتحركش طول ما النافذة مفتوحة
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, tryClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-shell/30 p-4 sm:pt-12" role="presentation">
      <LeaveGuard isDirty={isDirty} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx('card flex max-h-[calc(100dvh-2rem)] w-full flex-col shadow-level-2 sm:max-h-[calc(100dvh-6rem)]', wide ? 'max-w-3xl' : 'max-w-lg')}
        onInput={() => { dirty.current = true; }}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-hairline px-5 py-3.5">
          <h3 className="text-base font-semibold">{title}</h3>
          <button onClick={tryClose} className="rounded-md p-1.5 text-ink-mute hover:bg-canvas-soft hover:text-ink" aria-label="إغلاق">✕</button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
      </div>
    </div>
  );
}

/** زراير النافذة: بتفضل ظاهرة تحت حتى في النماذج الطويلة */
export function ModalActions({ children }: { children: ReactNode }) {
  return <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 mt-5 flex flex-wrap justify-end gap-2 border-t border-hairline bg-white px-5 py-3">{children}</div>;
}

// ---------- Toast ----------
type ToastItem = { id: number; text: string; error?: boolean };
const ToastCtx = createContext<(text: string, error?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, error = false) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, error }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 left-4 z-[60] flex flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} className={cx('rounded-lg px-4 py-2.5 text-sm text-white shadow-level-2', t.error ? 'bg-danger' : 'bg-ink')}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- Image ----------
export function Thumb({ src, alt = '' }: { src?: string | null; alt?: string }) {
  if (!src) return null;
  return (
    <a href={fileUrl(src)} target="_blank" rel="noreferrer" className="block">
      <img src={fileUrl(src)} alt={alt} className="h-24 w-24 rounded-lg border border-hairline object-cover hover:opacity-90" />
    </a>
  );
}

export function ImageUpload({ value, onChange, label = 'رفع صورة' }: { value?: string; onChange: (url: string) => void; label?: string }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <div className="flex items-center gap-3">
      {value && <Thumb src={value} />}
      <label className="cursor-pointer rounded-lg border border-dashed border-hairline-input px-3 py-2 text-sm text-ink-secondary hover:bg-canvas-soft">
        {busy ? 'جاري الرفع...' : label}
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setBusy(true);
            try { onChange(await uploadImage(f)); } catch (err) { toast((err as Error).message, true); } finally { setBusy(false); }
          }}
        />
      </label>
    </div>
  );
}

// ---------- Confirm with reason ----------
export function ReasonModal({
  open, onClose, title, label = 'السبب', confirmText = 'تأكيد', danger, onConfirm, intro,
}: { open: boolean; onClose: () => void; title: string; label?: string; confirmText?: string; danger?: boolean; onConfirm: (reason: string) => Promise<unknown>; intro?: ReactNode }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [touched, setTouched] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  useEffect(() => { if (open) { setReason(''); setError(null); setTouched(false); } }, [open]);
  const missing = reason.trim().length < 2;
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (missing) { setTouched(true); return; }
          setBusy(true);
          setError(null);
          try { await onConfirm(reason.trim()); qc.invalidateQueries(); toast('تم بنجاح'); onClose(); } catch (err) { setError(err); } finally { setBusy(false); }
        }}
      >
        {intro}
        <Field label={`${label} *`} error={touched && missing ? `اكتب ${label} الأول (حرفين على الأقل)` : null}>
          <textarea className="input" rows={3} autoFocus value={reason} aria-invalid={touched && missing} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <ErrorBox error={error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>رجوع</Button>
          <Button type="submit" variant={danger ? 'danger' : 'primary'} loading={busy}>{confirmText}</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
