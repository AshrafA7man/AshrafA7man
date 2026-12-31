import { Download, Printer, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { downloadCsv } from '../lib/csv';
import { customerName, date, dateTime, isoDate, money, num } from '../lib/format';
import { GroupedBarChart, HBarList, InlineBar } from '../components/charts';
import { Badge, Button, Card, Combo, DateInput, Empty, Loading, PageHeader, StatCard } from '../components/ui';
import { useApi } from '../lib/hooks';
import { machineKindLabel, machineStatusLabel, ownershipLabel, paymentMethodLabel, roleLabel, ticketStatusLabel, ticketStatusTone, ticketTypeLabel, workshopStatusLabel, workshopStatusTone } from '../lib/labels';
import type { Machine, Paged, TicketStatus, User, WorkshopStatus } from '../lib/types';

const shortDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' });
const hours = (h: number | null) => (h === null ? '—' : h < 24 ? `${num(h)} ساعة` : `${num(Math.round((h / 24) * 10) / 10)} يوم`);
const monthLabel = (ym: string) => new Date(`${ym}-15T12:00:00`).toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' });

const TABS: [string, string][] = [
  ['tickets', 'البلاغات'], ['technicians', 'الفنيين'], ['customers', 'العملاء'], ['machines', 'الماكينات'],
  ['workshop', 'الصيانة الداخلية'], ['items', 'الأصناف'], ['cash', 'النقدية'], ['finance', 'المالية'], ['stock', 'قيمة المخزون'],
];

// ===== حالة الفلاتر المشتركة (مخزّنة في رابط الصفحة) =====
type FilterKey = 'date' | 'customer' | 'technician' | 'supervisor' | 'tsupervisor' | 'machine' | 'item' | 'status' | 'source';
function useReportState() {
  const [params, setParams] = useSearchParams();
  const now = new Date();
  const from = params.get('from') || isoDate(new Date(now.getFullYear(), now.getMonth(), 1).toISOString());
  const to = params.get('to') || isoDate(now.toISOString());
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p); };
  const setDates = (f: string, t: string) => { const p = new URLSearchParams(params); p.set('from', f); p.set('to', t); setParams(p); };
  return {
    from, to, setDates, set,
    customerId: params.get('customerId') || '',
    technicianId: params.get('technicianId') || '',
    machineId: params.get('machineId') || '',
    itemId: params.get('itemId') || '',
    status: params.get('status') || '',
    source: params.get('source') || '',
    supervisor: params.get('supervisor') || '',
  };
}
type ReportState = ReturnType<typeof useReportState>;

// ===== شريط الفلاتر الموحّد (فترة + فلاتر حسب التقرير + تصدير/طباعة) =====
function ReportBar({ st, show, onExport, canExport = true }: { st: ReportState; show: FilterKey[]; onExport?: () => void; canExport?: boolean }) {
  const now = new Date();
  const presets: [string, () => [Date, Date]][] = [
    ['النهارده', () => [now, now]],
    ['آخر 7 أيام', () => [new Date(Date.now() - 6 * 86400000), now]],
    ['الشهر ده', () => [new Date(now.getFullYear(), now.getMonth(), 1), now]],
    ['الشهر اللي فات', () => [new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 0)]],
    ['آخر 3 شهور', () => [new Date(now.getFullYear(), now.getMonth() - 2, 1), now]],
    ['السنة دي', () => [new Date(now.getFullYear(), 0, 1), now]],
  ];
  const has = (k: FilterKey) => show.includes(k);
  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3">
        {has('date') && <>
          <label className="block"><span className="label">من</span><DateInput value={st.from} max={st.to} onChange={(v) => st.setDates(v, st.to)} className="w-36" /></label>
          <label className="block"><span className="label">إلى</span><DateInput value={st.to} min={st.from} onChange={(v) => st.setDates(st.from, v)} className="w-36" /></label>
          <div className="no-print flex flex-wrap gap-1">
            {presets.map(([l, f]) => (
              <button key={l} onClick={() => { const [a, b] = f(); st.setDates(isoDate(a.toISOString()), isoDate(b.toISOString())); }}
                className="rounded-full border border-hairline px-3 py-1 text-xs text-ink-secondary hover:bg-canvas-soft">{l}</button>
            ))}
          </div>
        </>}
        {has('customer') && <div className="no-print w-56"><span className="label">العميل</span><CustomerFilter value={st.customerId} onChange={(v) => st.set('customerId', v)} /></div>}
        {(has('technician') || has('supervisor')) && <div className="no-print w-48"><span className="label">{has('supervisor') ? 'الفني / المدير' : 'الفني'}</span><TechSelect value={st.technicianId} onChange={(v) => st.set('technicianId', v)} withSupervisors={has('supervisor')} /></div>}
        {has('source') && <div className="no-print w-40"><span className="label">منشأ البلاغ</span>
          <select className="input" value={st.source} onChange={(e) => st.set('source', e.target.value)}>
            <option value="">كل المصادر</option>
            {['CUSTOMER', 'ADMIN', 'TECHNICIAN', 'SUPERVISOR'].map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
          </select>
        </div>}
        {has('tsupervisor') && <div className="no-print w-48"><span className="label">مدير الفنيين</span><SupervisorSelect value={st.supervisor} onChange={(v) => st.set('supervisor', v)} /></div>}
        {has('status') && <div className="no-print w-44"><span className="label">حالة البلاغ</span>
          <select className="input" value={st.status} onChange={(e) => st.set('status', e.target.value)}>
            <option value="">كل الحالات</option>
            {(Object.keys(ticketStatusLabel) as TicketStatus[]).map((s) => <option key={s} value={s}>{ticketStatusLabel[s]}</option>)}
          </select>
        </div>}
        {has('machine') && <div className="no-print w-56"><span className="label">الماكينة</span><MachineFilter value={st.machineId} onChange={(v) => st.set('machineId', v)} /></div>}
        {has('item') && <div className="no-print w-56"><span className="label">الصنف</span><ItemFilter value={st.itemId} onChange={(v) => st.set('itemId', v)} /></div>}
        <div className="no-print mr-auto flex gap-2">
          {onExport && <Button variant="secondary" onClick={onExport} disabled={!canExport}><Download size={15} /> تصدير Excel</Button>}
          <Button variant="secondary" onClick={() => window.print()} disabled={!canExport}><Printer size={15} /> طباعة / PDF</Button>
        </div>
      </div>
    </Card>
  );
}

