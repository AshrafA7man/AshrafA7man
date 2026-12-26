import { MapPin, Navigation, Phone } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { directionsUrl } from '../components/MachineMap';
import { Badge, Button, Card, Empty, ErrorBox, Field, ImageUpload, InfoRow, Loading, Modal, ModalActions, PageHeader, ReasonModal, Thumb, useConfirm } from '../components/ui';
import { api } from '../lib/api';
import { contactName, customerName, date, dateTime, money } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import {
  depositStatusLabel, depositStatusTone, invoiceStatusLabel, invoiceStatusTone, ownershipLabel, paymentMethodLabel,
  workshopNext, workshopStatusLabel, workshopStatusTone,
} from '../lib/labels';
import type { Deposit, Item, PaymentMethod, ServiceLocation, User, WorkshopOrder } from '../lib/types';

const CLOSED = ['DELIVERED', 'REJECTED', 'CANCELLED'];
const n = (v: unknown) => Number(v ?? 0);

export default function WorkshopDetail() {
  const { id } = useParams();
  const { data: o, isLoading } = useApi<WorkshopOrder>(`/workshop/${id}`, undefined, { refetchInterval: 30000 });
  const [modal, setModal] = useState<'reject' | 'cancel' | 'note' | 'invoice' | 'deposit' | 'edit' | 'accept' | null>(null);
  const confirm = useConfirm();
  const step = useAction((body: object) => api(`/workshop/${id}/status`, { body }), 'تم تحديث الحالة وإبلاغ العميل');

  if (isLoading || !o) return <Loading />;
  const closed = CLOSED.includes(o.status);
  const next = workshopNext[o.status];
  const invoices = o.invoices ?? [];
  const deposits = o.deposits ?? [];
  const openInvoices = invoices.filter((i) => i.status === 'UNPAID');
  const due = openInvoices.reduce((s, i) => s + n(i.total) - n(i.paidAmount), 0);
  const depositBalance = deposits.filter((d) => d.status === 'APPROVED').reduce((s, d) => s + n(d.amount) - n(d.appliedAmount), 0);

  const advance = async () => {
    if (!next) return;
    if (next.status === 'DELIVERED' && due > 0) {
      const ok = await confirm({
        title: 'تسليم الماكينة من غير ما الفاتورة تتدفع؟',
        body: `لسه على العميل ${money(due)}. الأفضل تسجّل الدفع من صفحة الفاتورة الأول. لو هتسلّم وهو هيدفع بعدين، أكّد.`,
        confirmText: 'تسليم من غير دفع', danger: true,
      });
      if (!ok) return;
      step.mutate({ status: next.status, force: true });
      return;
    }
    if (next.status === 'DELIVERED' && !invoices.some((i) => i.status !== 'CANCELLED')) {
      const ok = await confirm({ title: 'تسليم الماكينة من غير فاتورة؟', body: 'مفيش فاتورة على الطلب. لو فيه تكلفة اعمل الفاتورة الأول.', confirmText: 'تسليم' });
      if (!ok) return;
    }
    step.mutate({ status: next.status });
  };

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">صيانة داخلية #{o.id} <Badge tone={workshopStatusTone[o.status]}>{workshopStatusLabel[o.status]}</Badge></span>}
        subtitle={`${o.location.name} · أُنشئ ${dateTime(o.createdAt)}${o.createdBy ? ` بواسطة ${o.createdBy.name}` : ''}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setModal('note')}>ملاحظة</Button>
            {o.status === 'REQUESTED' && (
              <>
                <Button variant="success" onClick={() => setModal('accept')}>قبول الطلب</Button>
                <Button variant="ghost" className="text-danger hover:bg-[#fcecee]" onClick={() => setModal('reject')}>رفض</Button>
              </>
            )}
            {!closed && o.status !== 'REQUESTED' && <Button variant="secondary" onClick={() => setModal('invoice')}>فاتورة</Button>}
            {next && <Button loading={step.isPending} onClick={advance}>{next.label}</Button>}
            {!closed && o.status !== 'REQUESTED' && (
              <Button variant="ghost" className="text-danger hover:bg-[#fcecee]" onClick={() => setModal(o.status === 'ACCEPTED' ? 'reject' : 'cancel')}>
                {o.status === 'ACCEPTED' ? 'رفض' : 'إلغاء'}
              </Button>
            )}
          </>
        }
      />

      {o.status === 'REQUESTED' && (
        <div className="mb-4 rounded-lg border border-warning/20 bg-[#fdf4e3] px-4 py-3 text-sm text-warning">
          العميل طلب يسلّم الماكينة في <b>{o.location.name}</b>{o.dropOffAt && <> يوم <b>{date(o.dropOffAt)}</b></>}. اقبل الطلب عشان يتبلّغ، أو ارفضه وقوله السبب.
        </div>
      )}
      {o.rejectReason && <div className="mb-4 rounded-lg bg-[#fcecee] px-4 py-3 text-sm text-danger">سبب الرفض: {o.rejectReason}</div>}
      {depositBalance > 0 && !closed && (
        <div className="mb-4 rounded-lg bg-brand-ice px-4 py-3 text-sm text-primary">
          فيه عربون مؤكَّد <b>{money(depositBalance)}</b> لسه متخصمش. هيتخصم تلقائي من الفاتورة أول ما تتعمل.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="المشكلة" actions={!closed && <Button size="sm" variant="secondary" onClick={() => setModal('edit')}>تعديل</Button>}>
            <p className="whitespace-pre-wrap text-sm leading-7">{o.description}</p>
            <div className="mt-3 grid gap-x-6 sm:grid-cols-2">
              {o.accessories && <InfoRow label="اتسلم معاها">{o.accessories}</InfoRow>}
              {o.estimatedCost != null && <InfoRow label="التكلفة المتوقعة">{money(o.estimatedCost)}</InfoRow>}
              {o.dropOffAt && <InfoRow label="معاد التسليم">{date(o.dropOffAt)}</InfoRow>}
              {o.receivedAt && <InfoRow label="اتسلمت">{dateTime(o.receivedAt)}</InfoRow>}
              {o.readyAt && <InfoRow label="بقت جاهزة">{dateTime(o.readyAt)}</InfoRow>}
              {o.deliveredAt && <InfoRow label="اتسلمت للعميل">{dateTime(o.deliveredAt)}</InfoRow>}
            </div>
            {o.images.length > 0 && <div className="mt-4 flex flex-wrap gap-3">{o.images.map((img) => <Thumb key={img} src={img} />)}</div>}
          </Card>

          <Card title="العربون" actions={!closed && <Button size="sm" variant="secondary" onClick={() => setModal('deposit')}>+ تسجيل عربون</Button>}>
            {!deposits.length ? <Empty>مفيش عربون على الطلب</Empty> : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead><tr><th>المبلغ</th><th>الطريقة</th><th>الإيصال</th><th>الحالة</th><th>اتخصم</th><th>بواسطة</th><th /></tr></thead>
                  <tbody>
                    {deposits.map((d) => (
                      <tr key={d.id}>
                        <td className="font-semibold">{money(d.amount)}</td>
                        <td>{paymentMethodLabel[d.method]}</td>
                        <td>{d.receiptUrl ? <Thumb src={d.receiptUrl} /> : '—'}</td>
                        <td>
                          <Badge tone={depositStatusTone[d.status]}>{depositStatusLabel[d.status]}</Badge>
                          {d.rejectReason && <div className="text-xs text-danger">{d.rejectReason}</div>}
                        </td>
                        <td>{n(d.appliedAmount) ? money(d.appliedAmount) : '—'}</td>
                        <td className="whitespace-nowrap text-xs"><div>{d.createdBy?.name}</div><div className="text-ink-mute">{date(d.createdAt)}</div></td>
                        <td><DepositReview deposit={d} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="الفواتير">
            {!invoices.length ? <Empty>لسه مفيش فاتورة</Empty> : (
              <table className="table-base">
                <thead><tr><th>#</th><th>الإجمالي</th><th>المدفوع</th><th>الحالة</th><th>التاريخ</th></tr></thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td><Link to={`/invoices/${inv.id}`} className="font-semibold text-primary">#{inv.number}</Link></td>
                      <td>{money(inv.total)}</td>
                      <td>{money(inv.paidAmount)}</td>
                      <td><Badge tone={invoiceStatusTone[inv.status]}>{invoiceStatusLabel[inv.status]}</Badge></td>
                      <td className="text-xs text-ink-mute">{dateTime(inv.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {due > 0 && <p className="mt-3 text-sm text-warning">الباقي على العميل: <b>{money(due)}</b>. سجّل الدفع من صفحة الفاتورة.</p>}
          </Card>

          <Card title="سجل الطلب">
            <ol className="relative space-y-4 border-r-2 border-hairline pr-4">
              {o.events?.map((e) => (
                <li key={e.id} className="relative">
                  <span className="absolute -right-[23px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-brand" />
                  <div className="text-sm">
                    <b>{e.actor.name}</b>
                    {e.fromStatus !== e.toStatus && e.toStatus && <> ← <Badge tone={workshopStatusTone[e.toStatus]}>{workshopStatusLabel[e.toStatus]}</Badge></>}
                  </div>
                  {e.note && <div className="whitespace-pre-wrap text-sm text-ink-secondary">{e.note}</div>}
                  <div className="text-xs text-ink-mute">{dateTime(e.createdAt)}</div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="مكان الصيانة">
            <div className="flex items-center gap-2 font-semibold"><MapPin size={16} className="text-primary" /> {o.location.name}</div>
            {o.location.address && <p className="mt-1 text-sm text-ink-secondary">{o.location.address}</p>}
            <div className="mt-2 flex flex-wrap gap-3 text-sm">
              {o.location.phone && <a className="inline-flex items-center gap-1 text-primary" href={`tel:${o.location.phone}`} dir="ltr"><Phone size={14} /> {o.location.phone}</a>}
              {o.location.lat != null && o.location.lng != null && (
                <a className="inline-flex items-center gap-1 text-primary" href={directionsUrl(o.location.lat, o.location.lng)} target="_blank" rel="noreferrer"><Navigation size={14} /> الاتجاهات</a>
              )}
            </div>
          </Card>
          <Card title="الفني المسؤول">
            <div className="text-sm">{o.technician ? <b>{o.technician.name}</b> : <span className="text-ink-mute">مش متحدد</span>}</div>
          </Card>
          <Card title="العميل">
            <InfoRow label="الاسم"><Link className="text-primary" to={`/customers/${o.customer.id}`}>{customerName(o.customer)}</Link></InfoRow>
            {contactName(o.customer) && <InfoRow label="جهة الاتصال">{contactName(o.customer)}</InfoRow>}
            <InfoRow label="التليفون"><a dir="ltr" href={`tel:${o.customer.phone}`}>{o.customer.phone}</a></InfoRow>
          </Card>
          <Card title="الماكينة">
            <InfoRow label="الموديل"><Link className="text-primary" to={`/machines/${o.machine.id}`}>{o.machine.brand} {o.machine.model}</Link></InfoRow>
            <InfoRow label="رقم الشاسيه"><span dir="ltr">{o.machine.serialNumber || '—'}</span></InfoRow>
            <InfoRow label="النوع">{ownershipLabel[o.machine.ownership]}</InfoRow>
            {o.machine.ownership === 'WARRANTY' && o.machine.warrantyEnd && <InfoRow label="نهاية الضمان">{date(o.machine.warrantyEnd)}</InfoRow>}
          </Card>
        </div>
      </div>

      <AcceptModal open={modal === 'accept'} onClose={() => setModal(null)} order={o} />
      <ReasonModal open={modal === 'reject'} onClose={() => setModal(null)} title="رفض الطلب" confirmText="رفض" danger
        intro={deposits.some((d) => d.status === 'APPROVED') ? <p className="text-sm text-warning">على الطلب عربون مؤكَّد، افتكر ترده للعميل من جدول العربون.</p> : undefined}
        onConfirm={(reason) => api(`/workshop/${id}/reject`, { body: { reason } })} />
      <ReasonModal open={modal === 'cancel'} onClose={() => setModal(null)} title="إلغاء الطلب" confirmText="إلغاء الطلب" danger
        intro={<p className="text-sm text-ink-secondary">لو الطلب عليه فاتورة، الغي الفاتورة الأول. ولو فيه عربون مؤكَّد، رده من جدول العربون.</p>}
        onConfirm={(reason) => api(`/workshop/${id}/cancel`, { body: { reason } })} />
      <ReasonModal open={modal === 'note'} onClose={() => setModal(null)} title="إضافة ملاحظة" label="الملاحظة" confirmText="حفظ"
        intro={<p className="text-sm text-ink-secondary">الملاحظة بتوصل للعميل كإشعار.</p>}
        onConfirm={(note) => api(`/workshop/${id}/notes`, { body: { note } })} />
      <DepositModal open={modal === 'deposit'} onClose={() => setModal(null)} orderId={o.id} />
      <EditModal open={modal === 'edit'} onClose={() => setModal(null)} order={o} />
      <WorkshopInvoiceModal open={modal === 'invoice'} onClose={() => setModal(null)} order={o} depositBalance={depositBalance} />
    </>
  );
}

/** أزرار مراجعة العربون: تأكيد / رفض للي مستني، ورد الباقي للمؤكَّد */
export function DepositReview({ deposit: d }: { deposit: Deposit }) {
  const [rejecting, setRejecting] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const confirm = useConfirm();
  const approve = useAction(() => api(`/workshop/deposits/${d.id}/approve`, { method: 'POST' }), 'تم تأكيد العربون وإبلاغ العميل');
  const left = n(d.amount) - n(d.appliedAmount);
  return (
    <div className="flex justify-end gap-1">
      {d.status === 'PENDING' && (
        <>
          <Button size="sm" variant="success" loading={approve.isPending} onClick={async () => {
            if (await confirm({ title: `تأكيد عربون ${money(d.amount)}؟`, body: 'اتأكد إن المبلغ وصل فعلاً (راجع صورة الإيصال). هيتخصم من فاتورة الطلب.', confirmText: 'تأكيد' })) approve.mutate(undefined);
          }}>تأكيد</Button>
          <Button size="sm" variant="ghost" className="text-danger" onClick={() => setRejecting(true)}>رفض</Button>
        </>
      )}
      {d.status === 'APPROVED' && left > 0 && <Button size="sm" variant="ghost" onClick={() => setRefunding(true)}>رد {money(left)}</Button>}
      <ReasonModal open={rejecting} onClose={() => setRejecting(false)} title="رفض العربون" confirmText="رفض" danger
        intro={<p className="text-sm text-ink-secondary">العميل هيوصله إشعار بالسبب.</p>}
        onConfirm={(reason) => api(`/workshop/deposits/${d.id}/reject`, { body: { reason } })} />
      <ReasonModal open={refunding} onClose={() => setRefunding(false)} title={`رد ${money(left)} للعميل`} confirmText="تسجيل الرد" danger
        intro={<p className="text-sm text-ink-secondary">سجّل ده بعد ما ترجّع الفلوس للعميل فعلاً. اللي اتخصم من فواتير مش هيترد هنا.</p>}
        onConfirm={(reason) => api(`/workshop/deposits/${d.id}/refund`, { body: { reason } })} />
    </div>
  );
}

function AcceptModal({ open, onClose, order }: { open: boolean; onClose: () => void; order: WorkshopOrder }) {
  const { data: locations } = useApi<ServiceLocation[]>(open ? '/service-locations' : null);
  const [f, setF] = useState({ locationId: '', estimatedCost: '', note: '' });
  useEffect(() => { if (open) setF({ locationId: String(order.location.id), estimatedCost: order.estimatedCost ? String(n(order.estimatedCost)) : '', note: '' }); }, [open, order]);
  const accept = useAction((body: object) => api(`/workshop/${order.id}/accept`, { body }), 'تم قبول الطلب وإبلاغ العميل');
  return (
    <Modal open={open} onClose={onClose} title={`قبول طلب #${order.id}`}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        accept.mutate({ locationId: Number(f.locationId), estimatedCost: f.estimatedCost ? Number(f.estimatedCost) : undefined, note: f.note || undefined }, { onSuccess: onClose });
      }}>
        <Field label="مكان التسليم" hint="تقدر تغيّره لو المكان اللي العميل اختاره مش مناسب">
          <select className="input" value={f.locationId} onChange={(e) => setF({ ...f, locationId: e.target.value })}>
            {!locations?.some((l) => l.id === order.location.id) && <option value={order.location.id}>{order.location.name}</option>}
            {locations?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </Field>
        <Field label="التكلفة المتوقعة (اختياري)" hint="بتظهر للعميل عشان يعرف هيدفع عربون قد إيه"><input className="input" type="number" min={0} value={f.estimatedCost} onChange={(e) => setF({ ...f, estimatedCost: e.target.value })} /></Field>
        <Field label="رسالة للعميل (اختياري)"><input className="input" placeholder="مثلاً: هات معاك كابل الباور" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <ErrorBox error={accept.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>رجوع</Button>
          <Button type="submit" variant="success" loading={accept.isPending}>قبول</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function EditModal({ open, onClose, order }: { open: boolean; onClose: () => void; order: WorkshopOrder }) {
  const { data: locations } = useApi<ServiceLocation[]>(open ? '/service-locations' : null);
  const { data: techs } = useApi<User[]>(open ? '/technicians' : null);
  const [f, setF] = useState({ description: '', accessories: '', estimatedCost: '', technicianId: '', locationId: '' });
  useEffect(() => {
    if (open) setF({
      description: order.description, accessories: order.accessories ?? '', estimatedCost: order.estimatedCost != null ? String(n(order.estimatedCost)) : '',
      technicianId: order.technician ? String(order.technician.id) : '', locationId: String(order.location.id),
    });
  }, [open, order]);
  const save = useAction((body: object) => api(`/workshop/${order.id}`, { method: 'PATCH', body }), 'تم الحفظ');
  const set = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value }) });
  return (
    <Modal open={open} onClose={onClose} title="تعديل الطلب">
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        save.mutate({
          description: f.description, accessories: f.accessories, locationId: Number(f.locationId),
          estimatedCost: f.estimatedCost === '' ? null : Number(f.estimatedCost),
          technicianId: f.technicianId ? Number(f.technicianId) : null,
        }, { onSuccess: onClose });
      }}>
        <Field label="المشكلة"><textarea className="input" rows={3} required minLength={2} {...set('description')} /></Field>
        <Field label="الحاجات اللي اتسلمت معاها"><input className="input" {...set('accessories')} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="مكان الصيانة">
            <select className="input" {...set('locationId')}>
              {!locations?.some((l) => l.id === order.location.id) && <option value={order.location.id}>{order.location.name}</option>}
              {locations?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </Field>
          <Field label="التكلفة المتوقعة"><input className="input" type="number" min={0} {...set('estimatedCost')} /></Field>
        </div>
        <Field label="الفني المسؤول" hint="الفني بيوصله إشعار ويشوف الطلب في تطبيقه">
          <select className="input" {...set('technicianId')}>
            <option value="">بدون</option>
            {techs?.filter((t) => t.active || t.id === order.technician?.id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
        <ErrorBox error={save.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={save.isPending}>حفظ</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

/** المدير بيسجّل عربون استلمه بنفسه: بيتأكد على طول */
function DepositModal({ open, onClose, orderId }: { open: boolean; onClose: () => void; orderId: number }) {
  const [f, setF] = useState({ amount: '', method: 'CASH' as PaymentMethod, receiptUrl: '', note: '' });
  useEffect(() => { if (open) setF({ amount: '', method: 'CASH', receiptUrl: '', note: '' }); }, [open]);
  const save = useAction((body: object) => api(`/workshop/${orderId}/deposits`, { body }), 'تم تسجيل العربون');
  return (
    <Modal open={open} onClose={onClose} title="تسجيل عربون">
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ amount: Number(f.amount), method: f.method, receiptUrl: f.receiptUrl || undefined, note: f.note || undefined }, { onSuccess: onClose });
      }}>
        <p className="text-sm text-ink-secondary">العربون اللي بتسجّله هنا بيتأكد على طول، ولو فيه فاتورة مفتوحة بيتخصم منها.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="المبلغ *"><input className="input" type="number" min={1} step="0.01" required autoFocus value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="طريقة الدفع">
            <select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value as PaymentMethod })}>
              {Object.entries(paymentMethodLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </div>
        <Field label="ملاحظة"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <Field label="صورة الإيصال (اختياري)"><ImageUpload value={f.receiptUrl} onChange={(u) => setF({ ...f, receiptUrl: u })} /></Field>
        <ErrorBox error={save.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={save.isPending}>تسجيل</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

interface Line { itemId?: number; description: string; qty: number; unitPrice: number; covered: boolean; max?: number }

/** فاتورة الصيانة الداخلية: الأصناف من المخزن الرئيسي، والعربون المؤكَّد بيتخصم تلقائي */
function WorkshopInvoiceModal({ open, onClose, order, depositBalance }: { open: boolean; onClose: () => void; order: WorkshopOrder; depositBalance: number }) {
  const { data: items } = useApi<Item[]>(open ? '/items' : null);
  const covered = order.machine.ownership === 'WARRANTY' && !!order.machine.warrantyEnd && new Date(order.machine.warrantyEnd) >= new Date();
  const [lines, setLines] = useState<Line[]>([]);
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState('');
  const [collect, setCollect] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [tried, setTried] = useState(false);
  useEffect(() => { if (open) { setLines([]); setDiscount(0); setNotes(''); setCollect(false); setMethod('CASH'); setTried(false); } }, [open]);
  const create = useAction((body: object) => api(`/workshop/${order.id}/invoice`, { body }), 'تم إنشاء الفاتورة');
  const total = useMemo(() => lines.reduce((s, l) => s + (l.covered ? 0 : l.qty * l.unitPrice), 0) - discount, [lines, discount]);
  const fromDeposit = Math.min(Math.max(0, total), depositBalance);
  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const over = lines.find((l) => l.max != null && l.qty > l.max);

  return (
    <Modal open={open} onClose={onClose} title={`فاتورة طلب #${order.id}`} wide>
      <div className="space-y-3">
        {covered && <div className="rounded-lg bg-brand-ice px-3 py-2 text-sm text-primary">الماكينة في الضمان: البنود مجانية افتراضياً.</div>}
        <div className="flex flex-wrap gap-2">
          <select className="input max-w-xs" value="" onChange={(e) => {
            const it = items?.find((x) => x.id === Number(e.target.value));
            if (it) setLines((ls) => [...ls, { itemId: it.id, description: it.name, qty: 1, unitPrice: n(it.price), covered, max: it.warehouseQty }]);
          }}>
            <option value="">+ صنف من المخزن</option>
            {items?.filter((x) => x.active && x.warehouseQty > 0).map((x) => <option key={x.id} value={x.id}>{x.name} (متاح {x.warehouseQty})</option>)}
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
                    <td><input className="input w-20" type="number" min={1} max={l.max} value={l.qty} onChange={(e) => update(i, { qty: Math.max(1, Number(e.target.value)) })} /></td>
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
        <div className="space-y-1 rounded-lg bg-canvas-soft px-3 py-2 text-sm">
          <div className="flex justify-between"><span className="text-ink-mute">الإجمالي</span><b>{money(Math.max(0, total))}</b></div>
          {fromDeposit > 0 && <div className="flex justify-between text-primary"><span>يتخصم من العربون</span><span>− {money(fromDeposit)}</span></div>}
          <div className="flex justify-between text-base"><span>الباقي على العميل</span><b>{money(Math.max(0, total - fromDeposit))}</b></div>
        </div>
        {total - fromDeposit > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={collect} onChange={(e) => setCollect(e.target.checked)} /> العميل دفع الباقي دلوقتي</label>
            {collect && (
              <select className="input max-w-xs" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                {Object.entries(paymentMethodLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            )}
          </div>
        )}
        {tried && lines.length === 0 && <div className="text-sm font-medium text-danger">ضيف بند واحد على الأقل</div>}
        {over && <div className="text-sm font-medium text-danger">الكمية من "{over.description}" أكبر من المتاح في المخزن ({over.max})</div>}
        {total < 0 && <div className="text-sm font-medium text-danger">الخصم أكبر من قيمة البنود</div>}
        <ErrorBox error={create.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button loading={create.isPending} onClick={() => {
            setTried(true);
            if (!lines.length || lines.some((l) => !l.description.trim()) || total < 0 || over) return;
            create.mutate({
              lines: lines.map((l) => ({ itemId: l.itemId, description: l.description, qty: l.qty, unitPrice: l.unitPrice, covered: l.covered })),
              discount, notes: notes || undefined,
              collectNow: collect && total - fromDeposit > 0, method: collect ? method : undefined,
            }, { onSuccess: onClose });
          }}>حفظ الفاتورة</Button>
        </ModalActions>
      </div>
    </Modal>
  );
}
