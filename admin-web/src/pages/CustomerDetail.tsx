import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MachineFormModal } from '../components/MachineForms';
import { PurgeModal } from '../components/PurgeModal';
import { Badge, Button, Card, Empty, InfoRow, Loading, PageHeader } from '../components/ui';
import { MachineKindIcon } from '../components/MachineKind';
import { api } from '../lib/api';
import { contactName, customerName, date, money } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import {
  invoiceStatusLabel, invoiceStatusTone, invoiceTypeLabel, machineStatusLabel, machineStatusTone, ownershipLabel, ownershipTone,
  ticketStatusLabel, ticketStatusTone, ticketTypeLabel,
} from '../lib/labels';
import type { Invoice, Machine, Paged, Ticket, User } from '../lib/types';
import { CustomerFormModal, ResetPasswordModal } from './Customers';

export default function CustomerDetail() {
  const { id } = useParams();
  const { data: c, isLoading } = useApi<User & { machines: Machine[] }>(`/customers/${id}`);
  const { data: tickets } = useApi<Paged<Ticket>>('/tickets', { customerId: id, scope: 'all', pageSize: 10 });
  const { data: invoices } = useApi<Paged<Invoice> & { totals: Record<string, number> }>('/invoices', { customerId: id, pageSize: 10 });
  const [modal, setModal] = useState<'edit' | 'machine' | 'password' | 'purge' | null>(null);
  const toggle = useAction((active: boolean) => api(`/customers/${id}`, { method: 'PATCH', body: { active } }), 'تم التحديث');

  if (isLoading || !c) return <Loading />;
  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-2">{customerName(c)} {!c.active && <Badge>موقوف</Badge>}</span>}
        subtitle={contactName(c)}
        actions={
          <>
            <Button onClick={() => setModal('machine')}>+ ماكينة</Button>
            <Button variant="secondary" onClick={() => setModal('edit')}>تعديل</Button>
            <Button variant="secondary" onClick={() => setModal('password')}>كلمة السر</Button>
            <Button variant="ghost" onClick={() => toggle.mutate(!c.active)}>{c.active ? 'إيقاف الحساب' : 'تفعيل الحساب'}</Button>
            <Button variant="ghost" className="text-danger hover:bg-[#fcecee]" onClick={() => setModal('purge')}>حذف العميل</Button>
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="البيانات">
          <InfoRow label="التليفون"><a dir="ltr" href={`tel:${c.phone}`}>{c.phone}</a></InfoRow>
          <InfoRow label="العنوان">{c.address || '—'}</InfoRow>
          <InfoRow label="حساب جوجل">{c.googleEmail ? <span dir="ltr">{c.googleEmail}</span> : "مش مربوط"}</InfoRow>
          <InfoRow label="تاريخ التسجيل">{date(c.createdAt)}</InfoRow>
          {invoices && (
            <>
              <InfoRow label="فواتير غير مدفوعة">{money(invoices.totals.UNPAID ?? 0)}</InfoRow>
              <InfoRow label="فواتير مدفوعة">{money(invoices.totals.PAID ?? 0)}</InfoRow>
            </>
          )}
        </Card>
        <Card title={`الماكينات (${c.machines.length})`} className="lg:col-span-2">
          {!c.machines.length ? <Empty /> : (
            <table className="table-base">
              <thead><tr><th>الماكينة</th><th>الشاسيه</th><th>الملكية</th><th>الحالة</th></tr></thead>
              <tbody>
                {c.machines.map((m) => (
                  <tr key={m.id}>
                    <td><Link className="inline-flex items-center gap-2 text-primary" to={`/machines/${m.id}`}><MachineKindIcon kind={m.kind} size={16} className="shrink-0 text-ink-secondary" /> {m.brand} {m.model}</Link></td>
                    <td dir="ltr" className="text-right">{m.serialNumber || '—'}</td>
                    <td><Badge tone={ownershipTone[m.ownership]}>{ownershipLabel[m.ownership]}</Badge></td>
                    <td><Badge tone={machineStatusTone[m.status]}>{machineStatusLabel[m.status]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="آخر البلاغات" className="lg:col-span-3">
          {!tickets?.items.length ? <Empty /> : (
            <table className="table-base">
              <thead><tr><th>#</th><th>النوع</th><th>الماكينة</th><th>الحالة</th><th>التاريخ</th></tr></thead>
              <tbody>
                {tickets.items.map((t) => (
                  <tr key={t.id}>
                    <td><Link className="font-semibold text-primary" to={`/tickets/${t.id}`}>#{t.id}</Link></td>
                    <td>{ticketTypeLabel[t.type]}</td>
                    <td>{t.machine.model}</td>
                    <td><Badge tone={ticketStatusTone[t.status]}>{ticketStatusLabel[t.status]}</Badge></td>
                    <td className="text-xs text-ink-mute">{date(t.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="آخر الفواتير" className="lg:col-span-3">
          {!invoices?.items.length ? <Empty /> : (
            <table className="table-base">
              <thead><tr><th>#</th><th>النوع</th><th>الإجمالي</th><th>الحالة</th><th>التاريخ</th></tr></thead>
              <tbody>
                {invoices.items.map((i) => (
                  <tr key={i.id}>
                    <td><Link className="font-semibold text-primary" to={`/invoices/${i.id}`}>#{i.number}</Link></td>
                    <td>{invoiceTypeLabel[i.type]}</td>
                    <td>{money(i.total)}</td>
                    <td><Badge tone={invoiceStatusTone[i.status]}>{invoiceStatusLabel[i.status]}</Badge></td>
                    <td className="text-xs text-ink-mute">{date(i.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
      <CustomerFormModal open={modal === 'edit'} onClose={() => setModal(null)} customer={c} />
      <MachineFormModal open={modal === 'machine'} onClose={() => setModal(null)} customerId={c.id} />
      <ResetPasswordModal open={modal === 'password'} onClose={() => setModal(null)} path={`/customers/${c.id}/reset-password`} />
      <PurgeModal kind="customers" id={c.id} open={modal === 'purge'} onClose={() => setModal(null)} />
    </>
  );
}
