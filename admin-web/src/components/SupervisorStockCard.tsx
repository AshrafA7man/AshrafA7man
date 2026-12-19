import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { dateTime, money, num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import type { Item, Paged } from '../lib/types';
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, ModalActions, Pagination } from './ui';
import type { Tone } from '../lib/labels';

interface StockRow { itemId: number; qty: number; item: Item }

export const stockMoveLabel: Record<string, string> = {
  ADD: 'إضافة من المدير', FROM_MAIN: 'تحويل من الرئيسي', TO_MAIN: 'إرجاع للرئيسي', ISSUE: 'صرف لعهدة', ADJUST: 'تسوية',
};
const stockMoveTone: Record<string, Tone> = { ADD: 'green', FROM_MAIN: 'green', TO_MAIN: 'gray', ISSUE: 'blue', ADJUST: 'amber' };

/** مخزن مدير الفنيين (مستقل عن المخزن الرئيسي وعن عهدته) */
export default function SupervisorStockCard({ supervisorId, name }: { supervisorId: number; name: string }) {
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<'from' | 'to' | 'adjust' | null>(null);
  const { data: rows } = useApi<StockRow[]>(`/supervisor-stock/${supervisorId}`);
  const { data: moves } = useApi<Paged<any>>(`/supervisor-stock/${supervisorId}/movements`, { page, pageSize: 10 });
  const value = (rows ?? []).reduce((s, r) => s + r.qty * Number(r.item.price), 0);

  return (
    <>
      <Card
        title={<span>مخزن المدير {!!rows?.length && <span className="text-xs font-normal text-ink-mute">· القيمة {money(value)}</span>}</span>}
        className="lg:col-span-3"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setModal('from')}>تحويل من المخزن الرئيسي</Button>
            <Button variant="secondary" disabled={!rows?.length} onClick={() => setModal('to')}>إرجاع للرئيسي</Button>
            <Button variant="ghost" onClick={() => setModal('adjust')}>تسوية</Button>
          </div>
        }
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            {!rows?.length ? <Empty>مخزن المدير فاضي</Empty> : (
              <table className="table-base">
                <thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>القيمة</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.itemId}><td>{r.item.name}</td><td>{num(r.qty)} {r.item.unit}</td><td>{money(r.item.price)}</td><td>{money(r.qty * Number(r.item.price))}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div>
            {!moves?.items.length ? <Empty>مفيش حركات</Empty> : (
              <>
                <table className="table-base">
                  <thead><tr><th>الحركة</th><th>الصنف</th><th>الكمية</th><th>بواسطة</th><th>التاريخ</th></tr></thead>
                  <tbody>
                    {moves.items.map((m) => (
                      <tr key={m.id}>
                        <td>
                          <Badge tone={stockMoveTone[m.type]}>{stockMoveLabel[m.type]}</Badge>
                          {m.technician && <span className="block text-xs text-ink-mute">لـ {m.technician.name}</span>}
                          {m.note && <span className="block text-xs text-ink-mute">{m.note}</span>}
                        </td>
                        <td>{m.item.name}</td>
                        <td className="num" dir="ltr">{m.qty > 0 ? `+${m.qty}` : m.qty}</td>
                        <td>{m.createdBy.name}</td>
                        <td className="text-xs text-ink-mute">{dateTime(m.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination page={moves.page} pages={moves.pages} onChange={setPage} />
              </>
            )}
          </div>
        </div>
      </Card>
      {(modal === 'from' || modal === 'to') && (
        <StockTransferModal supervisorId={supervisorId} name={name} mode={modal} balances={rows ?? []} onClose={() => setModal(null)} />
      )}
      {modal === 'adjust' && <StockAdjustModal supervisorId={supervisorId} balances={rows ?? []} onClose={() => setModal(null)} />}
    </>
  );
}

function StockTransferModal({ supervisorId, name, mode, balances, onClose }: { supervisorId: number; name: string; mode: 'from' | 'to'; balances: StockRow[]; onClose: () => void }) {
  const { data: items } = useApi<Item[]>(mode === 'from' ? '/items' : null);
  const [lines, setLines] = useState<{ itemId: number; qty: number }[]>([]);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const act = useAction((body: object) => api(`/supervisor-stock/${supervisorId}/${mode === 'from' ? 'from-main' : 'to-main'}`, { body }),
    mode === 'from' ? 'تم التحويل لمخزن المدير وإبلاغه' : 'تم الإرجاع للمخزن الرئيسي');
  const options = mode === 'from'
    ? (items ?? []).filter((i) => i.active && i.warehouseQty > 0).map((i) => ({ id: i.id, name: i.name, available: i.warehouseQty, unit: i.unit }))
    : balances.map((b) => ({ id: b.itemId, name: b.item.name, available: b.qty, unit: b.item.unit }));
  const byId = new Map(options.map((o) => [o.id, o]));
  const invalid = lines.some((l) => l.qty > (byId.get(l.itemId)?.available ?? 0));

  return (
    <Modal open onClose={onClose} title={mode === 'from' ? `تحويل من المخزن الرئيسي لمخزن ${name}` : `إرجاع من مخزن ${name} للرئيسي`}>
      <div className="space-y-4">
        <Field label="الأصناف *" error={tried && !lines.length ? 'ضيف صنف واحد على الأقل' : null}>
          <select className="input" value="" onChange={(e) => {
            const id = Number(e.target.value);
            if (id && !lines.some((l) => l.itemId === id)) setLines([...lines, { itemId: id, qty: 1 }]);
          }}>
            <option value="">{options.length ? '+ ضيف صنف' : mode === 'from' ? 'مفيش أصناف ليها رصيد في المخزن الرئيسي' : 'مخزن المدير فاضي'}</option>
            {options.filter((o) => !lines.some((l) => l.itemId === o.id)).map((o) => (
              <option key={o.id} value={o.id}>{o.name} — متاح {num(o.available)} {o.unit}</option>
            ))}
          </select>
        </Field>
        {lines.length > 0 && (
          <div className="divide-y divide-hairline rounded-lg border border-hairline">
            {lines.map((l, i) => {
              const o = byId.get(l.itemId);
              const over = l.qty > (o?.available ?? 0);
              return (
                <div key={l.itemId} className="flex items-center gap-2 px-3 py-2">
                  <span className="flex-1 text-sm">{o?.name}</span>
                  <input type="number" className={`input w-24 ${over ? 'border-danger' : ''}`} min={1} max={o?.available} value={l.qty}
                    onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)))} />
                  <span className={`num w-24 text-xs ${over ? 'font-medium text-danger' : 'text-ink-mute'}`}>{over ? `المتاح ${num(o?.available ?? 0)} بس` : `من ${num(o?.available ?? 0)} ${o?.unit}`}</span>
                  <button className="rounded-full px-2 text-danger hover:bg-danger/10" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="إزالة">✕</button>
                </div>
              );
            })}
          </div>
        )}
        <Field label="ملاحظة (اختياري)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <ErrorBox error={act.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button loading={act.isPending} onClick={() => {
            setTried(true);
            if (!lines.length || invalid) return;
            act.mutate({ lines, note: note || undefined }, { onSuccess: onClose });
          }}>{mode === 'from' ? 'تحويل' : 'إرجاع'}</Button>
        </ModalActions>
      </div>
    </Modal>
  );
}

