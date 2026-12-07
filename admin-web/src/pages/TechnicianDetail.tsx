import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import CustodyModal from '../components/CustodyModal';
import { Badge, Button, Card, Empty, InfoRow, Loading, PageHeader, Pagination, useConfirm } from '../components/ui';
import { api } from '../lib/api';
import { dateTime, money, num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { cashTypeLabel, custodyTypeLabel, ticketStatusLabel, ticketStatusTone, ticketTypeLabel } from '../lib/labels';
import type { CustodyBalance, Paged, Ticket, User } from '../lib/types';
import { ResetPasswordModal } from './Customers';
import { HandoverModal } from './Cash';
import { TechnicianFormModal } from './Technicians';

export default function TechnicianDetail() {
  const { id } = useParams();
  const [mPage, setMPage] = useState(1);
  const { data: t, isLoading } = useApi<User & { custody: CustodyBalance[]; cashBalance: number; openTickets: number; waitingCustomer?: number }>(`/technicians/${id}`);
  const { data: tickets } = useApi<Paged<Ticket>>('/tickets', { technicianId: id, scope: 'open', pageSize: 50 });
  const { data: movements } = useApi<Paged<any>>('/custody/movements', { technicianId: id, page: mPage, pageSize: 15 });
  const { data: cash } = useApi<Paged<any>>(`/cash/technicians/${id}`, { pageSize: 10 });
  const [modal, setModal] = useState<'issue' | 'return' | 'edit' | 'password' | 'handover' | null>(null);
  const toggle = useAction((active: boolean) => api(`/technicians/${id}`, { method: 'PATCH', body: { active } }), 'تم التحديث');
  const navigate = useNavigate();
  const confirm = useConfirm();
  const remove = useAction(() => api<{ keptHistory: boolean }>(`/technicians/${id}`, { method: 'DELETE' }), 'تم حذف حساب الفني');
  const track = useAction((trackLocation: boolean) => api(`/technicians/${id}`, { method: 'PATCH', body: { trackLocation } }), 'تم التحديث وإبلاغ الفني');

  if (isLoading || !t) return <Loading />;
  const custodyValue = t.custody.reduce((s, c) => s + c.qty * Number(c.item.price), 0);

  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-2">{t.name} {t.deletedAt ? <Badge tone="red">حساب محذوف</Badge> : !t.active && <Badge>موقوف</Badge>}</span>}
        subtitle={t.deletedAt ? 'الحساب اتحذف، والبلاغات والفواتير القديمة فاضلة باسمه' : <span dir="ltr">{t.email}</span>}
        actions={t.deletedAt ? undefined : (
          <>
            <Button onClick={() => setModal('issue')}>صرف عهدة</Button>
            <Button variant="secondary" onClick={() => setModal('return')} disabled={!t.custody.length} title={!t.custody.length ? 'عهدة الفني فاضية' : undefined}>مرتجع</Button>
            <Button variant="secondary" onClick={() => setModal('handover')} disabled={t.cashBalance <= 0} title={t.cashBalance <= 0 ? 'مفيش فلوس مع الفني' : undefined}>استلام نقدية</Button>
            <Button variant="secondary" onClick={() => setModal('edit')}>تعديل</Button>
            <Button variant="secondary" onClick={() => setModal('password')}>كلمة السر</Button>
            <Button variant={t.trackLocation ? 'secondary' : 'ghost'} onClick={() => track.mutate(!t.trackLocation)}>{t.trackLocation ? 'إيقاف تتبع الموقع' : 'تفعيل تتبع الموقع'}</Button>
            <Button variant="ghost" onClick={() => toggle.mutate(!t.active)}>{t.active ? 'إيقاف الحساب' : 'تفعيل'}</Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={async () => {
                const ok = await confirm({
                  title: `حذف حساب "${t.name}"؟`,
                  body: 'الفني مش هيقدر يدخل تاني، وتليفونه وإيميله ينفع يتسجلوا لحد تاني. لو ليه بلاغات أو فواتير قديمة هتفضل باسمه. لازم ميكونش عليه بلاغات مفتوحة ولا معاه عهدة أو نقدية.',
                  confirmText: 'حذف الحساب',
                  danger: true,
                });
                if (ok) remove.mutate(undefined, { onSuccess: () => navigate('/technicians', { replace: true }) });
              }}
            >حذف الحساب</Button>
          </>
        )}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="ملخص">
          <InfoRow label="التليفون"><span dir="ltr">{t.phone || '—'}</span></InfoRow>
          <InfoRow label="بلاغات مفتوحة">{t.openTickets}{!!t.waitingCustomer && <span className="text-xs text-ink-mute"> (منها {t.waitingCustomer} بانتظار العميل)</span>}</InfoRow>
          <InfoRow label="تتبع الموقع">{t.trackLocation ? <Link className="text-primary" to="/map">مفعّل · عرض على الخريطة</Link> : 'مقفول'}</InfoRow>
          <InfoRow label="النقدية معه">{money(t.cashBalance)}</InfoRow>
          <InfoRow label="قيمة العهدة">{money(custodyValue)}</InfoRow>
        </Card>
        <Card title="العهدة الحالية" className="lg:col-span-2">
          {!t.custody.length ? <Empty>العهدة فاضية</Empty> : (
            <table className="table-base">
              <thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>القيمة</th></tr></thead>
              <tbody>
                {t.custody.map((c) => (
                  <tr key={c.itemId}><td>{c.item.name}</td><td>{num(c.qty)} {c.item.unit}</td><td>{money(c.item.price)}</td><td>{money(c.qty * Number(c.item.price))}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="البلاغات المفتوحة" className="lg:col-span-3">
          {!tickets?.items.length ? <Empty /> : (
            <table className="table-base">
              <thead><tr><th>#</th><th>النوع</th><th>العميل</th><th>الماكينة</th><th>الحالة</th></tr></thead>
              <tbody>
                {tickets.items.map((tk) => (
                  <tr key={tk.id}>
                    <td><Link className="font-semibold text-primary" to={`/tickets/${tk.id}`}>#{tk.id}</Link></td>
                    <td>{ticketTypeLabel[tk.type]}</td><td>{tk.customer.name}</td><td>{tk.machine.model}</td>
                    <td><Badge tone={ticketStatusTone[tk.status]}>{ticketStatusLabel[tk.status]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="حركات العهدة" className="lg:col-span-2">
          {!movements?.items.length ? <Empty /> : (
            <>
              <table className="table-base">
                <thead><tr><th>النوع</th><th>الصنف</th><th>الكمية</th><th>بواسطة</th><th>التاريخ</th><th>ملاحظة</th></tr></thead>
                <tbody>
                  {movements.items.map((m) => (
                    <tr key={m.id}>
                      <td><Badge tone={m.type === 'ISSUE' || m.type === 'REVERSE' ? 'green' : m.type === 'CONSUME' ? 'blue' : 'gray'}>{custodyTypeLabel[m.type]}</Badge></td>
                      <td>{m.item.name}</td>
                      <td>{m.type === 'ISSUE' || m.type === 'REVERSE' ? '+' : '−'}{m.qty}</td>
                      <td>{m.createdBy.name}</td>
                      <td className="text-xs text-ink-mute">{dateTime(m.createdAt)}</td>
                      <td className="text-xs">{m.invoice ? <Link className="text-primary" to={`/invoices/${m.invoice.id}`}>{m.note}</Link> : m.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination page={movements.page} pages={movements.pages} onChange={setMPage} />
            </>
          )}
        </Card>
        <Card title="آخر حركات النقدية">
          {!cash?.items.length ? <Empty /> : (
            <ul className="divide-y divide-hairline text-sm">
              {cash.items.map((c) => (
                <li key={c.id} className="py-2">
                  <div className="flex justify-between">
                    <span>{cashTypeLabel[c.type]}</span>
                    <span className={c.type === 'COLLECT' ? 'text-emerald-600' : 'text-danger'}>{c.type === 'COLLECT' ? '+' : '−'}{money(c.amount)}</span>
                  </div>
                  <div className="text-xs text-ink-mute">{dateTime(c.createdAt)} {c.invoice && `· فاتورة #${c.invoice.number ?? c.invoice.id}`}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <CustodyModal open={modal === 'issue' || modal === 'return'} mode={modal === 'return' ? 'return' : 'issue'} onClose={() => setModal(null)} technicianId={t.id} />
      <TechnicianFormModal open={modal === 'edit'} onClose={() => setModal(null)} tech={t} />
      <ResetPasswordModal open={modal === 'password'} onClose={() => setModal(null)} path={`/technicians/${t.id}/reset-password`} />
      <HandoverModal open={modal === 'handover'} onClose={() => setModal(null)} technicianId={t.id} balance={t.cashBalance} />
    </>
  );
}
