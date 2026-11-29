import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAction, useApi } from '../lib/hooks';
import type { CustodyBalance, Item } from '../lib/types';
import { Button, ErrorBox, Field, Modal } from './ui';

/** صرف أصناف لعهدة فني أو مرتجع منها للمخزن */
export default function CustodyModal({ open, onClose, technicianId, mode }: { open: boolean; onClose: () => void; technicianId: number; mode: 'issue' | 'return' }) {
  const { data: items } = useApi<Item[]>(open && mode === 'issue' ? '/items' : null);
  const { data: balances } = useApi<CustodyBalance[]>(open && mode === 'return' ? `/custody/technicians/${technicianId}` : null);
  const [lines, setLines] = useState<{ itemId: number; qty: number }[]>([]);
  const [note, setNote] = useState('');
  useEffect(() => { if (open) { setLines([]); setNote(''); } }, [open]);
  const act = useAction((body: object) => api(`/custody/${mode}`, { body }), mode === 'issue' ? 'تم الصرف وإرسال إشعار للفني' : 'تم تسجيل المرتجع');

  const options = mode === 'issue'
    ? (items ?? []).filter((i) => i.warehouseQty > 0).map((i) => ({ id: i.id, name: i.name, available: i.warehouseQty, unit: i.unit }))
    : (balances ?? []).map((b) => ({ id: b.itemId, name: b.item.name, available: b.qty, unit: b.item.unit }));
  const byId = new Map(options.map((o) => [o.id, o]));

  return (
    <Modal open={open} onClose={onClose} title={mode === 'issue' ? 'صرف عهدة من المخزن' : 'مرتجع عهدة للمخزن'}>
      <div className="space-y-3">
        <select className="input" value="" onChange={(e) => {
          const id = Number(e.target.value);
          if (id && !lines.some((l) => l.itemId === id)) setLines([...lines, { itemId: id, qty: 1 }]);
        }}>
          <option value="">+ اختر صنف</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.name} (متاح {o.available} {o.unit})</option>)}
        </select>
        {lines.map((l, i) => {
          const o = byId.get(l.itemId);
          return (
            <div key={l.itemId} className="flex items-center gap-2">
              <span className="flex-1 text-sm">{o?.name}</span>
              <input type="number" className="input w-24" min={1} max={o?.available} value={l.qty}
                onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)))} />
              <span className="w-16 text-xs text-slate-400">من {o?.available}</span>
              <button className="text-red-500" onClick={() => setLines(lines.filter((_, j) => j !== i))}>✕</button>
            </div>
          );
        })}
        <Field label="ملاحظة"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <ErrorBox error={act.error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button disabled={!lines.length} loading={act.isPending} onClick={() => act.mutate({ technicianId, lines, note: note || undefined }, { onSuccess: onClose })}>
            {mode === 'issue' ? 'صرف' : 'تسجيل المرتجع'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
