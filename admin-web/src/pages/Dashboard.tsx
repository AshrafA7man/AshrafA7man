import { Link, useNavigate } from 'react-router-dom';
import { Badge, Card, Empty, Loading, PageHeader, StatCard } from '../components/ui';
import { dateTime, money, num } from '../lib/format';
import { useApi } from '../lib/hooks';
import { ticketStatusLabel, ticketStatusTone, ticketTypeLabel } from '../lib/labels';
import type { Item, Ticket } from '../lib/types';

export default function Dashboard() {
  const nav = useNavigate();
  const { data, isLoading } = useApi<any>('/dashboard', undefined, { refetchInterval: 30000 });
  if (isLoading || !data) return <Loading />;
  const t = data.tickets;
  return (
    <>
      <PageHeader title="الرئيسية" subtitle="نظرة عامة على الشغل" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="بلاغات جديدة (بدون فني)" value={num(t.NEW)} tone="red" onClick={() => nav('/tickets?status=NEW')} />
        <StatCard label="بلاغات جارية" value={num(t.ASSIGNED + t.IN_PROGRESS)} tone="blue" onClick={() => nav('/tickets?scope=open')} />
        <StatCard label="بانتظار تأكيد العميل" value={num(t.DONE)} tone="amber" onClick={() => nav('/tickets?status=DONE')} />
        <StatCard label="ماكينات تنتظر الموافقة" value={num(data.pendingMachines)} tone="violet" onClick={() => nav('/machines?status=PENDING')} />
        <StatCard label="فواتير غير مدفوعة" value={money(data.unpaidInvoices.total)} tone="amber" onClick={() => nav('/invoices?status=UNPAID')} />
        <StatCard label="المحصّل هذا الشهر" value={money(data.paidThisMonth)} tone="green" />
        <StatCard label="نقدية مع الفنيين" value={money(data.cashWithTechnicians)} tone="gray" onClick={() => nav('/cash')} />
        <StatCard label="العملاء / الفنيين" value={`${num(data.customers)} / ${num(data.technicians)}`} tone="blue" />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card title="بلاغات تحتاج تدخّل" className="lg:col-span-2" actions={<Link to="/tickets" className="text-sm text-brand-600">كل البلاغات</Link>}>
          {data.recentTickets.length === 0 ? <Empty>مفيش بلاغات محتاجة تدخّل</Empty> : (
            <div className="divide-y divide-slate-100">
              {data.recentTickets.map((tk: Ticket) => (
                <Link key={tk.id} to={`/tickets/${tk.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">#{tk.id} · {ticketTypeLabel[tk.type]} · {tk.customer.name}</div>
                    <div className="truncate text-xs text-slate-500">{tk.machine.model} ({tk.machine.serialNumber}) · {dateTime(tk.createdAt)}</div>
                  </div>
                  <Badge tone={ticketStatusTone[tk.status]}>{ticketStatusLabel[tk.status]}</Badge>
                </Link>
              ))}
            </div>
          )}
        </Card>
        <Card title="أصناف رصيدها قليل" actions={<Link to="/items" className="text-sm text-brand-600">المخزن</Link>}>
          {data.lowStock.length === 0 ? <Empty>كل الأصناف رصيدها كويس</Empty> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {data.lowStock.map((i: Item) => (
                <li key={i.id} className="flex justify-between py-2">
                  <span>{i.name}</span>
                  <Badge tone={i.warehouseQty === 0 ? 'red' : 'amber'}>{num(i.warehouseQty)} {i.unit}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
