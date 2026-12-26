import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Button, DateInput, ErrorBox, Field, Loading, Modal, PageHeader, ReasonModal, ModalActions } from '../components/ui';
import { api } from '../lib/api';
import { PurgeModal } from '../components/PurgeModal';
import { contactName, customerName, date, dateTime, isoDate, money, num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { invoiceStatusLabel, invoiceStatusTone, invoiceTypeLabel, ownershipLabel, paymentMethodLabel } from '../lib/labels';
import type { CustodyBalance, Invoice, User } from '../lib/types';

export default function InvoiceDetail() {
  const { id } = useParams();
  const { data: inv, isLoading } = useApi<Invoice & { cashMovements: any[] }>(`/invoices/${id}`);
  const [modal, setModal] = useState<'pay' | 'cancel' | 'purge' | 'edit' | null>(null);
  if (isLoading || !inv) return <Loading />;
  const paid = Number(inv.paidAmount);
  const remaining = Math.max(0, Number(inv.total) - paid);
  const partial = inv.status === 'UNPAID' && paid > 0;
  // التعديل متاح للفاتورة الخدمة غير المدفوعة بس (مفيش دفعات) — المدير فقط
  const editable = inv.type === 'SERVICE' && inv.status === 'UNPAID' && paid === 0 && !inv.workshopOrder && !inv.payments?.length;

  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-2">فاتورة #{inv.number} <Badge tone={partial ? 'blue' : invoiceStatusTone[inv.status]}>{partial ? 'مدفوعة جزئياً' : invoiceStatusLabel[inv.status]}</Badge></span>}
        subtitle={invoiceTypeLabel[inv.type]}
        actions={
          <div className="no-print flex gap-2">
            <Button variant="secondary" onClick={() => window.print()}>طباعة</Button>
            {editable && <Button variant="secondary" onClick={() => setModal('edit')}>تعديل الفاتورة</Button>}
            {inv.status === 'UNPAID' && <Button variant="success" onClick={() => setModal('pay')}>{partial ? 'تسجيل دفعة' : 'تسجيل الدفع'}</Button>}
            {inv.status !== 'CANCELLED' && <Button variant="ghost" className="text-danger hover:bg-[#fcecee]" onClick={() => setModal('cancel')}>إلغاء الفاتورة</Button>}
            <Button variant="ghost" className="text-danger hover:bg-[#fcecee]" onClick={() => setModal('purge')}>حذف نهائي</Button>
          </div>
        }
      />

      <div className="card print-area mx-auto max-w-3xl p-6">
        <div className="mb-6 flex flex-wrap justify-between gap-4 border-b border-hairline pb-4">
          <div>
            <div className="text-2xl font-bold">فاتورة {invoiceTypeLabel[inv.type]}</div>
            <div className="text-sm text-ink-mute">رقم #{inv.number} · {dateTime(inv.createdAt)}</div>
            {inv.offlineCreatedAt && <div className="mt-1 text-xs text-warning" title="الفني عملها والموبايل من غير نت، واتبعتت أول ما النت رجع">اتعملت من غير نت على موبايل الفني · {dateTime(inv.offlineCreatedAt)}</div>}
          </div>
          <div className="text-sm">
            <div className="font-semibold">{customerName(inv.customer)}</div>
            {contactName(inv.customer) && <div className="text-ink-mute">{contactName(inv.customer)}</div>}
            <div dir="ltr" className="text-right">{inv.customer.phone}</div>
            {inv.customer.address && <div className="text-ink-mute">{inv.customer.address}</div>}
          </div>
        </div>

        <div className="mb-4 grid gap-2 text-sm sm:grid-cols-2">
          {inv.machine && <div><span className="text-ink-mute">الماكينة: </span>{inv.machine.brand} {inv.machine.model}{inv.machine.serialNumber && <> — <span dir="ltr">{inv.machine.serialNumber}</span></>} ({ownershipLabel[inv.machine.ownership]})</div>}
          {inv.ticket && <div><span className="text-ink-mute">البلاغ: </span><Link className="text-primary" to={`/tickets/${inv.ticket.id}`}>#{inv.ticket.id}</Link></div>}
          {inv.workshopOrder && <div><span className="text-ink-mute">صيانة داخلية: </span><Link className="text-primary" to={`/workshop/${inv.workshopOrder.id}`}>طلب #{inv.workshopOrder.id}</Link> · {inv.workshopOrder.location.name}</div>}
          {inv.technician && <div><span className="text-ink-mute">الفني: </span>{inv.technician.name}</div>}
        </div>

        <table className="table-base">
          <thead><tr><th>البند</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
          <tbody>
            {inv.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.description} {l.covered && <Badge tone="blue">مشمول</Badge>}</td>
                <td>{num(l.qty)}</td>
                <td>{money(l.unitPrice)}</td>
                <td>{money(l.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mr-auto mt-4 max-w-xs space-y-1 text-sm">
          <div className="flex justify-between"><span>الإجمالي قبل الخصم</span><span>{money(inv.subtotal)}</span></div>
          {Number(inv.discount) > 0 && <div className="flex justify-between"><span>الخصم</span><span>− {money(inv.discount)}</span></div>}
          <div className="flex justify-between border-t border-hairline pt-2 text-lg font-bold"><span>الإجمالي</span><span>{money(inv.total)}</span></div>
          {inv.type === 'SERVICE' && inv.status !== 'CANCELLED' && (
            <div className={`text-xs ${inv.customerApprovedAt ? 'text-emerald-600' : 'text-warning'}`}>
              {inv.customerApprovedAt ? `وافق العميل ${dateTime(inv.customerApprovedAt)}` : 'في انتظار موافقة العميل'}
            </div>
          )}
          {paid > 0 && inv.status !== 'CANCELLED' && <div className="flex justify-between text-success"><span>المدفوع</span><span>{money(paid)}</span></div>}
          {partial && <div className="flex justify-between font-semibold text-warning"><span>الباقي</span><span>{money(remaining)}</span></div>}
          {inv.paidAt && <div className="text-xs text-success">تم الدفع بالكامل {dateTime(inv.paidAt)}</div>}
        </div>
        {!!inv.payments?.length && (
          <div className="mt-5">
            <div className="mb-2 text-sm font-semibold text-ink">الدفعات</div>
            <table className="table-base">
              <thead><tr><th>التاريخ</th><th>المبلغ</th><th>الطريقة</th><th>استلمها</th><th>ملاحظة</th></tr></thead>
              <tbody>
                {inv.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap">{date(p.paidAt)}</td>
                    <td className="whitespace-nowrap font-medium">{money(p.amount)}</td>
                    <td>{paymentMethodLabel[p.method]}</td>
                    <td>{p.collectedBy ? `الفني: ${p.collectedBy.name}` : 'الإدارة'}</td>
                    <td className="text-xs text-ink-mute">{p.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {inv.notes && <div className="mt-4 whitespace-pre-wrap rounded bg-canvas-soft p-3 text-sm">{inv.notes}</div>}
      </div>

      <EditInvoiceModal open={modal === 'edit'} onClose={() => setModal(null)} invoice={inv} />
      <PayModal open={modal === 'pay'} onClose={() => setModal(null)} invoice={inv} />
      <ReasonModal open={modal === 'cancel'} onClose={() => setModal(null)} title="إلغاء الفاتورة" danger confirmText="إلغاء الفاتورة"
        label="سبب الإلغاء"
        intro={
          <div className="space-y-1 rounded-lg bg-canvas-soft p-3 text-sm text-ink-secondary">
            {inv.lines.some((l) => l.itemId) && inv.technician && <div>• الأصناف هترجع لعهدة الفني {inv.technician.name}.</div>}
            {paid > 0 ? (
              <>
                <div>• الفاتورة اتدفع منها <b>{money(paid)}</b>، والمبلغ ده هيرجع للعميل:</div>
                <div className="pr-3">– اللي لسه مع الفني (موجود في رصيده) يرجّعه هو للعميل.</div>
                <div className="pr-3">– اللي الفني ورّده أو اتدفع للإدارة يتسجل مرتجع من خزنة الإدارة.</div>
                <div className="text-xs text-ink-mute">رصيد الفني مش هيبقى بالسالب.</div>
              </>
            ) : <div>• مفيش فلوس اتدفعت من الفاتورة دي.</div>}
          </div>
        }
        onConfirm={(reason) => api(`/invoices/${id}/cancel`, { body: { reason } })} />
      <PurgeModal kind="invoices" id={inv.id} open={modal === 'purge'} onClose={() => setModal(null)} />
    </>
  );
}

interface EditLine { itemId?: number; description: string; qty: number; unitPrice: number; covered: boolean }

/** تعديل فاتورة خدمة غير مدفوعة: البنود والكميات والأسعار. الأصناف بتترجّع لعهدة الفني وتتخصم من جديد. */
function EditInvoiceModal({ open, onClose, invoice }: { open: boolean; onClose: () => void; invoice: Invoice }) {
  const techId = invoice.technician?.id;
  const { data: custody } = useApi<CustodyBalance[]>(open && techId ? `/custody/technicians/${techId}` : null);
  const [lines, setLines] = useState<EditLine[]>([]);
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState('');
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (open) {
      setLines(invoice.lines.map((l) => ({ itemId: l.itemId ?? undefined, description: l.description, qty: Number(l.qty), unitPrice: Number(l.unitPrice), covered: !!l.covered })));
      setDiscount(Number(invoice.discount) || 0);
      setNotes(invoice.notes ?? '');
      setTried(false);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useAction((body: object) => api(`/invoices/${invoice.id}`, { method: 'PATCH', body }), 'تم تعديل الفاتورة');
  const total = useMemo(() => lines.reduce((s, l) => s + (l.covered ? 0 : l.qty * l.unitPrice), 0) - discount, [lines, discount]);
  const update = (i: number, patch: Partial<EditLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <Modal open={open} onClose={onClose} title={`تعديل فاتورة #${invoice.number}`} wide>
      <div className="space-y-3">
        <div className="rounded-lg bg-canvas-soft px-3 py-2 text-sm text-ink-secondary">الفاتورة لسه متدفعتش. التعديل هيرجّع الأصناف القديمة لعهدة الفني ويخصم الجديدة، ولو العميل كان موافق هيتطلب منه موافقة من تاني.</div>
        <div className="flex flex-wrap gap-2">
          <select
            className="input max-w-xs"
            value=""
            disabled={!techId}
            onChange={(e) => {
              const b = custody?.find((c) => c.itemId === Number(e.target.value));
              if (b) setLines((ls) => [...ls, { itemId: b.itemId, description: b.item.name, qty: 1, unitPrice: Number(b.item.price), covered: false }]);
            }}
          >
            <option value="">{techId ? '+ صنف من عهدة الفني' : 'لا يوجد فني متعيّن'}</option>
            {custody?.map((c) => <option key={c.itemId} value={c.itemId}>{c.item.name} (متاح {c.qty})</option>)}
          </select>
          <Button variant="secondary" onClick={() => setLines((ls) => [...ls, { description: 'مصنعية', qty: 1, unitPrice: 0, covered: false }])}>+ بند خدمة</Button>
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
        <div className="flex items-center justify-between rounded-lg bg-canvas-soft px-3 py-2">
          <span className="text-sm text-ink-mute">الإجمالي</span>
          <span className="text-lg font-bold">{money(Math.max(0, total))}</span>
        </div>
        {tried && lines.length === 0 && <div className="text-sm font-medium text-danger">ضيف بند واحد على الأقل</div>}
        {lines.some((l) => !l.description.trim()) && tried && <div className="text-sm font-medium text-danger">كل بند لازم يكون له وصف</div>}
        {total < 0 && <div className="text-sm font-medium text-danger">الخصم أكبر من قيمة البنود</div>}
        <ErrorBox error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button
            loading={save.isPending}
            onClick={() => {
              setTried(true);
              if (!lines.length || lines.some((l) => !l.description.trim()) || total < 0) return;
              save.mutate(
                {
                  lines: lines.map((l) => ({ itemId: l.itemId, description: l.description, qty: l.qty, unitPrice: l.unitPrice, covered: l.covered })),
                  discount,
                  notes: notes || undefined,
                },
                { onSuccess: onClose },
              );
            }}
          >
            حفظ التعديل
          </Button>
        </ModalActions>
      </div>
    </Modal>
  );
}

function PayModal({ open, onClose, invoice }: { open: boolean; onClose: () => void; invoice: Invoice }) {
  const { data: techs } = useApi<User[]>(open ? '/technicians' : null);
  const remaining = Math.max(0, Number(invoice.total) - Number(invoice.paidAmount));
  const needsConfirm = invoice.type === 'SERVICE' && !invoice.customerApprovedAt;
  const init = () => ({
    amount: String(remaining), method: 'CASH', paidAt: isoDate(new Date().toISOString()),
    by: invoice.technician ? String(invoice.technician.id) : '', note: '', confirmed: false,
  });
  const [f, setF] = useState(init);
  useEffect(() => { if (open) setF(init()); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const pay = useAction((body: object) => api(`/invoices/${invoice.id}/pay`, { body }), 'تم تسجيل الدفع');
  const amount = Number(f.amount);
  const today = isoDate(new Date().toISOString());
  return (
    <Modal open={open} onClose={onClose} title={`تسجيل دفع — الباقي ${money(remaining)}`}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        pay.mutate({
          amount, method: f.method, paidAt: f.paidAt, note: f.note || undefined,
          collectedByTechnicianId: f.by ? Number(f.by) : undefined, confirmUnapproved: needsConfirm ? f.confirmed : undefined,
        }, { onSuccess: onClose });
      }}>
        {needsConfirm && (
          <div className="rounded-lg border border-warning/30 bg-[#fdf4e3] p-3 text-sm text-warning">
            <div className="font-semibold">العميل لسه موافقش على الفاتورة من التطبيق</div>
            <div className="mt-1 text-[13px]">الترتيب الطبيعي: الفني يخلّص ← العميل يوافق ← الدفع. سجّل الدفع دلوقتي بس لو استلمت الفلوس فعلاً.</div>
            <label className="mt-2 flex items-center gap-2 font-medium">
              <input type="checkbox" required checked={f.confirmed} onChange={(e) => setF({ ...f, confirmed: e.target.checked })} />
              أيوه، الفلوس اتدفعت فعلاً قبل موافقته
            </label>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="المبلغ *" hint={amount > 0 && amount < remaining ? `دفعة جزئية، هيفضل ${money(remaining - amount)}` : 'الباقي كله'}>
            <input className="input num" type="number" required min={0.01} max={remaining} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </Field>
          <Field label="تاريخ الدفع *">
            <DateInput required value={f.paidAt} max={today} onChange={(v) => setF({ ...f, paidAt: v })} />
          </Field>
          <Field label="طريقة الدفع">
            <select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
              {Object.entries(paymentMethodLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="مين استلم الفلوس؟" hint={f.by ? 'هتتسجل في عهدة الفني النقدية لحد ما يسلّمها' : 'وصلت الإدارة على طول'}>
            <select className="input" value={f.by} onChange={(e) => setF({ ...f, by: e.target.value })}>
              <option value="">الإدارة مباشرة</option>
              {techs?.map((t) => <option key={t.id} value={t.id}>الفني: {t.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="ملاحظة"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="مثلاً: رقم التحويل" /></Field>
        <ErrorBox error={pay.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" variant="success" loading={pay.isPending}>تأكيد الدفع</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
