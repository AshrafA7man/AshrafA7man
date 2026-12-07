import { ButtonHTMLAttributes, createContext, InputHTMLAttributes, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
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

export function Button({
  variant = 'primary', size = 'md', loading, className, children, disabled, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button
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
}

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

export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: ReactNode; error?: string | null }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs font-medium text-danger" role="alert">{error}</span>
        : hint && <span className="mt-1 block text-xs text-ink-mute">{hint}</span>}
    </label>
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
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const dirty = useRef(false);
  const tryClose = useCallback(() => {
    if (dirty.current && !window.confirm('تجاهل التغييرات اللي كتبتها؟')) return;
    onClose();
  }, [onClose]);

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
  open, onClose, title, label = 'السبب', confirmText = 'تأكيد', danger, onConfirm,
}: { open: boolean; onClose: () => void; title: string; label?: string; confirmText?: string; danger?: boolean; onConfirm: (reason: string) => Promise<unknown> }) {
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
