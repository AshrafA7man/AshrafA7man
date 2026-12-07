import { useMemo, useState } from 'react';
import { fileUrl } from '../lib/api';
import { useApi } from '../lib/hooks';
import { machineKindLabel } from '../lib/labels';
import type { MachineKind, MachineModel } from '../lib/types';
import { MachineKindIcon } from './MachineKind';
import { Button, Combo } from './ui';

/** صورة الموديل، ولو مفيش صورة أيقونة النوع */
export function ModelImage({ url, kind, size = 48 }: { url?: string | null; kind?: MachineKind | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-hairline bg-white" style={{ width: size, height: size }}>
      {url && !broken
        ? <img src={fileUrl(url)} alt="" loading="lazy" className="h-full w-full object-contain" onError={() => setBroken(true)} />
        : <MachineKindIcon kind={kind} size={Math.round(size * 0.6)} className="text-primary" />}
    </span>
  );
}

/** كل كلمة لازم تكون في الماركة أو الموديل: "kyocera 4002" أو "4002" */
export function matchModel(m: MachineModel, q: string) {
  const hay = `${m.brand} ${m.model} ${machineKindLabel[m.kind]}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

export function useMachineModels(enabled = true) {
  return useApi<MachineModel[]>(enabled ? '/machine-models' : null);
}

/**
 * اختيار الموديل من القايمة. لو مش لاقيه المستخدم بيكتب الماركة والموديل يدوي في الحقول اللي تحته.
 */
export function ModelPicker({ catalogId, onPick, onClear, autoFocus }: {
  catalogId: number | null; onPick: (m: MachineModel) => void; onClear: () => void; autoFocus?: boolean;
}) {
  const { data: models, isLoading } = useMachineModels();
  const [q, setQ] = useState('');
  const picked = catalogId != null ? models?.find((m) => m.id === catalogId) : undefined;
  const results = useMemo(() => (models ?? []).filter((m) => matchModel(m, q)).slice(0, 40), [models, q]);

  if (catalogId != null && picked) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-primary/30 bg-brand-ice px-3 py-2">
        <ModelImage url={picked.imageUrl} kind={picked.kind} size={56} />
        <div className="min-w-0 flex-1 text-sm">
          <div className="font-semibold text-ink" dir="ltr" style={{ textAlign: 'right' }}>{picked.brand} {picked.model}</div>
          <div className="text-xs text-ink-mute">{machineKindLabel[picked.kind]} · من قايمة الموديلات</div>
        </div>
        <Button type="button" size="sm" variant="secondary" onClick={() => { setQ(''); onClear(); }}>تغيير</Button>
      </div>
    );
  }
  return (
    <div>
      <Combo
        autoFocus={autoFocus}
        minChars={1}
        value={q}
        onChange={setQ}
        placeholder="ابحث بالماركة أو الموديل، مثلاً: kyocera 4002"
        items={isLoading ? undefined : results}
        loading={isLoading}
        onPick={(m) => { setQ(''); onPick(m); }}
        getKey={(m) => m.id}
        empty="مش لاقيه في القايمة؟ اكتب الماركة والموديل يدوي تحت"
        renderItem={(m) => (
          <div className="flex items-center gap-3">
            <ModelImage url={m.imageUrl} kind={m.kind} size={40} />
            <div className="min-w-0 text-sm">
              <div className="truncate text-ink" dir="ltr" style={{ textAlign: 'right' }}>{m.brand} {m.model}</div>
              <div className="text-xs text-ink-mute">{machineKindLabel[m.kind]}</div>
            </div>
          </div>
        )}
      />
      <p className="mt-1 text-xs text-ink-mute">مش لاقي الماكينة؟ اكتب الماركة والموديل يدوي في الخانات اللي تحت.</p>
    </div>
  );
}
