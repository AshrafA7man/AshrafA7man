import { machineKindHint, machineKindLabel } from '../lib/labels';
import type { MachineKind } from '../lib/types';

export const MACHINE_KINDS: MachineKind[] = ['COPIER', 'PRINTER', 'MULTIFUNCTION'];

/** أيقونة لكل نوع جهاز (نفس الرسمة في تطبيقات الموبايل) */
export function MachineKindIcon({ kind, size = 20, className = '' }: { kind?: MachineKind | null; size?: number; className?: string }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, className, 'aria-hidden': true };
  if (kind === 'COPIER') {
    // ماكينة تصوير أرضية: غطا الزجاج فوق، والجسم بأدراج الورق
    return (
      <svg {...common}>
        <path d="M3 3.5h18v3H3z" />
        <rect x="4" y="6.5" width="16" height="15" rx="1.5" />
        <path d="M4 11.5h16M4 16.5h16M10 14h4M10 19h4M14.5 9h3" />
      </svg>
    );
  }
  if (kind === 'MULTIFUNCTION') {
    // طابعة فوقها سكانر
    return (
      <svg {...common}>
        <path d="M4 2.5h16a1 1 0 0 1 1 1V6H3V3.5a1 1 0 0 1 1-1z" />
        <path d="M6 18H4a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-2" />
        <path d="M6 14.5h12v7H6zM17.5 11h.5" />
      </svg>
    );
  }
  // طابعة (والماكينات القديمة اللي من غير نوع)
  return (
    <svg {...common}>
      <path d="M6 9V3h12v6" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 14h12v8H6z" />
    </svg>
  );
}

/** كارت صغير فيه الأيقونة واسم النوع - للجداول والتفاصيل */
export function MachineKindTag({ kind }: { kind?: MachineKind | null }) {
  if (!kind) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-ink-secondary">
      <MachineKindIcon kind={kind} size={14} /> {machineKindLabel[kind]}
    </span>
  );
}

/** اختيار نوع الجهاز: 3 كروت بأيقونات */
export function MachineKindPicker({ value, onChange, error }: { value: MachineKind | null; onChange: (k: MachineKind) => void; error?: boolean }) {
  return (
    <div>
      <div className="mb-1.5 text-sm font-medium text-ink">نوع الجهاز *</div>
      <div role="radiogroup" aria-label="نوع الجهاز" className="grid grid-cols-3 gap-2">
        {MACHINE_KINDS.map((k) => {
          const on = value === k;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(k)}
              className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-center transition ${
                on ? 'border-primary bg-brand-ice text-primary ring-2 ring-primary/20' : 'border-hairline bg-white text-ink-secondary hover:border-primary/50 hover:text-ink'
              }`}
            >
              <MachineKindIcon kind={k} size={30} />
              <span className={`text-sm font-semibold ${on ? 'text-primary' : 'text-ink'}`}>{machineKindLabel[k]}</span>
              <span className="text-[11px] leading-tight text-ink-mute">{machineKindHint[k]}</span>
            </button>
          );
        })}
      </div>
      {error && <div className="mt-1 text-xs text-danger">اختار نوع الجهاز</div>}
    </div>
  );
}
