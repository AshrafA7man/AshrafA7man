import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import type { CustodyBalance, Ticket } from '../lib/types';
import { Button, ErrorBox, Field, ImageUpload, Modal, ModalActions } from './ui';

interface Line { itemId?: number; description: string; qty: number; unitPrice: number; covered: boolean }

/** فاتورة صيانة من الإدارة: الأصناف بتتخصم من عهدة الفني المتعيّن على البلاغ */
export default function ServiceInvoiceModal({ open, onClose, ticket }: { open: boolean; onClose: () => void; ticket: Ticket }) {
  const techId = ticket.technician?.id;
  const { data: custody } = useApi<CustodyBalance[]>(open && techId ? `/custody/technicians/${techId}` : null);
  const covered = !!ticket.underWarranty;
  // لازم يكون في رقم عداد وصورة تست قبل الفاتورة؛ موجودين على البلاغ أو بيتحطوا دلوقتي
  const hasMeter = (ticket.meterReadings?.length ?? 0) > 0;
  const hasTest = !!ticket.testSheetUrl;
  const [lines, setLines] = useState<Line[]>([]);
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState('');
  const [collected, setCollected] = useState<'' | 'tech' | 'office'>('');
  const [counter, setCounter] = useState('');
  const [testSheet, setTestSheet] = useState('');
  const [tried, setTried] = useState(false);
  useEffect(() => { if (open) { setLines([]); setDiscount(0); setNotes(''); setCollected(''); setCounter(''); setTestSheet(''); setTried(false); } }, [open]);
  const needCounter = !hasMeter && !counter.trim();
  const needTest = !hasTest && !testSheet;
  const create = useAction((body: object) => api('/invoices/service', { body }), 'تم إنشاء الفاتورة');

  const total = useMemo(() => lines.reduce((s, l) => s + (l.covered ? 0 : l.qty * l.unitPrice), 0) - discount, [lines, discount]);
  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <Modal open={open} onClose={onClose} title={`فاتورة على البلاغ #${ticket.id}`} wide>
      <div className="space-y-3">
        {covered && <div className="rounded-lg bg-brand-ice px-3 py-2 text-sm text-primary">الماكينة مشمولة (ضمان ساري): البنود مجانية افتراضياً.</div>}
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
                    <td><button className="text-danger" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>✕</button></td>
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
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={hasMeter ? 'رقم العداد (اتسجّل قبل كده)' : 'رقم العداد *'} hint={hasMeter ? 'موجود على البلاغ. تقدر تسجّل قراءة جديدة لو حابب' : 'إجباري لعمل الفاتورة'}>
            <input className="input" type="number" min={0} placeholder={hasMeter ? 'قراءة جديدة (اختياري)' : 'قراءة العداد'} value={counter} onChange={(e) => setCounter(e.target.value)} />
            {tried && needCounter && <div className="mt-1 text-sm font-medium text-danger">رقم العداد مطلوب</div>}
          </Field>
          <Field label={hasTest ? 'صورة التست (موجودة)' : 'صورة التست *'} hint={hasTest ? 'موجودة على البلاغ' : 'إجبارية لعمل الفاتورة'}>
            <ImageUpload value={testSheet || ticket.testSheetUrl || undefined} onChange={setTestSheet} label="رفع صورة التست" />
            {tried && needTest && <div className="mt-1 text-sm font-medium text-danger">صورة التست مطلوبة</div>}
          </Field>
        </div>
        <Field label="الدفع" hint={collected ? 'العميل لسه موافقش على الفاتورة من التطبيق: اختار ده بس لو الفلوس اتدفعت فعلاً' : 'الطبيعي: العميل يوافق على الفاتورة من التطبيق وبعدين يدفع'}>
          <select className="input" value={collected} onChange={(e) => setCollected(e.target.value as '' | 'tech' | 'office')}>
            <option value="">لسه متدفعتش</option>
            {techId && <option value="tech">اتدفعت كاش للفني (تدخل عهدته النقدية)</option>}
            <option value="office">اتدفعت للإدارة مباشرة</option>
          </select>
        </Field>
        <div className="flex items-center justify-between rounded-lg bg-canvas-soft px-3 py-2">
          <span className="text-sm text-ink-mute">الإجمالي</span>
          <span className="text-lg font-bold">{money(Math.max(0, total))}</span>
        </div>
        {tried && lines.length === 0 && <div className="text-sm font-medium text-danger">ضيف بند واحد على الأقل (صنف من العهدة أو بند خدمة)</div>}
        {lines.some((l) => !l.description.trim()) && tried && <div className="text-sm font-medium text-danger">كل بند لازم يكون له وصف</div>}
        {total < 0 && <div className="text-sm font-medium text-danger">الخصم أكبر من قيمة البنود</div>}
        <ErrorBox error={create.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button
            loading={create.isPending}
            onClick={() => {
              setTried(true);
              if (!lines.length || lines.some((l) => !l.description.trim()) || total < 0 || needCounter || needTest) return;
              create.mutate(
              {
                ticketId: ticket.id,
                lines: lines.map((l) => ({ itemId: l.itemId, description: l.description, qty: l.qty, unitPrice: l.unitPrice, covered: l.covered })),
                discount,
                notes: notes || undefined,
                collectNow: !!collected,
                confirmUnapproved: !!collected,
                paidToOffice: collected === 'office',
                counter: counter.trim() ? Number(counter) : undefined,
                testSheetUrl: testSheet || undefined,
              },
              { onSuccess: onClose },
            );
            }}
          >
            حفظ الفاتورة
          </Button>
        </ModalActions>
      </div>
    </Modal>
  );
}
