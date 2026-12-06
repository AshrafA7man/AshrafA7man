import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import type { CustodyBalance, Item, User } from '../lib/types';
import { Button, ErrorBox, Field, Modal } from './ui';

/**
 * صرف أصناف من المخزن لعهدة فني، أو مرتجع من عهدته للمخزن.
 * لو [technicianId] مش محدد، المدير بيختار الفني من جوه النافذة.
 */
export default function CustodyModal({
  open, onClose, technicianId, mode, initialItemId,
}: { open: boolean; onClose: () => void; technicianId?: number; mode: 'issue' | 'return'; initialItemId?: number }) {
  const [techId, setTechId] = useState<number | undefined>(technicianId);
  const { data: techs } = useApi<User[]>(open && !technicianId ? '/technicians' : null);
  const { data: items } = useApi<Item[]>(open && mode === 'issue' ? '/items' : null);
  const { data: balances } = useApi<CustodyBalance[]>(open && mode === 'return' && techId ? `/custody/technicians/${techId}` : null);
  const [lines, setLines] = useState<{ itemId: number; qty: number }[]>([]);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (open) {
      setTechId(technicianId);
      setLines(initialItemId ? [{ itemId: initialItemId, qty: 1 }] : []);
      setNote('');
    }
  }, [open, technicianId, initialItemId]);
  const act = useAction((body: object) => api(`/custody/${mode}`, { body }), mode === 'issue' ? 'تم الصرف وإرسال إشعار للفني' : 'تم تسجيل المرتجع');

  const options = mode === 'issue'
    ? (items ?? []).filter((i) => i.active && i.warehouseQty > 0).map((i) => ({ id: i.id, name: i.name, available: i.warehouseQty, unit: i.unit }))
    : (balances ?? []).map((b) => ({ id: b.itemId, name: b.item.name, available: b.qty, unit: b.item.unit }));
  const byId = new Map(options.map((o) => [o.id, o]));
  const loaded = mode === 'issue' ? items !== undefined : !techId || balances !== undefined;
  const invalid = lines.some((l) => !byId.has(l.itemId) || l.qty > (byId.get(l.itemId)?.available ?? 0));

  return (
    <Modal open={open} onClose={onClose} title={mode === 'issue' ? 'صرف عهدة لفني' : 'مرتجع عهدة للمخزن'}>
      <div className="space-y-4">
        {!technicianId && (
          <Field label="الفني">
            <select className="input" value={techId ?? ''} onChange={(e) => { setTechId(e.target.value ? Number(e.target.value) : undefined); if (mode === 'return') setLines([]); }}>
              <option value="">اختار الفني...</option>
              {techs?.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        )}

        {loaded && options.length === 0 && (mode === 'issue' || techId) ? (
          <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
            {mode === 'issue' ? (
              <>مفيش أصناف ليها رصيد في المخزن. ضيف الأصناف (قطع الغيار والحبر) ورصيدها الأول من صفحة <Link className="font-semibold underline" to="/items" onClick={onClose}>المخزن</Link>.</>
            ) : 'عهدة الفني ده فاضية.'}
          </div>
        ) : (
          <Field label="الأصناف">
            <select className="input" value="" disabled={mode === 'return' && !techId} onChange={(e) => {
              const id = Number(e.target.value);
              if (id && !lines.some((l) => l.itemId === id)) setLines([...lines, { itemId: id, qty: 1 }]);
            }}>
              <option value="">+ ضيف صنف</option>
              {options.filter((o) => !lines.some((l) => l.itemId === o.id)).map((o) => (
                <option key={o.id} value={o.id}>{o.name} — متاح {num(o.available)} {o.unit}</option>
              ))}
            </select>
          </Field>
        )}

        {lines.length > 0 && (
          <div className="divide-y divide-hairline rounded-lg border border-hairline">
            {lines.map((l, i) => {
              const o = byId.get(l.itemId);
              const over = l.qty > (o?.available ?? 0);
              return (
                <div key={l.itemId} className="flex items-center gap-2 px-3 py-2">
                  <span className="flex-1 text-sm">{o?.name ?? 'صنف غير متاح'}</span>
                  <input type="number" className={`input w-24 ${over ? 'border-danger' : ''}`} min={1} max={o?.available} value={l.qty}
                    onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)))} />
                  <span className="num w-20 text-xs text-ink-mute">من {num(o?.available ?? 0)} {o?.unit}</span>
                  <button className="rounded-full px-2 text-danger hover:bg-danger/10" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="إزالة">✕</button>
                </div>
              );
            })}
          </div>
        )}

        <Field label="ملاحظة (اختياري)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <ErrorBox error={act.error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button disabled={!techId || !lines.length || invalid} loading={act.isPending} onClick={() => act.mutate({ technicianId: techId, lines, note: note || undefined }, { onSuccess: onClose })}>
            {mode === 'issue' ? 'صرف للفني' : 'تسجيل المرتجع'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