// ===== عناصر الفلاتر =====
function Chip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-brand-ice px-3 py-2 text-sm">
      <span className="truncate">{label}</span>
      <button type="button" onClick={onClear} className="shrink-0 text-ink-mute hover:text-danger" title="مسح"><X size={15} /></button>
    </div>
  );
}

function TechSelect({ value, onChange, withSupervisors }: { value: string; onChange: (v: string) => void; withSupervisors?: boolean }) {
  const { data: techs } = useApi<User[]>('/technicians');
  const { data: sups } = useApi<User[]>(withSupervisors ? '/technicians' : null, { role: 'SUPERVISOR' });
  const list = [...(techs ?? []), ...(withSupervisors ? (sups ?? []) : [])];
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">الكل</option>
      {list.map((t) => <option key={t.id} value={t.id}>{t.name}{withSupervisors && (t as any).role === 'SUPERVISOR' ? ' (مدير)' : ''}</option>)}
    </select>
  );
}

// فلتر مدير الفنيين المسؤول عن البلاغ
function SupervisorSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data: sups } = useApi<User[]>('/technicians', { role: 'SUPERVISOR' });
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">كل المديرين</option>
      <option value="any">أي مدير (بلاغات المديرين)</option>
      <option value="none">من غير مدير</option>
      {(sups ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}

function CustomerFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [q, setQ] = useState('');
  const { data } = useApi<Paged<User>>(!value && q.trim().length >= 2 ? '/customers' : null, { search: q, pageSize: 8 });
  const { data: sel } = useApi<User>(value ? `/customers/${value}` : null);
  if (value) return <Chip label={sel ? customerName(sel) : `#${value}`} onClear={() => onChange('')} />;
  return (
    <Combo value={q} onChange={setQ} items={q.trim().length >= 2 ? data?.items : undefined} onPick={(c) => { onChange(String(c.id)); setQ(''); }}
      getKey={(c) => c.id} placeholder="ابحث باسم العميل أو الجهة" empty="مفيش عميل"
      renderItem={(c) => <div className="text-sm">{customerName(c)} <span className="num text-xs text-ink-mute" dir="ltr">{c.phone}</span></div>} />
  );
}

function MachineFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [q, setQ] = useState('');
  const { data } = useApi<Paged<Machine>>(!value && q.trim().length >= 2 ? '/machines' : null, { search: q, pageSize: 8 });
  const { data: sel } = useApi<Machine>(value ? `/machines/${value}` : null);
  if (value) return <Chip label={sel ? `${sel.model} ${sel.serialNumber ?? ''}`.trim() : `#${value}`} onClear={() => onChange('')} />;
  return (
    <Combo value={q} onChange={setQ} items={q.trim().length >= 2 ? data?.items : undefined} onPick={(m) => { onChange(String(m.id)); setQ(''); }}
      getKey={(m) => m.id} placeholder="ابحث بالموديل أو الشاسيه" empty="مفيش ماكينة"
      renderItem={(m) => <div className="text-sm">{m.model} <span className="num text-xs text-ink-mute" dir="ltr">{m.serialNumber}</span></div>} />
  );
}

interface ItemBrief { id: number; name: string; unit?: string; sku?: string | null }
function ItemFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [q, setQ] = useState('');
  const { data } = useApi<Paged<ItemBrief>>(!value && q.trim().length >= 2 ? '/items' : null, { search: q, pageSize: 8 });
  const { data: sel } = useApi<ItemBrief>(value ? `/items/${value}` : null);
  if (value) return <Chip label={sel ? sel.name : `#${value}`} onClear={() => onChange('')} />;
  return (
    <Combo value={q} onChange={setQ} items={q.trim().length >= 2 ? data?.items : undefined} onPick={(i) => { onChange(String(i.id)); setQ(''); }}
      getKey={(i) => i.id} placeholder="ابحث باسم الصنف" empty="مفيش صنف"
      renderItem={(i) => <div className="text-sm">{i.name}</div>} />
  );
}

const CustomerCell = ({ c }: { c: { id: number; name: string; companyName?: string | null; address?: string | null } }) => (
  <>
    <Link className="text-primary" to={`/customers/${c.id}`}>{customerName(c)}</Link>
    {c.address && <div className="text-xs text-ink-mute">{c.address}</div>}
  </>
);

