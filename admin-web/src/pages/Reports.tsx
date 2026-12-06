import { Link, useSearchParams } from 'react-router-dom';
import { GroupedBarChart, HBarList, InlineBar } from '../components/charts';
import { Badge, Card, Empty, Loading, PageHeader, StatCard } from '../components/ui';
import { money, num } from '../lib/format';
import { useApi } from '../lib/hooks';
import { customerTypeLabel, ticketStatusLabel, ticketTypeLabel } from '../lib/labels';
import type { CustomerType, TicketStatus, TicketType } from '../lib/types';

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
        subtitle="أداء الفنيين وحركة البلاغات"
        actions={
          <div className="flex rounded-full border border-hairline bg-white p-1">
            {RANGES.map((d) => (
              <button key={d} onClick={() => set('days', String(d))}
                className={`rounded-full px-3 py-1 text-xs font-medium ${days === d ? 'bg-primary text-white' : 'text-ink-secondary hover:bg-canvas-soft'}`}>
                آخر {num(d)} يوم
              </button>
            ))}
          </div>
        }
      />
      <div className="mb-5 flex gap-1 border-b border-hairline">
        {[['tickets', 'البلاغات'], ['technicians', 'الفنيين']].map(([k, l]) => (
          <button key={k} onClick={() => set('tab', k)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? 'border-brand text-ink' : 'border-transparent text-ink-mute hover:text-ink'}`}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'tickets' ? <TicketsReport days={days} /> : <TechniciansReport days={days} />}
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
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="حسب النوع">
          <HBarList rows={(Object.keys(ticketTypeLabel) as TicketType[]).map((t) => ({ label: ticketTypeLabel[t], value: data.byType[t] ?? 0 }))} />
        </Card>
        <Card title="حسب تصنيف العميل">
          <HBarList rows={[...(Object.keys(customerTypeLabel) as CustomerType[]).map((t) => ({ label: customerTypeLabel[t], value: data.byCustomerType[t] ?? 0 })),
            ...(data.byCustomerType.UNKNOWN ? [{ label: 'غير محدد', value: data.byCustomerType.UNKNOWN }] : [])]} />
        </Card>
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
                  <td>{m.customer?.name}</td>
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
