import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Button, Card, Combo, Empty, ErrorBox, Field, ImageUpload, Loading, Modal, ModalActions, PageHeader, Pagination, Thumb, DateInput } from '../components/ui';
import { api } from '../lib/api';
import { customerName, date, dateTime, money } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { depositStatusLabel, depositStatusTone, paymentMethodLabel, workshopStatusLabel, workshopStatusTone } from '../lib/labels';
import { rowClick } from '../lib/rowClick';
import type { Deposit, DepositStatus, Machine, Paged, ServiceLocation, User, WorkshopOrder, WorkshopStatus } from '../lib/types';
import { DepositReview } from './WorkshopDetail';

type WorkshopPage = Paged<WorkshopOrder> & { counts: Partial<Record<WorkshopStatus, number>> };

const OPEN: WorkshopStatus[] = ['REQUESTED', 'ACCEPTED', 'RECEIVED', 'IN_REPAIR', 'READY'];

export default function Workshop() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'deposits' ? 'deposits' : 'orders';
  const setTab = (t: string) => { const p = new URLSearchParams(); if (t === 'deposits') p.set('tab', t); setParams(p); };
  const [creating, setCreating] = useState(false);
  const { data: pending } = useApi<Paged<Deposit>>('/workshop/deposits', { status: 'PENDING', pageSize: 1 }, { refetchInterval: 30000 });

  return (
    <>
      <PageHeader
        title="الصيانة الداخلية"
        subtitle="الماكينات اللي العميل بيسلّمها في أماكن الصيانة (المعارض ومركز الخدمة)"
        actions={<Button onClick={() => setCreating(true)}>+ استلام ماكينة</Button>}
      />
      <div className="mb-4 flex gap-1 border-b border-hairline">
        {[
          { k: 'orders', label: 'الطلبات' },
          { k: 'deposits', label: 'العربون', badge: pending?.total },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2 text-sm font-medium ${tab === t.k ? 'border-primary text-primary' : 'border-transparent text-ink-secondary hover:text-ink'}`}
          >
            {t.label}
            {!!t.badge && <span className="num min-w-5 rounded-md bg-[#fcecee] px-1.5 text-center text-xs font-semibold text-danger">{t.badge}</span>}
          </button>
        ))}
      </div>
      {tab === 'orders' ? <Orders /> : <Deposits />}
      <NewWorkshopModal open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function Orders() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const status = params.get('status') ?? '';
  const scope = params.get('scope') ?? (status ? '' : 'open');
  const locationId = params.get('locationId') ?? '';
  const { data: locations } = useApi<ServiceLocation[]>('/service-locations', { all: 'true' });
  const { data, isLoading } = useApi<WorkshopPage>('/workshop', { status, scope, locationId, search, page }, { refetchInterval: 30000 });
  useEffect(() => setPage(1), [status, scope, locationId, search]);
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v); else p.delete(k);
    if (k === 'status') { p.delete('scope'); if (!v) p.set('scope', 'all'); }
    setParams(p);
  };
  const counts = data?.counts ?? {};

  return (
    <Card>
      <div className="mb-4 flex flex-wrap gap-2">
        {OPEN.map((s) => (
          <button
            key={s}
            onClick={() => set('status', status === s ? '' : s)}
            className={`flex items-center gap-2 rounded-full border px-3 py-1 text-sm ${status === s ? 'border-primary bg-brand-ice text-primary' : 'border-hairline text-ink-secondary hover:bg-canvas-soft'}`}
          >
            {workshopStatusLabel[s]} <span className="num font-semibold">{counts[s] ?? 0}</span>
          </button>
        ))}
      </div>
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <input className="input lg:col-span-2" placeholder="بحث: رقم الطلب، العميل، التليفون، الشاسيه" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input" value={status || (scope ? `scope:${scope}` : '')} onChange={(e) => {
          const v = e.target.value;
          const p = new URLSearchParams(params);
          p.delete('status'); p.delete('scope');
          if (v.startsWith('scope:')) p.set('scope', v.slice(6)); else if (v) p.set('status', v);
          setParams(p);
        }}>
          <option value="scope:open">كل المفتوحة</option>
          <option value="scope:all">الكل</option>
          {(Object.keys(workshopStatusLabel) as WorkshopStatus[]).map((s) => <option key={s} value={s}>{workshopStatusLabel[s]}</option>)}
        </select>
        <select className="input" value={locationId} onChange={(e) => set('locationId', e.target.value)}>
          <option value="">كل الأماكن</option>
          {locations?.map((l) => <option key={l.id} value={l.id}>{l.name}{!l.active ? ' (مقفول)' : ''}</option>)}
        </select>
      </div>
      {isLoading ? <Loading /> : !data?.items.length ? <Empty>لا توجد طلبات</Empty> : (
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>#</th><th>العميل</th><th>الماكينة</th><th>العطل</th><th>المكان</th><th>العربون</th><th>الحالة</th><th>آخر تحديث</th></tr></thead>
            <tbody>
              {data.items.map((o) => {
                const paid = (o.deposits ?? []).filter((d) => d.status === 'APPROVED').reduce((s, d) => s + Number(d.amount), 0);
                const waiting = (o.deposits ?? []).filter((d) => d.status === 'PENDING').length;
                return (
                  <tr key={o.id} className="cursor-pointer" onClick={(e) => rowClick(e, () => nav(`/workshop/${o.id}`))}>
                    <td><Link className="font-semibold text-primary" to={`/workshop/${o.id}`}>#{o.id}</Link></td>
                    <td><div>{customerName(o.customer)}</div><div className="text-xs text-ink-mute" dir="ltr">{o.customer.phone}</div></td>
                    <td><div>{o.machine.brand} {o.machine.model}</div><div className="text-xs text-ink-mute" dir="ltr">{o.machine.serialNumber ?? ''}</div></td>
                    <td className="max-w-xs whitespace-pre-wrap text-sm text-ink-secondary">{o.description || <span className="text-ink-mute">—</span>}</td>
                    <td>{o.location.name}{o.status === 'ACCEPTED' && o.dropOffAt && <div className="text-xs text-ink-mute">هيسلّم {date(o.dropOffAt)}</div>}</td>
                    <td className="text-sm">{paid ? money(paid) : <span className="text-ink-mute">—</span>} {waiting > 0 && <Badge tone="amber">{waiting} للمراجعة</Badge>}</td>
                    <td><Badge tone={workshopStatusTone[o.status]}>{workshopStatusLabel[o.status]}</Badge></td>
                    <td className="whitespace-nowrap text-xs text-ink-mute">{dateTime(o.updatedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination page={data.page} pages={data.pages} onChange={setPage} />}
    </Card>
  );
}

function Deposits() {
  const [status, setStatus] = useState<DepositStatus | ''>('PENDING');
  const [page, setPage] = useState(1);
  const { data, isLoading } = useApi<Paged<Deposit>>('/workshop/deposits', { status, page }, { refetchInterval: 30000 });
  useEffect(() => setPage(1), [status]);
  return (
    <Card>
      <div className="mb-4 flex flex-wrap gap-2">
        <select className="input max-w-xs" value={status} onChange={(e) => setStatus(e.target.value as DepositStatus | '')}>
          <option value="">كل العربون</option>
          {(Object.keys(depositStatusLabel) as DepositStatus[]).map((s) => <option key={s} value={s}>{depositStatusLabel[s]}</option>)}
        </select>
      </div>
      {isLoading ? <Loading /> : !data?.items.length ? <Empty>{status === 'PENDING' ? 'مفيش عربون مستني مراجعة' : 'لا يوجد'}</Empty> : (
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>الطلب</th><th>العميل</th><th>المبلغ</th><th>الطريقة</th><th>الإيصال</th><th>الحالة</th><th>التاريخ</th><th /></tr></thead>
            <tbody>
              {data.items.map((d) => (
                <tr key={d.id}>
                  <td><Link className="font-semibold text-primary" to={`/workshop/${d.orderId}`}>#{d.orderId}</Link><div className="text-xs text-ink-mute">{d.order?.location.name}</div></td>
                  <td><div>{customerName(d.customer)}</div><div className="text-xs text-ink-mute" dir="ltr">{d.customer?.phone}</div></td>
                  <td className="font-semibold">{money(d.amount)}</td>
                  <td>{paymentMethodLabel[d.method]}</td>
                  <td>{d.receiptUrl ? <Thumb src={d.receiptUrl} /> : <span className="text-ink-mute">—</span>}</td>
                  <td><Badge tone={depositStatusTone[d.status]}>{depositStatusLabel[d.status]}</Badge></td>
                  <td className="whitespace-nowrap text-xs text-ink-mute">{dateTime(d.createdAt)}</td>
                  <td><DepositReview deposit={d} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination page={data.page} pages={data.pages} onChange={setPage} />}
    </Card>
  );
}

/** المدير بيسجّل ماكينة استلمها في المعرض (أو طلب لسه هيتسلّم) */
function NewWorkshopModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const [custQ, setCustQ] = useState('');
  const [search, setSearch] = useState('');
  const [cust, setCust] = useState<User | null>(null);
  const [f, setF] = useState({ machineId: '', locationId: '', description: '', accessories: '', technicianId: '', estimatedCost: '', status: 'RECEIVED', dropOffAt: '', image: '' });
  const [tried, setTried] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSearch(custQ.trim()), 300); return () => clearTimeout(t); }, [custQ]);
  useEffect(() => {
    if (!open) return;
    setCust(null); setCustQ(''); setTried(false);
    setF({ machineId: '', locationId: '', description: '', accessories: '', technicianId: '', estimatedCost: '', status: 'RECEIVED', dropOffAt: '', image: '' });
  }, [open]);
  const { data: customers } = useApi<Paged<User>>(open && !cust && search.length >= 2 ? '/customers' : null, { search, pageSize: 6 });
  const { data: machines } = useApi<Paged<Machine>>(open && cust ? '/machines' : null, { customerId: cust?.id, pageSize: 50 });
  const { data: locations } = useApi<ServiceLocation[]>(open ? '/service-locations' : null);
  const { data: techs } = useApi<User[]>(open ? '/technicians' : null);
  useEffect(() => {
    if (locations?.length === 1 && !f.locationId) setF((x) => ({ ...x, locationId: String(locations[0].id) }));
  }, [locations]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = machines?.items.filter((m) => m.status === 'ACTIVE') ?? [];
  const save = useAction((body: object) => api<WorkshopOrder>('/workshop/admin', { body }), 'تم تسجيل الطلب');
  const errors = {
    cust: !cust ? 'اختار العميل' : null,
    machine: !f.machineId ? 'اختار الماكينة' : null,
    location: !f.locationId ? 'اختار مكان الصيانة' : null,
    description: f.description.trim().length < 2 ? 'اكتب المشكلة' : null,
  };
  const err = (k: keyof typeof errors) => (tried ? errors[k] : null);
  const set = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value }) });

  return (
    <Modal open={open} onClose={onClose} title="استلام ماكينة للصيانة الداخلية" wide>
      <form className="space-y-3" noValidate onSubmit={(e) => {
        e.preventDefault();
        if (Object.values(errors).some(Boolean)) { setTried(true); return; }
        save.mutate({
          customerId: cust!.id, machineId: Number(f.machineId), locationId: Number(f.locationId), description: f.description,
          status: f.status, accessories: f.accessories || undefined, technicianId: f.technicianId ? Number(f.technicianId) : undefined,
          estimatedCost: f.estimatedCost ? Number(f.estimatedCost) : undefined, images: f.image ? [f.image] : undefined,
          dropOffAt: f.status === 'ACCEPTED' && f.dropOffAt ? f.dropOffAt : undefined,
        }, { onSuccess: (o: any) => { onClose(); nav(`/workshop/${o.id}`); } });
      }}>
        {cust ? (
          <div className="flex items-center justify-between rounded-lg bg-brand-ice px-3 py-2 text-sm">
            <span>العميل: <b>{cust.name}</b> <span className="num text-ink-mute" dir="ltr">{cust.phone}</span></span>
            <Button type="button" size="sm" variant="secondary" onClick={() => { setCust(null); setF({ ...f, machineId: '' }); }}>تغيير</Button>
          </div>
        ) : (
          <Field label="العميل *" error={err('cust')} hint="ابحث بالاسم أو التليفون. عميل جديد؟ ضيفه من صفحة العملاء الأول">
            <Combo
              autoFocus value={custQ} onChange={setCustQ}
              items={search === custQ.trim() ? customers?.items : undefined}
              loading={search !== custQ.trim()}
              onPick={(c) => setCust(c)} getKey={(c) => c.id}
              empty="مفيش عميل بالبيانات دي"
              renderItem={(c) => <div className="text-sm text-ink">{c.name} <span className="num text-xs text-ink-mute" dir="ltr">{c.phone}</span></div>}
            />
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="الماكينة *" error={err('machine')} hint={cust && machines && !active.length ? 'العميل ملوش ماكينات مفعّلة. ضيف الماكينة من صفحة العميل الأول' : undefined}>
            <select className="input" disabled={!cust} {...set('machineId')}>
              <option value="">{cust ? 'اختار الماكينة...' : 'اختار العميل الأول'}</option>
              {active.map((m) => <option key={m.id} value={m.id}>{m.brand} {m.model}{m.serialNumber ? ` (${m.serialNumber})` : ''}</option>)}
            </select>
          </Field>
          <Field label="مكان الصيانة *" error={err('location')} hint={locations && !locations.length ? <>مفيش أماكن مفعّلة. ضيفها من <Link className="underline" to="/settings">الإعدادات</Link></> : undefined}>
            <select className="input" {...set('locationId')}>
              <option value="">اختار المكان...</option>
              {locations?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="المشكلة *" error={err('description')}><textarea className="input" rows={2} {...set('description')} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="الحالة">
            <select className="input" {...set('status')}>
              <option value="RECEIVED">الماكينة اتسلمت دلوقتي</option>
              <option value="ACCEPTED">لسه العميل هيسلّمها</option>
            </select>
          </Field>
          {f.status === 'ACCEPTED'
            ? <Field label="معاد التسليم المتوقع"><DateInput value={f.dropOffAt} onChange={(v) => setF({ ...f, dropOffAt: v })} /></Field>
            : <Field label="الحاجات اللي اتسلمت معاها" hint="مثلاً: كابل باور، درج ورق"><input className="input" {...set('accessories')} /></Field>}
          <Field label="الفني المسؤول (اختياري)">
            <select className="input" {...set('technicianId')}>
              <option value="">بدون</option>
              {techs?.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          <Field label="التكلفة المتوقعة (اختياري)"><input type="number" min={0} className="input" {...set('estimatedCost')} /></Field>
        </div>
        <Field label="صورة الماكينة (اختياري)"><ImageUpload value={f.image} onChange={(u) => setF({ ...f, image: u })} /></Field>
        <ErrorBox error={save.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={save.isPending}>تسجيل</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
