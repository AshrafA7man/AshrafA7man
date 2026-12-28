import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, Trash2, XCircle } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import ServiceInvoiceModal from '../components/ServiceInvoiceModal';
import { MachineLocationCard } from '../components/MachineMap';
import { Badge, Button, Card, Empty, InfoRow, Loading, PageHeader, ReasonModal, Thumb, useToast } from '../components/ui';
import { api } from '../lib/api';
import { PurgeModal } from '../components/PurgeModal';
import { contactName, customerName, date, dateTime, money, num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import {
  invoiceStatusLabel, invoiceStatusTone, ownershipLabel, roleLabel, ticketStatusLabel, ticketStatusTone, ticketTypeLabel,
} from '../lib/labels';
import type { Ticket, User } from '../lib/types';

const OPEN = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'DONE'];

export default function TicketDetail() {
  const { id } = useParams();
  const { data: t, isLoading } = useApi<Ticket>(`/tickets/${id}`, undefined, { refetchInterval: 30000 });
  const { data: techs } = useApi<User[]>('/technicians');
  const [techId, setTechId] = useState('');
  const { data: sups } = useApi<User[]>('/technicians', { role: 'SUPERVISOR' });
  const [supId, setSupId] = useState('');
  const route = useAction((supervisorId: number | null) => api(`/tickets/${id}/route`, { body: { supervisorId } }),
    'اتحوّل البلاغ ووصل إشعار لمدير الفنيين');
  const [modal, setModal] = useState<'close' | 'cancel' | 'note' | 'invoice' | null>(null);
  const assign = useAction((technicianId: number) => api(`/tickets/${id}/assign`, { body: { technicianId } }), 'تم التعيين وإرسال إشعار للفني');
  const toast = useToast();
  const [purge, setPurge] = useState(false);
  const askDelete = () => setPurge(true);

  if (isLoading || !t) return <Loading />;
  const isOpen = OPEN.includes(t.status);

  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-2">بلاغ {ticketTypeLabel[t.type]} #{t.id} <Badge tone={ticketStatusTone[t.status]}>{ticketStatusLabel[t.status]}</Badge></span>}
        subtitle={`أُنشئ ${dateTime(t.createdAt)} · منشأ البلاغ: ${roleLabel[t.createdBy.role]} (${t.createdBy.name})`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setModal('note')}>إضافة ملاحظة</Button>
            {isOpen && <Button variant="secondary" onClick={() => setModal('invoice')}>فاتورة جديدة</Button>}
            {isOpen && <Button onClick={() => setModal('close')}>إغلاق يدوي</Button>}
            <MoreMenu onCancel={isOpen ? () => setModal('cancel') : undefined} onDelete={askDelete} />
          </>
        }
      />

      {t.status === 'DONE' && (
        <div className="mb-4 rounded-lg border border-warning/20 bg-[#fdf4e3] px-4 py-3 text-sm text-warning">
          الفني أنهى العمل وبعت الفاتورة، والبلاغ في انتظار ضغط العميل على "إتمام وموافقة". تقدر تقفله يدوياً لو العميل مأكّدش.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="تفاصيل الطلب">
            <p className="whitespace-pre-wrap text-sm leading-7">{t.description}</p>
            {t.closeReason && <p className="mt-3 rounded bg-canvas-soft p-2 text-sm"><b>سبب الإغلاق/الإلغاء:</b> {t.closeReason}</p>}
            {(t.images.length > 0 || t.testSheetUrl) && (
              <div className="mt-4 flex flex-wrap gap-3">
                {t.testSheetUrl && <div><div className="mb-1 text-xs text-ink-mute">ورقة التست</div><Thumb src={t.testSheetUrl} /></div>}
                {t.images.map((img) => <div key={img}><div className="mb-1 text-xs text-ink-mute">صورة</div><Thumb src={img} /></div>)}
              </div>
            )}
            {t.meterReadings && t.meterReadings.length > 0 && (
              <div className="mt-3 text-sm text-ink-secondary">قراءة العداد: <b>{num(t.meterReadings[0].counter)}</b></div>
            )}
          </Card>

          <Card title="الفواتير">
            {!t.invoices?.length ? <Empty>لا توجد فواتير على البلاغ</Empty> : (
              <table className="table-base">
                <thead><tr><th>#</th><th>الإجمالي</th><th>الحالة</th><th>موافقة العميل</th><th>التاريخ</th></tr></thead>
                <tbody>
                  {t.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td><Link to={`/invoices/${inv.id}`} className="font-semibold text-primary">#{inv.number}</Link></td>
                      <td>{money(inv.total)}</td>
                      <td><Badge tone={invoiceStatusTone[inv.status]}>{invoiceStatusLabel[inv.status]}</Badge></td>
                      <td>{inv.status === 'CANCELLED' ? '—' : inv.customerApprovedAt ? <Badge tone="green">وافق</Badge> : <Badge tone="amber">في الانتظار</Badge>}</td>
                      <td className="text-xs text-ink-mute">{dateTime(inv.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title="سجل البلاغ">
            <ol className="relative space-y-4 border-r-2 border-hairline pr-4">
              {t.events?.map((e) => (
                <li key={e.id} className="relative">
                  <span className="absolute -right-[23px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-brand" />
                  <div className="text-sm">
                    <b>{e.actor.name}</b>
                    {e.fromStatus !== e.toStatus && e.toStatus && <> ← <Badge tone={ticketStatusTone[e.toStatus]}>{ticketStatusLabel[e.toStatus]}</Badge></>}
                  </div>
                  {e.note && <div className="text-sm text-ink-secondary">{e.note}</div>}
                  <div className="text-xs text-ink-mute">{dateTime(e.createdAt)}</div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="الفني">
            <div className="mb-3 text-sm">{t.technician ? <b>{t.technician.name}</b> : <span className="text-danger">لم يتم التعيين</span>}</div>
            {!isOpen ? (
              <p className="text-xs text-ink-mute">البلاغ {ticketStatusLabel[t.status]}، ومينفعش يتعيّن له فني.</p>
            ) : !techs ? <Loading /> : (() => {
              const free = techs.filter((x) => x.active && x.id !== t.technician?.id);
              if (!free.length) return (
                <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
                  {techs.length === 0
                    ? <>مفيش فنيين لسه. ضيف فني الأول من صفحة <Link className="font-semibold underline" to="/technicians">الفنيين</Link>.</>
                    : t.technician
                      ? <>مفيش فني تاني نشط تحوّل له البلاغ. ضيف أو فعّل فني من صفحة <Link className="font-semibold underline" to="/technicians">الفنيين</Link>.</>
                      : <>كل الفنيين موقوفين. فعّل فني من صفحة <Link className="font-semibold underline" to="/technicians">الفنيين</Link>.</>}
                </div>
              );
              return (
                <div className="flex gap-2">
                  <select className="input" value={techId} onChange={(e) => setTechId(e.target.value)}>
                    <option value="">{t.technician ? 'تغيير الفني...' : 'اختر فني...'}</option>
                    {free.map((x: any) => <option key={x.id} value={x.id}>{x.name} ({x.openTickets} مفتوح)</option>)}
                  </select>
                  <Button loading={assign.isPending} title={!techId ? 'اختار الفني من القايمة الأول' : undefined} onClick={() => { if (!techId) { toast('اختار الفني من القايمة الأول', true); return; } assign.mutate(Number(techId), { onSuccess: () => setTechId('') }); }}>تعيين</Button>
                </div>
              );
            })()}
          </Card>
          <Card title="مدير الفنيين">
            <div className="mb-2 text-sm">
              {t.supervisor ? <><b>{t.supervisor.name}</b> <span className="text-ink-mute">· بيشوفه هو بس من المديرين ويوزّعه على فريقه</span></>
                : <span className="text-ink-mute">مش متحوّل لمدير معيّن: كل المديرين شايفينه</span>}
            </div>
            {isOpen && (!sups ? <Loading /> : !sups.filter((s) => s.active).length ? (
              <p className="text-xs text-ink-mute">مفيش مديرين فنيين. تعمل واحد من صفحة <Link className="text-primary" to="/technicians">الفنيين</Link>.</p>
            ) : (
              <div className="flex gap-2">
                <select className="input" value={supId} onChange={(e) => setSupId(e.target.value)}>
                  <option value="">{t.supervisor ? 'تحويل لمدير تاني...' : 'اختر مدير الفنيين...'}</option>
                  {sups.filter((s) => s.active && s.id !== t.supervisor?.id).map((s) => (
                    <option key={s.id} value={s.id}>{s.name}{s.location ? ` (${s.location.name})` : ''}</option>
                  ))}
                </select>
                <Button variant="secondary" loading={route.isPending} onClick={() => {
                  if (!supId) { toast('اختار مدير الفنيين من القايمة الأول', true); return; }
                  route.mutate(Number(supId), { onSuccess: () => setSupId('') });
                }}>تحويل</Button>
                {t.supervisor && <Button variant="ghost" loading={route.isPending} onClick={() => route.mutate(null)}>إلغاء التحويل</Button>}
              </div>
            ))}
          </Card>
          <Card title="العميل">
            <InfoRow label="الاسم"><Link className="text-primary" to={`/customers/${t.customer.id}`}>{customerName(t.customer)}</Link></InfoRow>
            {contactName(t.customer) && <InfoRow label="جهة الاتصال">{contactName(t.customer)}</InfoRow>}
            <InfoRow label="التليفون"><a dir="ltr" href={`tel:${t.customer.phone}`}>{t.customer.phone}</a></InfoRow>
            {t.customer.address && <InfoRow label="العنوان">{t.customer.address}</InfoRow>}
          </Card>
          <Card title="الماكينة">
            <InfoRow label="الموديل"><Link className="text-primary" to={`/machines/${t.machine.id}`}>{t.machine.brand} {t.machine.model}</Link></InfoRow>
            <InfoRow label="رقم الشاسيه"><span dir="ltr">{t.machine.serialNumber || '—'}</span></InfoRow>
            <InfoRow label="النوع">{ownershipLabel[t.machine.ownership]}</InfoRow>
            {t.machine.ownership === 'WARRANTY' && (
              <InfoRow label="الضمان">{t.underWarranty ? <Badge tone="green">ساري حتى {date(t.machine.warrantyEnd)}</Badge> : <Badge tone="red">منتهي</Badge>}</InfoRow>
            )}
          </Card>
          <MachineLocationCard machine={t.machine} />
        </div>
      </div>

      <ReasonModal open={modal === 'close'} onClose={() => setModal(null)} title="إغلاق البلاغ يدوياً" confirmText="إغلاق"
        onConfirm={(reason) => api(`/tickets/${id}/close`, { body: { reason } })} />
      <ReasonModal open={modal === 'cancel'} onClose={() => setModal(null)} title="إلغاء البلاغ" confirmText="إلغاء البلاغ" danger
        onConfirm={(reason) => api(`/tickets/${id}/cancel`, { body: { reason } })} />
      <ReasonModal open={modal === 'note'} onClose={() => setModal(null)} title="إضافة ملاحظة" label="الملاحظة" confirmText="حفظ"
        onConfirm={(reason) => api(`/tickets/${id}/notes`, { body: { reason } })} />
      <ServiceInvoiceModal open={modal === 'invoice'} onClose={() => setModal(null)} ticket={t} />
      <PurgeModal kind="tickets" id={id!} open={purge} onClose={() => setPurge(false)} />
    </>
  );
}

/** "إلغاء البلاغ" و"حذف" بعيد عن "إغلاق يدوي" عشان محدش يدوس عليه بالغلط */
function MoreMenu({ onCancel, onDelete }: { onCancel?: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <Button variant="secondary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        المزيد <MoreHorizontal size={15} />
      </Button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-30 mt-1 w-44 rounded-lg border border-hairline bg-white p-1 shadow-level-2">
          {onCancel && (
            <button role="menuitem" className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-right text-sm text-danger hover:bg-[#fcecee]" onClick={() => { setOpen(false); onCancel(); }}>
              <XCircle size={15} /> إلغاء البلاغ
            </button>
          )}
          <button role="menuitem" className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-right text-sm text-danger hover:bg-[#fcecee]" onClick={() => { setOpen(false); onDelete(); }}>
            <Trash2 size={15} /> حذف البلاغ نهائياً
          </button>
        </div>
      )}
    </div>
  );
}