// ===== الصفحة =====
export default function Reports() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'tickets';
  const st = useReportState();
  const setTab = (k: string) => { const p = new URLSearchParams(params); p.set('tab', k); setParams(p); };
  return (
    <>
      <PageHeader title="التقارير" subtitle="أداء الفنيين وحركة البلاغات والأرقام المالية وحركة المخزون والنقدية" />
      <div className="no-print mb-5 flex gap-1 overflow-x-auto border-b border-hairline">
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? 'border-brand text-ink' : 'border-transparent text-ink-mute hover:text-ink'}`}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'tickets' ? <TicketsReport st={st} />
        : tab === 'technicians' ? <TechniciansReport st={st} />
        : tab === 'customers' ? <CustomersReport st={st} />
        : tab === 'machines' ? <MachinesReport st={st} />
        : tab === 'workshop' ? <WorkshopReport st={st} />
        : tab === 'items' ? <ItemsUsageReport st={st} />
        : tab === 'cash' ? <CashReport st={st} />
        : tab === 'finance' ? <FinanceReport st={st} />
        : tab === 'stock' ? <StockValueReport st={st} />
        : <TicketsReport st={st} />}
    </>
  );
}

// ===== البلاغات =====
function TicketsReport({ st }: { st: ReportState }) {
  const { from, to, customerId, technicianId, machineId, status, source, supervisor } = st;
  const { data, isLoading } = useApi<any>('/dashboard/tickets', { from, to, customerId, technicianId, machineId, status, source, supervisor });
  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      ['الفترة', `${from} إلى ${to}`], [],
      ['تفاصيل الصيانة'],
      ['البلاغ', 'نوع الصيانة', 'التاريخ والوقت', 'المنشأ', 'العميل', 'العنوان', 'الماكينة', 'رقم الشاسية', 'الفني', 'الحالة', 'العطل', 'رقم العداد'],
      ...data.list.map((t: any) => [
        `#${t.id}`, t.kind === 'INTERNAL' ? 'داخلية' : 'خارجية', dateTime(t.createdAt),
        t.createdBy ? (t.createdBy.role === 'SUPERVISOR' ? t.createdBy.name : `${roleLabel[t.createdBy.role] ?? t.createdBy.role}${t.createdBy.role !== 'CUSTOMER' ? ` - ${t.createdBy.name}` : ''}`) : '',
        t.customer ? customerName(t.customer) : '', t.customer?.address ?? '', t.machine?.model ?? '', t.machine?.serialNumber ?? '',
        t.technician ?? '', (t.kind === 'INTERNAL' ? workshopStatusLabel[t.status as WorkshopStatus] : ticketStatusLabel[t.status as TicketStatus]) ?? t.status, t.description ?? '', t.meter ?? '',
      ]),
      [], ['الحالة الحالية'], ...(Object.keys(ticketStatusLabel) as TicketStatus[]).map((s) => [ticketStatusLabel[s], data.byStatus[s] ?? 0]),
      [], ['أكتر الماكينات أعطالاً'], ['الماكينة', 'العميل', 'عدد البلاغات'],
      ...data.topMachines.map((m: any) => [`${m.model ?? ''} ${m.serialNumber ?? ''}`.trim(), m.customer ? customerName(m.customer) : '', m.tickets]),
    ];
    downloadCsv(`تقرير-البلاغات-${from}-${to}`, ['', '', ''], rows);
  };
  return (
    <div className="space-y-4">
      <ReportBar st={st} show={['date', 'source', 'tsupervisor', 'status', 'customer', 'technician', 'machine']} onExport={exportCsv} canExport={!!data} />
      {isLoading || !data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="بلاغات جديدة في الفترة" value={num(data.totalCreated)} tone="blue" />
            <StatCard label="بلاغات اتقفلت في الفترة" value={num(data.totalClosed)} tone="green" />
            <StatCard label="متوسط وقت الإغلاق" value={hours(data.avgResolutionHours)} tone="violet" hint="من فتح البلاغ لحد إغلاقه" />
            <StatCard label="مفتوحة من أكتر من 3 أيام" value={num(data.openOlderThan3Days)} tone={data.openOlderThan3Days ? 'red' : 'gray'} />
          </div>
          <Card title={`تفاصيل الصيانة${data.listCapped ? ' (أول 500)' : ` (${num(data.list.length)})`}`}>
            {!data.list.length ? <Empty>مفيش صيانة بالفلاتر دي</Empty> : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead><tr><th>البلاغ</th><th>نوع الصيانة</th><th>التاريخ والوقت</th><th>المنشأ</th><th>العميل</th><th>الماكينة</th><th>الفني</th><th>الحالة</th><th>العطل</th><th>العداد</th></tr></thead>
                  <tbody>
                    {data.list.map((t: any) => {
                      const internal = t.kind === 'INTERNAL';
                      return (
                      <tr key={`${t.kind}-${t.id}`} className="align-top">
                        <td>
                          <Link className="font-semibold text-primary" to={internal ? `/workshop/${t.id}` : `/tickets/${t.id}`}>#{t.id}</Link>
                          {!internal && <div className="text-xs text-ink-mute">{ticketTypeLabel[t.type as keyof typeof ticketTypeLabel] ?? t.type}</div>}
                        </td>
                        <td><Badge tone={internal ? 'violet' : 'blue'}>{internal ? 'داخلية' : 'خارجية'}</Badge></td>
                        <td className="whitespace-nowrap text-xs text-ink-secondary">{dateTime(t.createdAt)}</td>
                        <td>
                          {!t.createdBy ? '—'
                            : t.createdBy.role === 'SUPERVISOR' ? t.createdBy.name
                            : <>{roleLabel[t.createdBy.role] ?? t.createdBy.role}{t.createdBy.role !== 'CUSTOMER' && <div className="text-xs text-ink-mute">{t.createdBy.name}</div>}</>}
                        </td>
                        <td>{t.customer ? <CustomerCell c={t.customer} /> : '—'}</td>
                        <td>
                          {t.machine ? <Link className="hover:text-primary" to={`/machines/${t.machine.id}`}>{t.machine.model}</Link> : '—'}
                          {t.machine?.serialNumber && <div className="text-xs text-ink-mute" dir="ltr">{t.machine.serialNumber}</div>}
                        </td>
                        <td className="whitespace-nowrap">{t.technician ?? <span className="text-ink-mute">—</span>}</td>
                        <td>{internal
                          ? <Badge tone={workshopStatusTone[t.status as WorkshopStatus]}>{workshopStatusLabel[t.status as WorkshopStatus] ?? t.status}</Badge>
                          : <Badge tone={ticketStatusTone[t.status as TicketStatus]}>{ticketStatusLabel[t.status as TicketStatus] ?? t.status}</Badge>}</td>
                        <td className="max-w-xs whitespace-pre-wrap text-sm text-ink-secondary">{t.description}</td>
                        <td className="num">{t.meter != null ? num(t.meter) : <span className="text-ink-mute">—</span>}</td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="البلاغات يوم بيوم">
            <GroupedBarChart
              data={data.perDay.map((d: any) => ({ label: d.date, values: [d.created, d.closed] }))}
              series={[{ name: 'جديدة', color: '#0b9eda' }, { name: 'اتقفلت', color: '#e07a1f' }]}
              formatLabel={shortDay}
            />
          </Card>
          <Card title="الحالة الحالية للبلاغات">
            <HBarList rows={(Object.keys(ticketStatusLabel) as TicketStatus[]).map((s) => ({ label: ticketStatusLabel[s], value: data.byStatus[s] ?? 0 }))} />
          </Card>
          <Card title="أكتر الماكينات أعطالاً في الفترة">
            {!data.topMachines.length ? <Empty /> : (
              <table className="table-base">
                <thead><tr><th>الماكينة</th><th>العميل</th><th>عدد البلاغات</th></tr></thead>
                <tbody>
                  {data.topMachines.map((m: any) => (
                    <tr key={m.id}>
                      <td><Link className="text-primary" to={`/machines/${m.id}`}>{m.model}</Link> <span className="text-xs text-ink-mute" dir="ltr">{m.serialNumber}</span></td>
                      <td>{m.customer ? customerName(m.customer) : '—'}</td>
                      <td className="w-56"><div className="flex items-center gap-2"><span className="num w-6 font-semibold">{num(m.tickets)}</span><InlineBar value={m.tickets} max={data.topMachines[0].tickets} /></div></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr className="font-semibold"><td colSpan={2}>الإجمالي</td><td className="num">{num(data.topMachines.reduce((s: number, m: any) => s + m.tickets, 0))}</td></tr></tfoot>
              </table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

// ===== الفنيين =====
function TechniciansReport({ st }: { st: ReportState }) {
  const { from, to, technicianId } = st;
  const { data, isLoading } = useApi<any[]>('/dashboard/technicians', { from, to, technicianId });
  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      ['الفترة', `${from} إلى ${to}`], [],
      ['الفني', 'جاري', 'بانتظار العميل', 'أنجز', 'اعتراضات', 'الفواتير', 'النقدية معه', 'قيمة العهدة'],
      ...data.map((t) => [t.name, t.inProgress, t.waitingCustomer, t.completed, t.objections, t.invoicesTotal, t.cashBalance, t.custodyValue]),
    ];
    downloadCsv(`أداء-الفنيين-${from}-${to}`, ['', '', ''], rows);
  };
  const totals = (data ?? []).reduce((s, t) => ({
    completed: s.completed + t.completed, invoices: s.invoices + t.invoicesTotal, cash: s.cash + t.cashBalance,
    objections: s.objections + t.objections, custody: s.custody + t.custodyValue, inProgress: s.inProgress + t.inProgress, waiting: s.waiting + t.waitingCustomer,
  }), { completed: 0, invoices: 0, cash: 0, objections: 0, custody: 0, inProgress: 0, waiting: 0 });
  const maxDone = Math.max(1, ...(data ?? []).map((t) => t.completed));
  const maxInv = Math.max(1, ...(data ?? []).map((t) => t.invoicesTotal));
  return (
    <div className="space-y-4">
      <ReportBar st={st} show={['date', 'technician']} onExport={exportCsv} canExport={!!data?.length} />
      {isLoading || !data ? <Loading /> : !data.length ? <Card><Empty>لا يوجد فنيين بالفلاتر دي</Empty></Card> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="بلاغات أنجزها الفنيين" value={num(totals.completed)} tone="green" />
            <StatCard label="إجمالي فواتير الفنيين" value={money(totals.invoices)} tone="blue" />
            <StatCard label="نقدية مع الفنيين الآن" value={money(totals.cash)} tone="amber" />
            <StatCard label="اعتراضات العملاء" value={num(totals.objections)} tone={totals.objections ? 'red' : 'gray'} hint="مرات رفض العميل للإتمام" />
          </div>
          <Card title="أداء كل فني">
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr><th>الفني</th><th>جاري</th><th>بانتظار العميل</th><th>أنجز</th><th>متوسط وقت الإنجاز</th><th>اعتراضات</th><th>الفواتير</th><th>النقدية معه</th><th>قيمة العهدة</th></tr>
                </thead>
                <tbody>
                  {data.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <Link className="font-medium text-primary" to={`/technicians/${t.id}`}>{t.name}</Link>
                        {!t.active && <span className="mr-1"><Badge>موقوف</Badge></span>}
                        {t.trackLocation && <span className="mr-1"><Badge tone="blue">الموقع مفعّل</Badge></span>}
                      </td>
                      <td className="num">{num(t.inProgress)}</td>
                      <td className="num">{num(t.waitingCustomer)}</td>
                      <td className="w-40"><div className="flex items-center gap-2"><span className="num w-6 font-semibold">{num(t.completed)}</span><InlineBar value={t.completed} max={maxDone} /></div></td>
                      <td>{hours(t.avgHours)}</td>
                      <td>{t.objections ? <Badge tone="red">{num(t.objections)}</Badge> : <span className="text-ink-mute">{num(0)}</span>}</td>
                      <td className="w-44"><div className="flex items-center gap-2"><span className="num whitespace-nowrap font-semibold">{money(t.invoicesTotal)}</span><InlineBar value={t.invoicesTotal} max={maxInv} /></div></td>
                      <td className="num">{money(t.cashBalance)}</td>
                      <td className="num">{money(t.custodyValue)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold">
                    <td>الإجمالي</td><td className="num">{num(totals.inProgress)}</td><td className="num">{num(totals.waiting)}</td>
                    <td className="num">{num(totals.completed)}</td><td /><td className="num">{num(totals.objections)}</td>
                    <td className="num">{money(totals.invoices)}</td><td className="num">{money(totals.cash)}</td><td className="num">{money(totals.custody)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

// ===== العملاء =====
function CustomersReport({ st }: { st: ReportState }) {
  const { from, to } = st;
  const { data, isLoading } = useApi<any>('/dashboard/customers', { from, to });
  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      ['الفترة', `${from} إلى ${to}`], [],
      ['الأعلى إيراداً'], ['العميل', 'الفواتير', 'الإيرادات'],
      ...data.topByRevenue.map((c: any) => [customerName(c), c.invoices, c.revenue]),
      [], ['الأكثر بلاغات'], ['العميل', 'البلاغات'],
      ...data.topByTickets.map((c: any) => [customerName(c), c.tickets]),
      [], ['عليهم باقي'], ['العميل', 'عدد الفواتير', 'الباقي'],
      ...data.outstanding.list.map((c: any) => [customerName(c), c.invoices, c.balance]),
    ];
    downloadCsv(`تقرير-العملاء-${from}-${to}`, ['', '', ''], rows);
  };
  return (
    <div className="space-y-4">
      <ReportBar st={st} show={['date']} onExport={exportCsv} canExport={!!data} />
      {isLoading || !data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="إجمالي العملاء" value={num(data.totalCustomers)} tone="blue" />
            <StatCard label="عملاء جدد في الفترة" value={num(data.newCustomers)} tone="green" />
            <StatCard label="عملاء عليهم باقي" value={num(data.outstanding.count)} tone={data.outstanding.count ? 'amber' : 'gray'} />
            <StatCard label="إجمالي المديونية" value={money(data.outstanding.total)} tone={data.outstanding.total ? 'red' : 'gray'} hint="كل الفترات" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="أعلى العملاء إيراداً في الفترة">
              {!data.topByRevenue.length ? <Empty /> : (
                <table className="table-base">
                  <thead><tr><th>العميل</th><th>الفواتير</th><th>الإيرادات</th></tr></thead>
                  <tbody>{data.topByRevenue.map((c: any) => <tr key={c.id}><td><CustomerCell c={c} /></td><td className="num">{num(c.invoices)}</td><td className="num">{money(c.revenue)}</td></tr>)}</tbody>
                  <tfoot><tr className="font-semibold"><td>الإجمالي</td><td className="num">{num(data.topByRevenue.reduce((s: number, c: any) => s + c.invoices, 0))}</td><td className="num">{money(data.topByRevenue.reduce((s: number, c: any) => s + c.revenue, 0))}</td></tr></tfoot>
                </table>
              )}
            </Card>
            <Card title="الأكثر بلاغات في الفترة">
              {!data.topByTickets.length ? <Empty /> : <HBarList rows={data.topByTickets.map((c: any) => ({ label: customerName(c), value: c.tickets }))} />}
            </Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="الأكثر ماكينات">
              {!data.topByMachines.length ? <Empty /> : <HBarList rows={data.topByMachines.map((c: any) => ({ label: customerName(c), value: c.machines }))} />}
            </Card>
            <Card title="عملاء عليهم باقي (مديونية)">
              {!data.outstanding.list.length ? <Empty>مفيش مديونية</Empty> : (
                <table className="table-base">
                  <thead><tr><th>العميل</th><th>فواتير</th><th>الباقي</th></tr></thead>
                  <tbody>{data.outstanding.list.map((c: any) => <tr key={c.id}><td><CustomerCell c={c} /></td><td className="num">{num(c.invoices)}</td><td className="num font-medium text-danger">{money(c.balance)}</td></tr>)}</tbody>
                  <tfoot><tr className="font-semibold"><td>الإجمالي</td><td className="num">{num(data.outstanding.list.reduce((s: number, c: any) => s + c.invoices, 0))}</td><td className="num text-danger">{money(data.outstanding.total)}</td></tr></tfoot>
                </table>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

// ===== الماكينات =====
function MachinesReport({ st }: { st: ReportState }) {
  const { customerId } = st;
  const { data, isLoading } = useApi<any>('/dashboard/machines', { customerId });
  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      ['حسب الحالة'], ...Object.entries(data.byStatus).map(([k, v]) => [machineStatusLabel[k as keyof typeof machineStatusLabel] ?? k, v as number]),
      [], ['حسب الملكية'], ...Object.entries(data.byOwnership).map(([k, v]) => [ownershipLabel[k as keyof typeof ownershipLabel] ?? k, v as number]),
      [], ['أكثر الموديلات'], ...data.topModels.map((m: any) => [m.label, m.count]),
      [], ['ضمانات قربت تخلص'], ['الماكينة', 'العميل', 'نهاية الضمان'],
      ...data.warrantyExpiring.map((m: any) => [`${m.brand ?? ''} ${m.model}`.trim(), customerName(m.customer), date(m.warrantyEnd)]),
    ];
    downloadCsv('تقرير-الماكينات', ['', '', ''], rows);
  };
  const kindRows = data ? Object.entries(data.byKind).map(([k, v]) => ({ label: k === 'UNKNOWN' ? 'غير محدد' : (machineKindLabel[k as keyof typeof machineKindLabel] ?? k), value: v as number })) : [];
  return (
    <div className="space-y-4">
      <ReportBar st={st} show={['customer']} onExport={exportCsv} canExport={!!data} />
      {isLoading || !data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="إجمالي الماكينات" value={num(data.total)} tone="blue" />
            <StatCard label="ملك العميل" value={num(data.byOwnership.OWNED ?? 0)} tone="violet" />
            <StatCard label="تحت الضمان" value={num(data.byOwnership.WARRANTY ?? 0)} tone="green" />
            <StatCard label="قيد المراجعة" value={num(data.pending)} tone={data.pending ? 'amber' : 'gray'} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="حسب الحالة"><HBarList rows={Object.keys(machineStatusLabel).map((s) => ({ label: machineStatusLabel[s as keyof typeof machineStatusLabel], value: data.byStatus[s] ?? 0 })).filter((r) => r.value)} /></Card>
            <Card title="حسب النوع"><HBarList rows={kindRows} /></Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="أكثر الماركات"><HBarList rows={data.topBrands.map((b: any) => ({ label: b.label, value: b.count }))} /></Card>
            <Card title="أكثر الموديلات"><HBarList rows={data.topModels.map((m: any) => ({ label: m.label, value: m.count }))} /></Card>
          </div>
          <Card title="ضمانات قربت تخلص (خلال 60 يوم)">
            {!data.warrantyExpiring.length ? <Empty>مفيش ضمانات قربت تخلص</Empty> : (
              <table className="table-base">
                <thead><tr><th>الماكينة</th><th>العميل</th><th>نهاية الضمان</th></tr></thead>
                <tbody>
                  {data.warrantyExpiring.map((m: any) => (
                    <tr key={m.id}>
                      <td><Link className="text-primary" to={`/machines/${m.id}`}>{m.brand} {m.model}</Link> <span className="text-xs text-ink-mute" dir="ltr">{m.serialNumber}</span></td>
                      <td><CustomerCell c={m.customer} /></td>
                      <td>{date(m.warrantyEnd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

// ===== الصيانة الداخلية (الورشة) =====
function WorkshopReport({ st }: { st: ReportState }) {
  const { from, to } = st;
  const { data, isLoading } = useApi<any>('/dashboard/workshop', { from, to });
  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      ['الفترة', `${from} إلى ${to}`], [],
      ['حسب الحالة'], ...Object.entries(data.byStatus).map(([k, v]) => [workshopStatusLabel[k as keyof typeof workshopStatusLabel] ?? k, v as number]),
      [], ['طلبات اتعملت في الفترة', data.createdInPeriod], ['اتسلّمت للعميل', data.deliveredInPeriod],
      ['إيرادات الورشة', data.revenue], ['عرابين محجوزة', data.deposits.heldTotal],
      [], ['حسب المكان'], ...data.byLocation.map((l: any) => [l.name, l.count]),
    ];
    downloadCsv(`تقرير-الصيانة-الداخلية-${from}-${to}`, ['البند', 'القيمة'], rows);
  };
  return (
    <div className="space-y-4">
      <ReportBar st={st} show={['date']} onExport={exportCsv} canExport={!!data} />
      {isLoading || !data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="طلبات جديدة في الفترة" value={num(data.createdInPeriod)} tone="blue" />
            <StatCard label="اتسلّمت للعميل" value={num(data.deliveredInPeriod)} tone="green" />
            <StatCard label="متوسط وقت الإصلاح" value={hours(data.avgRepairHours)} tone="violet" hint="من الاستلام للتسليم" />
            <StatCard label="إيرادات الورشة" value={money(data.revenue)} tone="amber" hint={`${num(data.invoicesCount)} فاتورة`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="الحالة الحالية للطلبات"><HBarList rows={Object.keys(workshopStatusLabel).map((s) => ({ label: workshopStatusLabel[s as keyof typeof workshopStatusLabel], value: data.byStatus[s] ?? 0 })).filter((r) => r.value)} /></Card>
            <Card title="العرابين">
              <table className="table-base">
                <tbody>
                  <tr><td>عرابين قيد المراجعة</td><td className="num">{num(data.deposits.pending.count)}</td><td className="num">{money(data.deposits.pending.total)}</td></tr>
                  <tr><td>عرابين مؤكّدة (إجمالي)</td><td /><td className="num">{money(data.deposits.approvedTotal)}</td></tr>
                  <tr><td>منها اتخصم على فواتير</td><td /><td className="num text-ink-mute">{money(data.deposits.appliedTotal)}</td></tr>
                  <tr className="font-medium"><td>الباقي محجوز للعملاء</td><td /><td className="num">{money(data.deposits.heldTotal)}</td></tr>
                </tbody>
              </table>
            </Card>
          </div>
          <Card title="الطلبات حسب مكان الصيانة">
            {!data.byLocation.length ? <Empty /> : <HBarList rows={data.byLocation.map((l: any) => ({ label: l.name, value: l.count }))} />}
          </Card>
        </>
      )}
    </div>
  );
}

// ===== حركة الأصناف =====
function ItemsUsageReport({ st }: { st: ReportState }) {
  const { from, to, itemId } = st;
  const { data, isLoading } = useApi<any>('/dashboard/items-usage', { from, to, itemId });
  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      ['الفترة', `${from} إلى ${to}`], [],
      ['الأكثر استهلاكاً'], ['الصنف', 'الكمية', 'التكلفة'],
      ...data.consumed.map((i: any) => [i.name, i.qty, i.value ?? '']),
      [], ['المشتريات (مديري الفنيين)'], ['الصنف', 'الكمية', 'التكلفة'],
      ...data.purchased.map((i: any) => [i.name, i.qty, i.value ?? '']),
      [], ['أصناف تحت الحد الأدنى'], ['الصنف', 'المتاح', 'الحد الأدنى'],
      ...data.lowStock.map((i: any) => [i.name, i.warehouseQty, i.minStock]),
    ];
    downloadCsv(`حركة-الأصناف-${from}-${to}`, ['', '', ''], rows);
  };
  const Table = ({ title, rows, valued }: { title: string; rows: any[]; valued?: boolean }) => (
    <Card title={title}>
      {!rows.length ? <Empty>مفيش حركة في الفترة</Empty> : (
        <table className="table-base">
          <thead><tr><th>الصنف</th><th>الكمية</th>{valued && <th>بالتكلفة</th>}</tr></thead>
          <tbody>{rows.map((i) => <tr key={i.id}><td className="font-medium">{i.name}</td><td className="num">{num(i.qty)}{i.unit ? ` ${i.unit}` : ''}</td>{valued && <td className="num text-ink-mute">{money(i.value)}</td>}</tr>)}</tbody>
          <tfoot><tr className="font-semibold"><td>الإجمالي</td><td className="num">{num(rows.reduce((s, i) => s + i.qty, 0))}</td>{valued && <td className="num">{money(rows.reduce((s, i) => s + (i.value ?? 0), 0))}</td>}</tr></tfoot>
        </table>
      )}
    </Card>
  );
  return (
    <div className="space-y-4">
      <ReportBar st={st} show={['date', 'item']} onExport={exportCsv} canExport={!!data} />
      {isLoading || !data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="قطع استُهلكت" value={num(data.totals.consumedQty)} tone="blue" hint="على الفواتير" />
            <StatCard label="قطع اتشرِت" value={num(data.totals.purchasedQty)} tone="green" />
            <StatCard label="قطع رجعت للمخزن" value={num(data.totals.returnedQty)} tone="violet" />
            <StatCard label="أصناف تحت الحد" value={num(data.lowStock.length)} tone={data.lowStock.length ? 'red' : 'gray'} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Table title="الأكثر استهلاكاً" rows={data.consumed} valued />
            <Table title="المشتريات (مديري الفنيين)" rows={data.purchased} valued />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Table title="مرتجعات للمخزن" rows={data.returned} />
            <Table title="مصروف من المخزن للعهد" rows={data.issued} />
          </div>
          <Card title="أصناف وصلت الحد الأدنى">
            {!data.lowStock.length ? <Empty>كله فوق الحد الأدنى</Empty> : (
              <table className="table-base">
                <thead><tr><th>الصنف</th><th>المتاح</th><th>الحد الأدنى</th></tr></thead>
                <tbody>{data.lowStock.map((i: any) => <tr key={i.id}><td className="font-medium">{i.name}</td><td className="num font-medium text-danger">{num(i.warehouseQty)} {i.unit}</td><td className="num text-ink-mute">{num(i.minStock)}</td></tr>)}</tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

// ===== النقدية =====
const cashTypeLabel: Record<string, string> = {
  COLLECT: 'تحصيل من العملاء', HANDOVER: 'تسليم للإدارة', REVERSE: 'مرتجع (إلغاء تحصيل)',
  ADVANCE: 'عهدة نقدية من الإدارة', EXPENSE: 'مصروفات', RECEIVE: 'استلام مدير من فني', GIVE: 'صرف مدير لفني',
};
function CashReport({ st }: { st: ReportState }) {
  const { from, to, technicianId } = st;
  const { data, isLoading } = useApi<any>('/dashboard/cash', { from, to, technicianId });
  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      ['الفترة', `${from} إلى ${to}`], [],
      ['الحركة حسب النوع'], ...Object.entries(data.byType).filter(([, v]) => (v as number) > 0).map(([k, v]) => [cashTypeLabel[k] ?? k, v as number]),
      [], ['أرصدة الفنيين دلوقتي'], ['الفني', 'حصّل', 'سلّم', 'مصروفات', 'الرصيد معه'],
      ...data.technicians.map((t: any) => [t.name, t.collected, t.handover, t.expense, t.balance]),
      [], ['إجمالي النقدية مع الفنيين دلوقتي', data.totalInHandNow],
    ];
    downloadCsv(`تقرير-النقدية-${from}-${to}`, ['', '', ''], rows);
  };
  const tot = (data?.technicians ?? []).reduce((s: any, t: any) => ({ collected: s.collected + t.collected, handover: s.handover + t.handover, expense: s.expense + t.expense, balance: s.balance + t.balance }), { collected: 0, handover: 0, expense: 0, balance: 0 });
  return (
    <div className="space-y-4">
      <ReportBar st={st} show={['date', 'supervisor']} onExport={exportCsv} canExport={!!data} />
      {isLoading || !data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="تحصيل في الفترة" value={money(data.byType.COLLECT)} tone="green" />
            <StatCard label="تسليم للإدارة" value={money(data.byType.HANDOVER)} tone="blue" />
            <StatCard label="مصروفات" value={money(data.byType.EXPENSE)} tone="amber" />
            <StatCard label="النقدية مع الفنيين دلوقتي" value={money(data.totalInHandNow)} tone={data.totalInHandNow ? 'violet' : 'gray'} />
          </div>
          <Card title="الحركة النقدية حسب النوع (في الفترة)">
            <HBarList format={(v) => money(v)} rows={Object.entries(data.byType as Record<string, number>).filter(([, v]) => v > 0).map(([k, v]) => ({ label: cashTypeLabel[k] ?? k, value: v }))} />
          </Card>
          <Card title="أرصدة الفنيين دلوقتي">
            {!data.technicians.length ? <Empty>مفيش حركة نقدية</Empty> : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead><tr><th>الفني</th><th>حصّل (الفترة)</th><th>سلّم (الفترة)</th><th>مصروفات (الفترة)</th><th>الرصيد معه الآن</th></tr></thead>
                  <tbody>
                    {data.technicians.map((t: any) => (
                      <tr key={t.id}>
                        <td className="font-medium"><Link className="text-primary" to={`/technicians/${t.id}`}>{t.name}</Link>{t.role === 'SUPERVISOR' && <span className="text-xs text-ink-mute"> (مدير)</span>}</td>
                        <td className="num">{money(t.collected)}</td>
                        <td className="num">{money(t.handover)}</td>
                        <td className="num text-ink-mute">{money(t.expense)}</td>
                        <td className="num font-medium">{money(t.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr className="font-semibold"><td>الإجمالي</td><td className="num">{money(tot.collected)}</td><td className="num">{money(tot.handover)}</td><td className="num">{money(tot.expense)}</td><td className="num">{money(tot.balance)}</td></tr></tfoot>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

// ===== التقرير المالي =====
function FinanceReport({ st }: { st: ReportState }) {
  const { from, to, customerId, technicianId } = st;
  const { data, isLoading } = useApi<any>('/dashboard/finance', { from, to, customerId, technicianId });
  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      ['الفترة', `${from} إلى ${to}`], [],
      ['الإيرادات (إجمالي الفواتير)', data.revenue],
      ['عدد الفواتير', data.invoicesCount],
      ['الخصومات', data.discounts],
      ['تكلفة الأصناف', data.cost],
      ['الربح (الإيرادات − التكلفة)', data.profit],
      ['التحصيل (الدفعات)', data.collected],
      ...Object.entries(data.byMethod as Record<string, number>).map(([k, v]) => [`  ${paymentMethodLabel[k]}`, v]),
      ['مرتجعات من خزنة الإدارة', data.refunds.fromOffice],
      ['الباقي على العملاء (كل الفترات)', data.outstanding.total],
      [],
      ['الشهر', 'الإيرادات', 'التحصيل', 'التكلفة', 'الربح'],
      ...data.months.map((m: any) => [monthLabel(m.month), m.revenue, m.collected, m.cost, Math.round((m.revenue - m.cost) * 100) / 100]),
      [],
      ['الفني', 'عدد الفواتير', 'الإيرادات', 'التكلفة', 'الربح', 'اللي حصّله'],
      ...data.technicians.map((t: any) => [t.name, t.invoicesCount, t.revenue, t.cost, t.profit, t.collected]),
    ];
    downloadCsv(`تقرير-مالي-${from}-${to}`, ['البند', 'القيمة'], rows);
  };
  const tot = (data?.technicians ?? []).reduce((s: any, t: any) => ({ invoicesCount: s.invoicesCount + t.invoicesCount, revenue: s.revenue + t.revenue, cost: s.cost + t.cost, profit: s.profit + t.profit, collected: s.collected + t.collected }), { invoicesCount: 0, revenue: 0, cost: 0, profit: 0, collected: 0 });
  return (
    <div className="space-y-4">
      <ReportBar st={st} show={['date', 'customer', 'technician']} onExport={exportCsv} canExport={!!data} />
      {isLoading || !data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="الإيرادات" value={money(data.revenue)} tone="blue" hint={`${num(data.invoicesCount)} فاتورة (غير الملغية)`} />
            <StatCard label="التحصيل" value={money(data.collected)} tone="green" hint="الدفعات اللي اتسجلت في الفترة" />
            <StatCard label="الربح" value={money(data.profit)} tone={data.profit >= 0 ? 'green' : 'red'} hint={`الإيرادات − تكلفة الأصناف (${money(data.cost)})`} />
            <StatCard label="الباقي على العملاء" value={money(data.outstanding.total)} tone="amber" hint={`${num(data.outstanding.count)} فاتورة، كل الفترات`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="التحصيل حسب طريقة الدفع">
              <HBarList format={(v) => money(v)} rows={Object.entries(data.byMethod as Record<string, number>).filter(([, v]) => v > 0).map(([k, v]) => ({ label: paymentMethodLabel[k], value: v }))} />
              {data.refunds.count > 0 && (
                <div className="mt-3 rounded-lg bg-canvas-soft p-3 text-sm text-ink-secondary">
                  مرتجعات: {num(data.refunds.count)} فاتورة اتلغت بعد الدفع، منها <b>{money(data.refunds.fromOffice)}</b> رجعت للعملاء من خزنة الإدارة.
                </div>
              )}
            </Card>
            <Card title="الإيرادات حسب النوع">
              <table className="table-base">
                <thead><tr><th>النوع</th><th>العدد</th><th>الإجمالي</th></tr></thead>
                <tbody>
                  <tr><td>صيانة عند العميل</td><td>{num(data.byType.FIELD.count)}</td><td>{money(data.byType.FIELD.total)}</td></tr>
                  <tr><td>صيانة داخلية</td><td>{num(data.byType.WORKSHOP.count)}</td><td>{money(data.byType.WORKSHOP.total)}</td></tr>
                  {data.discounts > 0 && <tr><td className="text-ink-mute">الخصومات</td><td /><td className="text-ink-mute">− {money(data.discounts)}</td></tr>}
                </tbody>
              </table>
            </Card>
          </div>
          {data.months.length > 1 && (
            <Card title="شهر بشهر">
              <GroupedBarChart
                series={[{ name: 'الإيرادات', color: '#0b9eda' }, { name: 'التحصيل', color: '#1f7a3d' }]}
                data={data.months.map((m: any) => ({ label: m.month, values: [m.revenue, m.collected] }))}
                formatLabel={monthLabel}
              />
            </Card>
          )}
          <Card title="أرقام الفنيين في الفترة">
            {!data.technicians.length ? <Empty>مفيش فواتير فنيين في الفترة دي</Empty> : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead><tr><th>الفني</th><th>الفواتير</th><th>الإيرادات</th><th>تكلفة الأصناف</th><th>الربح</th><th>اللي حصّله</th></tr></thead>
                  <tbody>
                    {data.technicians.map((t: any) => (
                      <tr key={t.id}>
                        <td className="font-medium"><Link className="text-primary" to={`/technicians/${t.id}`}>{t.name}</Link></td>
                        <td className="num">{num(t.invoicesCount)}</td>
                        <td>{money(t.revenue)}</td>
                        <td className="text-ink-mute">{money(t.cost)}</td>
                        <td className={t.profit < 0 ? 'text-danger' : 'font-medium'}>{money(t.profit)}</td>
                        <td>{money(t.collected)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr className="font-semibold"><td>الإجمالي</td><td className="num">{num(tot.invoicesCount)}</td><td>{money(tot.revenue)}</td><td>{money(tot.cost)}</td><td>{money(tot.profit)}</td><td>{money(tot.collected)}</td></tr></tfoot>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

// ===== قيمة المخزون =====
interface ValueRow { id: number; name: string; qty: number; value: number; cost: number; role?: string; unit?: string }
interface StockValue {
  main: { qty: number; value: number; cost: number; items: ValueRow[] };
  supervisors: { qty: number; value: number; cost: number; list: ValueRow[] };
  technicians: { qty: number; value: number; cost: number; list: ValueRow[] };
  total: { qty: number; value: number; cost: number };
}
function StockValueReport({ st }: { st: ReportState }) {
  const { data, isLoading } = useApi<StockValue>('/dashboard/stock-value');
  const byCost = (data?.total.cost ?? 0) > 0;
  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      ['المخزن الرئيسي', data.main.qty, data.main.cost, data.main.value],
      ...data.supervisors.list.map((s) => [`مخزن ${s.name}`, s.qty, s.cost, s.value]),
      ...data.technicians.list.map((t) => [`عهدة ${t.name}`, t.qty, t.cost, t.value]),
      ['الإجمالي', data.total.qty, data.total.cost, data.total.value],
    ];
    downloadCsv(`قيمة-المخزون-${isoDate(new Date().toISOString())}`, ['المكان', 'الكمية', 'بسعر التكلفة', 'بسعر البيع'], rows);
  };
  const Table = ({ title, rows, first, link }: { title: string; rows: ValueRow[]; first: string; link?: (r: ValueRow) => string }) => (
    <Card title={title}>
      {!rows.length ? <Empty>مفيش أرصدة</Empty> : (
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>{first}</th><th>الكمية</th><th>بسعر التكلفة</th><th>بسعر البيع</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium">{link ? <Link to={link(r)} className="hover:text-primary">{r.name}</Link> : r.name}{r.role === 'SUPERVISOR' && <span className="text-xs text-ink-mute"> (مدير فنيين)</span>}</td>
                  <td className="num">{num(r.qty)}{r.unit ? ` ${r.unit}` : ''}</td>
                  <td className="num">{money(r.cost)}</td>
                  <td className="num">{money(r.value)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="font-semibold"><td>الإجمالي</td><td className="num">{num(rows.reduce((s, r) => s + r.qty, 0))}</td><td className="num">{money(rows.reduce((s, r) => s + r.cost, 0))}</td><td className="num">{money(rows.reduce((s, r) => s + r.value, 0))}</td></tr></tfoot>
          </table>
        </div>
      )}
    </Card>
  );
  return (
    <div className="space-y-4">
      <ReportBar st={st} show={[]} onExport={exportCsv} canExport={!!data} />
      {isLoading || !data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {([['المخزن الرئيسي', data.main, 'blue'], ['مخازن المديرين', data.supervisors, 'violet'], ['عهد الفنيين', data.technicians, 'amber'], ['الإجمالي', data.total, 'green']] as const).map(([l, x, tone]) => (
              <StatCard key={l} label={l} tone={tone} value={money(byCost ? x.cost : x.value)} hint={byCost ? `بسعر البيع ${money(x.value)}` : `${num(x.qty)} قطعة`} />
            ))}
          </div>
          <p className="text-xs text-ink-mute">
            {byCost
              ? 'القيم الكبيرة بسعر التكلفة (اللي دفعته)، وتحتها بسعر البيع. الأصناف اللي مالهاش سعر تكلفة متسجل بتتحسب بصفر.'
              : 'مفيش أسعار تكلفة متسجلة للأصناف، فالقيم محسوبة بسعر البيع. سجّل سعر التكلفة من صفحة المخزن عشان تشوف قيمة اللي دفعته.'}
          </p>
          <Table title="مخازن مديرين الفنيين" rows={data.supervisors.list} first="المدير" link={(r) => `/technicians/${r.id}`} />
          <Table title="عهد الفنيين" rows={data.technicians.list} first="الفني" link={(r) => `/technicians/${r.id}`} />
          <Table title="أعلى أصناف المخزن الرئيسي قيمة" rows={data.main.items} first="الصنف" />
        </>
      )}
    </div>
  );
}
