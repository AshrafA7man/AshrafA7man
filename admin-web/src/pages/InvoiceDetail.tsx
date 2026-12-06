import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Button, Field, Loading, Modal, PageHeader, ReasonModal } from '../components/ui';
import { api } from '../lib/api';
import { date, dateTime, money, num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { invoiceStatusLabel, invoiceStatusTone, invoiceTypeLabel, ownershipLabel } from '../lib/labels';
import type { Invoice, User } from '../lib/types';

export default function InvoiceDetail() {
  const { id } = useParams();
  const { data: inv, isLoading } = useApi<Invoice & { cashMovements: any[] }>(`/invoices/${id}`);
  const [modal, setModal] = useState<'pay' | 'cancel' | null>(null);
  if (isLoading || !inv) return <Loading />;

  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-2">فاتورة #{inv.id} <Badge tone={invoiceStatusTone[inv.status]}>{invoiceStatusLabel[inv.status]}</Badge></span>}
        subtitle={invoiceTypeLabel[inv.type]}
        actions={
          <div className="no-print flex gap-2">
            <Button variant="secondary" onClick={() => window.print()}>طباعة</Button>
            {inv.status === 'UNPAID' && <Button variant="success" onClick={() => setModal('pay')}>تسجيل الدفع</Button>}
            {inv.status !== 'CANCELLED' && <Button variant="ghost" className="text-danger hover:bg-[#fcecee]" onClick={() => setModal('cancel')}>إلغاء الفاتورة</Button>}
          </div>
        }
      />

      <div className="card print-area mx-auto max-w-3xl p-6">
        <div className="mb-6 flex flex-wrap justify-between gap-4 border-b border-hairline pb-4">
          <div>
            <div className="text-2xl font-bold">فاتورة {invoiceTypeLabel[inv.type]}</div>
            <div className="text-sm text-ink-mute">رقم #{inv.id} · {dateTime(inv.createdAt)}</div>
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
          {inv.technician && <div><span className="text-ink-mute">الفني: </span>{inv.technician.name}</div>}
          {inv.type === 'RENTAL' && (
            <>
              <div><span className="text-ink-mute">الفترة: </span>{date(inv.periodStart)} — {date(inv.periodEnd)}</div>
              <div><span className="text-ink-mute">العداد: </span>{num(inv.previousCounter)} ← {num(inv.currentCounter)} ({num(inv.copies)} نسخة)</div>
              <div><span className="text-ink-mute">الأساسي: </span>{num(inv.baseCopies)} نسخة · الزيادة: {num(inv.extraCopies)} نسخة × {money(inv.extraCopyPrice)}</div>
            </>
          )}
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
          {inv.paidAt && <div className="text-xs text-emerald-600">تم الدفع {dateTime(inv.paidAt)}</div>}
        </div>
        {inv.notes && <div className="mt-4 whitespace-pre-wrap rounded bg-canvas-soft p-3 text-sm">{inv.notes}</div>}
      </div>

      <PayModal open={modal === 'pay'} onClose={() => setModal(null)} invoice={inv} />
      <ReasonModal open={modal === 'cancel'} onClose={() => setModal(null)} title="إلغاء الفاتورة" danger confirmText="إلغاء الفاتورة"
        label="سبب الإلغاء (الأصناف هترجع لعهدة الفني والتحصيل هيتلغي)"
        onConfirm={(reason) => api(`/invoices/${id}/cancel`, { body: { reason } })} />
    </>
  );
}

function PayModal({ open, onClose, invoice }: { open: boolean; onClose: () => void; invoice: Invoice }) {
  const { data: techs } = useApi<User[]>(open ? '/technicians' : null);
  const [by, setBy] = useState(invoice.technician ? String(invoice.technician.id) : '');
  const pay = useAction((body: object) => api(`/invoices/${invoice.id}/pay`, { body }), 'تم تسجيل الدفع');
  return (
    <Modal open={open} onClose={onClose} title={`تسجيل دفع ${money(invoice.total)}`}>
      <div className="space-y-3">
        <Field label="مين استلم الفلوس؟" hint="لو فني، المبلغ هيتسجل في عهدته النقدية لحد ما يسلّمه">
          <select className="input" value={by} onChange={(e) => setBy(e.target.value)}>
            <option value="">الإدارة مباشرة</option>
            {techs?.map((t) => <option key={t.id} value={t.id}>الفني: {t.name}</option>)}
          </select>
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button variant="success" loading={pay.isPending} onClick={() => pay.mutate({ collectedByTechnicianId: by ? Number(by) : undefined }, { onSuccess: onClose })}>تأكيد الدفع</Button>
        </div>
      </div>
    </Modal>
  );
}
