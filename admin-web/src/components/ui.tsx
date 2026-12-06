import { ButtonHTMLAttributes, createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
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

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-mute">{hint}</span>}
    </label>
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
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-shell/30 p-4 pt-16" onMouseDown={onClose}>
      <div className={cx('card w-full shadow-level-2', wide ? 'max-w-3xl' : 'max-w-lg')} onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
          <h3 className="text-base font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-md p-1.5 text-ink-mute hover:bg-canvas-soft hover:text-ink" aria-label="إغلاق">✕</button>
        </header>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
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
  const qc = useQueryClient();
  const toast = useToast();
  useEffect(() => { if (open) { setReason(''); setError(null); } }, [open]);
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try { await onConfirm(reason); qc.invalidateQueries(); toast('تم بنجاح'); onClose(); } catch (err) { setError(err); } finally { setBusy(false); }
        }}
      >
        <Field label={label}><textarea className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={2} /></Field>
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>رجوع</Button>
          <Button type="submit" variant={danger ? 'danger' : 'primary'} loading={busy}>{confirmText}</Button>
        </div>
      </form>
    </Modal>
  );
}