function StockAdjustModal({ supervisorId, balances, onClose }: { supervisorId: number; balances: StockRow[]; onClose: () => void }) {
  const { data: items } = useApi<Item[]>('/items');
  const [itemId, setItemId] = useState<number>();
  const [delta, setDelta] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  useEffect(() => setTried(false), [itemId]);
  const act = useAction((body: object) => api(`/supervisor-stock/${supervisorId}/adjust`, { body }), 'تم تسجيل التسوية');
  const current = balances.find((b) => b.itemId === itemId)?.qty ?? 0;
  const d = Number(delta);
  const badDelta = !Number.isInteger(d) || d === 0 || current + d < 0;

  return (
    <Modal open onClose={onClose} title="تسوية مخزن المدير">
      <div className="space-y-4">
        <Field label="الصنف *" error={tried && !itemId ? 'اختار الصنف' : null}>
          <select className="input" value={itemId ?? ''} onChange={(e) => setItemId(e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">اختار الصنف...</option>
            {(items ?? []).filter((i) => i.active).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </Field>
        <Field label="الكمية *" hint={itemId ? `الرصيد الحالي عند المدير: ${num(current)}. موجب = زيادة، سالب = خصم (تالف أو فرق جرد)` : 'موجب = زيادة، سالب = خصم'}
          error={tried && badDelta ? (current + d < 0 ? 'الخصم أكبر من الرصيد' : 'اكتب رقم صحيح غير الصفر') : null}>
          <input type="number" className="input" dir="ltr" value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="-1" />
        </Field>
        <Field label="السبب *" error={tried && note.trim().length < 2 ? 'اكتب سبب التسوية' : null}>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: قطعة تالفة" />
        </Field>
        <ErrorBox error={act.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button loading={act.isPending} onClick={() => {
            setTried(true);
            if (!itemId || badDelta || note.trim().length < 2) return;
            act.mutate({ itemId, delta: d, note: note.trim() }, { onSuccess: onClose });
          }}>تسجيل</Button>
        </ModalActions>
      </div>
    </Modal>
  );
}
