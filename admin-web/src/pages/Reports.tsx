import { Download, Printer } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { downloadCsv } from '../lib/csv';
import { isoDate } from '../lib/format';
import { GroupedBarChart, HBarList, InlineBar } from '../components/charts';
import { Badge, Button, Card, DateInput, Empty, Loading, PageHeader, StatCard } from '../components/ui';
import { customerName, money, num } from '../lib/format';
import { useApi } from '../lib/hooks';
import { paymentMethodLabel, ticketStatusLabel } from '../lib/labels';
import type { TicketStatus } from '../lib/types';

const RANGES = [7, 30, 90];

const shortDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' });
const hours = (h: number | null) => (h === null ? '—' : h < 24 ? `${num(h)} ساعة` : `${num(Math.round((h / 24) * 10) / 10)} يوم`);

export default function Reports() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'tickets';
  const days = Number(params.get('days') ?? 30);
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p); };

  return (
    <>
      <PageHeader
        title="التقارير"
        subtitle="أداء الفنيين وحركة البلاغات والأرقام المالية"
        actions={tab === 'finance' || tab === 'stock' ? null : (
          <div className="no-print flex rounded-full border border-hairline bg-white p-1">
            {RANGES.map((d) => (
              <button key={d} onClick={() => set('days', String(d))}
                className={`rounded-full px-3 py-1 text-xs font-medium ${days === d ? 'bg-primary text-white' : 'text-ink-secondary hover:bg-canvas-soft'}`}>
                آخر {num(d)} يوم
              </button>
            ))}
          </div>
        )}
      />
      <div className="no-print mb-5 flex gap-1 border-b border-hairline">
        {[['tickets', 'البلاغات'], ['technicians', 'الفنيين'], ['finance', 'المالية'], ['stock', 'قيمة المخزون']].map(([k, l]) => (
          <button key={k} onClick={() => set('tab', k)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? 'border-brand text-ink' : 'border-transparent text-ink-mute hover:text-ink'}`}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'tickets' ? <TicketsReport days={days} /> : tab === 'finance' ? <FinanceReport /> : tab === 'stock' ? <StockValueReport /> : <TechniciansReport days={days} />}
    </>
  );
}

function TicketsReport({ days }: { days: number }) {
  const { data, isLoading } = useApi<any>('/dashboard/tickets', { days });
  if (isLoading || !data) return <Loading />;
  const open = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'DONE'].reduce((s, k) => s + (data.byStatus[k] ?? 0), 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="بلاغات جديدة في الفترة" value={num(data.totalCreated)} tone="blue" />
        <StatCard label="بلاغات اتقفلت في الفترة" value={num(data.totalClosed)} tone="green" />
        <StatCard label="متوسط وقت الإغلاق" value={hours(data.avgResolutionHours)} tone="violet" hint="من فتح البلاغ لحد إغلاقه" />
        <StatCard label="مفتوحة من أكتر من 3 أيام" value={num(data.openOlderThan3Days)} tone={data.openOlderThan3Days ? 'red' : 'gray'} hint={`من إجمالي ${num(open)} مفتوح`} />
      </div>
      <Card title="البلاغات يوم بيوم">
        <GroupedBarChart
          data={data.perDay.map((d: any) => ({ label: d.date, values: [d.created, d.closed] }))}
          series={[{ name: 'جديدة', color: '#0b9eda' }, { name: 'اتقفلت', color: '#e07a1f' }]}
          formatLabel={shortDay}
        />
      </Card>
      <div className="grid gap-4">
        <Card title="الحالة الحالية لكل البلاغات">
          <HBarList rows={(Object.keys(ticketStatusLabel) as TicketStatus[]).map((s) => ({ label: ticketStatusLabel[s], value: data.byStatus[s] ?? 0 }))} />
        </Card>
      </div>
      <Card title="أكتر الماكينات أعطالاً في الفترة">
        {!data.topMachines.length ? <Empty /> : (
          <table className="table-base">
            <thead><tr><th>الماكينة</th><th>العميل</th><th>عدد البلاغات</th></tr></thead>
            <tbody>
              {data.topMachines.map((m: any) => (
                <tr key={m.id}>
                  <td><Link className="text-primary" to={`/machines/${m.id}`}>{m.model}</Link> <span className="text-xs text-ink-mute" dir="ltr">{m.serialNumber}</span></td>
                  <td>{customerName(m.customer)}</td>
                  <td className="w-56"><div className="flex items-center gap-2"><span className="num w-6 font-semibold">{num(m.tickets)}</span><InlineBar value={m.tickets} max={data.topMachines[0].tickets} /></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

function TechniciansReport({ days }: { days: number }) {
  const { data, isLoading } = useApi<any[]>('/dashboard/technicians', { days });
  if (isLoading || !data) return <Loading />;
  if (!data.length) return <Card><Empty>لم يتم إضافة فنيين بعد</Empty></Card>;
  const maxDone = Math.max(...data.map((t) => t.completed));
  const maxInv = Math.max(...data.map((t) => t.invoicesTotal));
  const totals = data.reduce((s, t) => ({ completed: s.completed + t.completed, invoices: s.invoices + t.invoicesTotal, cash: s.cash + t.cashBalance, objections: s.objections + t.objections }), { completed: 0, invoices: 0, cash: 0, objections: 0 });
  return (
    <div className="space-y-4">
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
          </table>
        </div>
      </Card>
    </div>
  );
}

const monthLabel = (ym: string) => new Date(`${ym}-15T12:00:00`).toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' });

/** التقرير المالي: الإيرادات والتحصيل والتكلفة والربح وأرقام كل فني، مع تصدير Excel وطباعة PDF */
function FinanceReport() {
  const now = new Date();
  const [from, setFrom] = useState(isoDate(new Date(now.getFullYear(), now.getMonth(), 1).toISOString()));
  const [to, setTo] = useState(isoDate(now.toISOString()));
  const { data, isLoading } = useApi<any>(from && to ? '/dashboard/finance' : null, { from, to });
  const presets: [string, () => [Date, Date]][] = [
    ['الشهر ده', () => [new Date(now.getFullYear(), now.getMonth(), 1), now]],
    ['الشهر اللي فات', () => [new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 0)]],
    ['آخر 3 شهور', () => [new Date(now.getFullYear(), now.getMonth() - 2, 1), now]],
    ['السنة دي', () => [new Date(now.getFullYear(), 0, 1), now]],
  ];
  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      ['الفترة', `${from} إلى ${to}`],
      [],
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
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block"><span className="label">من</span><DateInput value={from} max={to} onChange={setFrom} className="w-40" /></label>
          <label className="block"><span className="label">إلى</span><DateInput value={to} min={from} onChange={setTo} className="w-40" /></label>
          <div className="no-print flex flex-wrap gap-1">
            {presets.map(([l, f]) => (
              <button key={l} onClick={() => { const [a, b] = f(); setFrom(isoDate(a.toISOString())); setTo(isoDate(b.toISOString())); }}
                className="rounded-full border border-hairline px-3 py-1 text-xs text-ink-secondary hover:bg-canvas-soft">{l}</button>
            ))}
          </div>
          <div className="no-print mr-auto flex gap-2">
            <Button variant="secondary" onClick={exportCsv} disabled={!data}><Download size={15} /> تصدير Excel</Button>
            <Button variant="secondary" onClick={() => window.print()} disabled={!data}><Printer size={15} /> طباعة / PDF</Button>
          </div>
        </div>
      </Card>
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
                </table>
              </div>
            )}
            {data.cost === 0 && data.revenue > 0 && (
              <p className="mt-3 text-xs text-ink-mute">التكلفة صفر لأن الأصناف لسه ملهاش سعر تكلفة. ضيفه من صفحة المخزن عشان الربح يتحسب صح (بيتطبق على الفواتير الجديدة).</p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

interface ValueRow { id: number; name: string; qty: number; value: number; cost: number; role?: string; unit?: string }
interface StockValue {
  main: { qty: number; value: number; cost: number; items: ValueRow[] };
  supervisors: { qty: number; value: number; cost: number; list: ValueRow[] };
  technicians: { qty: number; value: number; cost: number; list: ValueRow[] };
  total: { qty: number; value: number; cost: number };
}

/** قيمة المخزون دلوقتي: المخزن الرئيسي، كل مخزن مدير، وعهد الفنيين */
function StockValueReport() {
  const { data, isLoading } = useApi<StockValue>('/dashboard/stock-value');
  if (isLoading || !data) return <Loading />;
  const byCost = data.total.cost > 0;
  const exportCsv = () => {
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
          </table>
        </div>
      )}
    </Card>
  );
  return (
    <div className="space-y-4">
      <div className="no-print flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={exportCsv}><Download size={14} /> Excel</Button>
        <Button variant="secondary" size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Button>
      </div>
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
    </div>
  );
}
