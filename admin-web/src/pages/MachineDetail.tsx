import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApproveModal, MachineFormModal } from '../components/MachineForms';
import { Badge, Button, Card, Empty, Field, InfoRow, Loading, Modal, PageHeader, ReasonModal, Thumb, ImageUpload, ModalActions, useConfirm, useToast } from '../components/ui';
import { api, fileUrl } from '../lib/api';
import { date, dateTime, money, num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import {
  machineStatusLabel, machineStatusTone, ownershipLabel, ownershipTone, ticketStatusLabel, ticketStatusTone, ticketTypeLabel,
} from '../lib/labels';
import { NewTicketModal } from '../components/NewTicketModal';
import { MachineLocationCard } from '../components/MachineMap';
import type { Machine, Paged, Reading, Ticket, User } from '../lib/types';

export default function MachineDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: m, isLoading } = useApi<Machine>(`/machines/${id}`);
  const { data: readings } = useApi<Reading[]>(`/machines/${id}/readings`);
  const { data: tickets } = useApi<Paged<Ticket>>('/tickets', { machineId: id, scope: 'all', pageSize: 10 });
  const { data: techs } = useApi<User[]>('/technicians');
  const [modal, setModal] = useState<'approve' | 'reject' | 'edit' | 'reading' | 'ticket' | null>(null);
  const toggle = useAction((status: string) => api(`/machines/${id}`, { method: 'PATCH', body: { status } }), 'تم التحديث');
  const del = useAction(() => api<{ tickets: number }>(`/machines/${id}`, { method: 'DELETE' }));
  const confirm = useConfirm();
  const toast = useToast();
  const askDelete = async () => {
    const n = tickets?.total ?? 0;
    const ok = await confirm({
      title: 'حذف الماكينة نهائياً؟',
      body: `هيتمسح معاها ${n ? `${n} بلاغ و` : ''}كل قراءات العداد، ومش هتقدر ترجّعهم. لو الماكينة عليها فواتير مش هينفع تتحذف، وقتها اعملها "إيقاف".`,
      confirmText: 'حذف نهائي', danger: true,
    });
    if (ok) del.mutate(undefined, { onSuccess: () => { toast('تم حذف الماكينة'); nav('/machines', { replace: true }); } });
  };

  if (isLoading || !m) return <Loading />;

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{m.brand} {m.model} <Badge tone={machineStatusTone[m.status]}>{machineStatusLabel[m.status]}</Badge> <Badge tone={ownershipTone[m.ownership]}>{ownershipLabel[m.ownership]}</Badge></span>}
        subtitle={<span dir="ltr">{m.serialNumber || 'بدون رقم شاسيه'}</span>}
        actions={
          <>
            {(m.status === 'PENDING' || m.status === 'REJECTED') && <Button variant="success" onClick={() => setModal('approve')}>موافقة</Button>}
            {m.status === 'PENDING' && <Button variant="ghost" className="text-danger hover:bg-[#fcecee]" onClick={() => setModal('reject')}>رفض</Button>}
            {m.status === 'ACTIVE' && <Button onClick={() => setModal('ticket')}>بلاغ جديد</Button>}
            {m.status === 'ACTIVE' && m.ownership === 'RENTAL' && <Button variant="secondary" onClick={() => nav(`/rental-billing?machineId=${m.id}`)}>فاتورة إيجار</Button>}
            <Button variant="secondary" onClick={() => setModal('reading')}>قراءة عداد</Button>
            <Button variant="secondary" onClick={() => setModal('edit')}>تعديل</Button>
            {m.status === 'ACTIVE' && <Button variant="ghost" onClick={() => toggle.mutate('INACTIVE')}>إيقاف</Button>}
            {m.status === 'INACTIVE' && <Button variant="ghost" onClick={() => toggle.mutate('ACTIVE')}>تفعيل</Button>}
            <Button variant="ghost" className="text-danger hover:bg-[#fcecee]" loading={del.isPending} onClick={askDelete}>حذف</Button>
          </>
        }
      />
      {m.status === 'PENDING' && (
        <div className="mb-4 rounded-lg border border-warning/20 bg-[#fdf4e3] px-4 py-3 text-sm text-warning">
          العميل سجّل الماكينة كـ <b>{ownershipLabel[m.ownership]}</b>. راجع ورقة التست والبيانات، وبعدين وافق ({m.ownership === 'RENTAL' ? 'هتدخل بيانات عقد الإيجار' : 'هتدخل تواريخ الضمان'}) أو ارفض.
        </div>
      )}
      {m.status === 'REJECTED' && m.rejectReason && <div className="mb-4 rounded-lg bg-[#fcecee] px-4 py-3 text-sm text-danger">سبب الرفض: {m.rejectReason}</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4">
          <Card title="البيانات">
            <InfoRow label="العميل"><Link className="text-primary" to={`/customers/${m.customer?.id}`}>{m.customer?.name}</Link></InfoRow>
            <InfoRow label="التليفون"><span dir="ltr">{m.customer?.phone}</span></InfoRow>
            {m.ownership === 'WARRANTY' && (
              <>
                <InfoRow label="بداية الضمان">{date(m.warrantyStart)}</InfoRow>
                <InfoRow label="نهاية الضمان">{date(m.warrantyEnd)} {m.warrantyEnd && (m.underWarranty ? <Badge tone="green">ساري</Badge> : <Badge tone="red">منتهي</Badge>)}</InfoRow>
              </>
            )}
            {m.notes && <InfoRow label="ملاحظات">{m.notes}</InfoRow>}
            <InfoRow label="تاريخ التسجيل">{date(m.createdAt)}</InfoRow>
            {m.testSheetUrl && <div className="pt-3"><div className="mb-1 text-xs text-ink-mute">ورقة التست عند التسجيل</div><Thumb src={m.testSheetUrl} /></div>}
          </Card>
          <MachineLocationCard machine={m} />
          {m.contract && (
            <Card title="عقد الإيجار">
              <InfoRow label="المبلغ الثابت">{money(m.contract.baseFee)}</InfoRow>
              <InfoRow label="النسخ الأساسية">{num(m.contract.baseCopies)} نسخة</InfoRow>
              <InfoRow label="سعر النسخة الزيادة">{money(m.contract.extraCopyPrice)}</InfoRow>
              <InfoRow label="عداد البداية">{num(m.contract.initialCounter)}</InfoRow>
              <InfoRow label="بداية العقد">{date(m.contract.startDate)}</InfoRow>
              {m.contract.endDate && <InfoRow label="نهاية العقد">{date(m.contract.endDate)}</InfoRow>}
            </Card>
          )}
        </div>
        <div className="space-y-4 lg:col-span-2">
          <Card title="البلاغات">
            {!tickets?.items.length ? <Empty>لا توجد بلاغات</Empty> : (
              <table className="table-base">
                <thead><tr><th>#</th><th>النوع</th><th>الفني</th><th>الحالة</th><th>التاريخ</th></tr></thead>
                <tbody>
                  {tickets.items.map((t) => (
                    <tr key={t.id}>
                      <td><Link className="font-semibold text-primary" to={`/tickets/${t.id}`}>#{t.id}</Link></td>
                      <td>{ticketTypeLabel[t.type]}</td>
                      <td>{t.technician?.name ?? '—'}</td>
                      <td><Badge tone={ticketStatusTone[t.status]}>{ticketStatusLabel[t.status]}</Badge></td>
                      <td className="text-xs text-ink-mute">{date(t.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <Card title="قراءات العداد (أوراق التست)">
            {!readings?.length ? <Empty>لا توجد قراءات</Empty> : (
              <table className="table-base">
                <thead><tr><th>القراءة</th><th>بواسطة</th><th>التاريخ</th><th>الصورة</th><th>ملاحظات</th></tr></thead>
                <tbody>
                  {readings.map((r) => (
                    <tr key={r.id}>
                      <td className="font-semibold">{num(r.counter)}</td>
                      <td>{r.uploadedBy?.name}</td>
                      <td className="text-xs text-ink-mute">{dateTime(r.createdAt)}</td>
                      <td>{r.imageUrl ? <a className="text-primary" target="_blank" rel="noreferrer" href={fileUrl(r.imageUrl)}>عرض</a> : '—'}</td>
                      <td className="text-xs">{r.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>

      <ApproveModal open={modal === 'approve'} onClose={() => setModal(null)} machine={m} />
      <MachineFormModal open={modal === 'edit'} onClose={() => setModal(null)} machine={m} />
      <ReasonModal open={modal === 'reject'} onClose={() => setModal(null)} title="رفض الماكينة" label="سبب الرفض (هيوصل للعميل)" confirmText="رفض" danger
        onConfirm={(reason) => api(`/machines/${id}/reject`, { body: { reason } })} />
      <ReadingModal open={modal === 'reading'} onClose={() => setModal(null)} machineId={m.id} />
      <NewTicketModal open={modal === 'ticket'} onClose={() => setModal(null)} techs={techs ?? []} machine={m} />
    </>
  );
}

function ReadingModal({ open, onClose, machineId }: { open: boolean; onClose: () => void; machineId: number }) {
  const [counter, setCounter] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [notes, setNotes] = useState('');
  const add = useAction((body: object) => api(`/machines/${machineId}/readings`, { body }), 'تم تسجيل القراءة');
  return (
    <Modal open={open} onClose={onClose} title="تسجيل قراءة عداد">
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        add.mutate({ counter: Number(counter), imageUrl: imageUrl || undefined, notes: notes || undefined }, { onSuccess: () => { setCounter(''); setImageUrl(''); setNotes(''); onClose(); } });
      }}>
        <Field label="رقم العداد"><input className="input" type="number" min={0} required value={counter} onChange={(e) => setCounter(e.target.value)} /></Field>
        <Field label="صورة ورقة التست"><ImageUpload value={imageUrl} onChange={setImageUrl} /></Field>
        <Field label="ملاحظات"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={add.isPending}>حفظ</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
