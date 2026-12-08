import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Button, DateInput, ErrorBox, Field, Loading, Modal, PageHeader, ReasonModal, ModalActions } from '../components/ui';
import { api } from '../lib/api';
import { PurgeModal } from '../components/PurgeModal';
import { date, dateTime, isoDate, money, num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { invoiceStatusLabel, invoiceStatusTone, invoiceTypeLabel, ownershipLabel, paymentMethodLabel } from '../lib/labels';
import type { Invoice, User } from '../lib/types';

export default function InvoiceDetail() {
  const { id } = useParams();
  const { data: inv, isLoading } = useApi<Invoice & { cashMovements: any[] }>(`/invoices/${id}`);
  const [modal, setModal] = useState<'pay' | 'cancel' | 'purge' | null>(null);
  if (isLoading || !inv) return <Loading />;
  const paid = Number(inv.paidAmount);
  const remaining = Math.max(0, Number(inv.total) - paid);
  const partial = inv.status === 'UNPAID' && paid > 0;

  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-2">فاتورة #{inv.number} <Badge tone={partial ? 'blue' : invoiceStatusTone[inv.status]}>{partial ? 'مدفوعة جزئياً' : invoiceStatusLabel[inv.status]}</Badge></span>}
        subtitle={invoiceTypeLabel[inv.type]}
        actions={
          <div className="no-print flex gap-2">
            <Button variant="secondary" onClick={() => window.print()}>طباعة</Button>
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
            <div className="font-semibold">{inv.customer.name}</div>
            {inv.customer.companyName && <div>{inv.customer.companyName}</div>}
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
