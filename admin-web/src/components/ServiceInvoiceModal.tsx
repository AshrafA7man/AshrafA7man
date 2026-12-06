import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import type { CustodyBalance, Ticket } from '../lib/types';
import { Button, ErrorBox, Field, Modal } from './ui';

interface Line { itemId?: number; description: string; qty: number; unitPrice: number; covered: boolean }

/** فاتورة صيانة من الإدارة: الأصناف بتتخصم من عهدة الفني المتعيّن على البلاغ */
export default function ServiceInvoiceModal({ open, onClose, ticket }: { open: boolean; onClose: () => void; ticket: Ticket }) {
  const techId = ticket.technician?.id;
  const { data: custody } = useApi<CustodyBalance[]>(open && techId ? `/custody/technicians/${techId}` : null);
  const covered = !!ticket.underWarranty || ticket.machine.ownership === 'RENTAL';
  const [lines, setLines] = useState<Line[]>([]);
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState('');
  const [collected, setCollected] = useState(false);
  useEffect(() => { if (open) { setLines([]); setDiscount(0); setNotes(''); setCollected(false); } }, [open]);
  const create = useAction((body: object) => api('/invoices/service', { body }), 'تم إنشاء الفاتورة');

  const total = useMemo(() => lines.reduce((s, l) => s + (l.covered ? 0 : l.qty * l.unitPrice), 0) - discount, [lines, discount]);
  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <Modal open={open} onClose={onClose} title={`فاتورة على البلاغ #${ticket.id}`} wide>
      <div className="space-y-3">
        {covered && <div className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-700">الماكينة مشمولة ({ticket.machine.ownership === 'RENTAL' ? 'عقد إيجار' : 'ضمان ساري'}): البنود مجانية افتراضياً.</div>}
        <div className="flex flex-wrap gap-2">
          <select
            className="input max-w-xs"
            value=""
            disabled={!techId}
            onChange={(e) => {
              const b = custody?.find((c) => c.itemId === Number(e.target.value));
              if (b) setLines((ls) => [...ls, { itemId: b.itemId, description: b.item.name, qty: 1, unitPrice: Number(b.item.price), covered }]);
            }}
          >
            <option value="">{techId ? '+ صنف من عهدة الفني' : 'لا يوجد فني متعيّن'}</option>
            {custody?.map((c) => <option key={c.itemId} value={c.itemId}>{c.item.name} (متاح {c.qty})</option>)}
          </select>
          <Button variant="secondary" onClick={() => setLines((ls) => [...ls, { description: 'مصنعية', qty: 1, unitPrice: 0, covered }])}>+ بند خدمة</Button>
        </div>
        {lines.length > 0 && (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>البند</th><th>الكمية</th><th>السعر</th><th>مشمول</th><th>الإجمالي</th><th /></tr></thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i}>
                    <td><input className="input min-w-40" value={l.description} onChange={(e) => update(i, { description: e.target.value })} /></td>
                    <td><input className="input w-20" type="number" min={1} value={l.qty} onChange={(e) => update(i, { qty: Math.max(1, Number(e.target.value)) })} /></td>
                    <td><input className="input w-28" type="number" min={0} step="0.01" value={l.unitPrice} onChange={(e) => update(i, { unitPrice: Number(e.target.value) })} /></td>
                    <td><input type="checkbox" checked={l.covered} onChange={(e) => update(i, { covered: e.target.checked })} /></td>
                    <td className="whitespace-nowrap">{money(l.covered ? 0 : l.qty * l.unitPrice)}</td>
                    <td><button className="text-red-500" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="خصم"><input className="input" type="number" min={0} value={discount} onChange={(e) => setDiscount(Number(e.target.value))} /></Field>
          <Field label="ملاحظات"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </div>
        {techId && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={collected} onChange={(e) => setCollected(e.target.checked)} />
            الفني حصّل المبلغ كاش (يتسجل في عهدته النقدية)
          </label>
        )}
        <div className="flex items-center justify-between rounded-lg bg-canvas-soft px-3 py-2">
          <span className="text-sm text-ink-mute">الإجمالي</span>
          <span className="text-lg font-bold">{money(Math.max(0, total))}</span>
        </div>
        <ErrorBox error={create.error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button
            disabled={lines.length === 0}
            loading={create.isPending}
            onClick={() => create.mutate(
              {
                ticketId: ticket.id,
                lines: lines.map((l) => ({ itemId: l.itemId, description: l.description, qty: l.qty, unitPrice: l.unitPrice, covered: l.covered })),
                discount,
                notes: notes || undefined,
                collectNow: collected,
              },
              { onSuccess: onClose },
            )}
          >
            حفظ الفاتورة
          </Button>
        </div>
      </div>
    </Modal>
  );
}
