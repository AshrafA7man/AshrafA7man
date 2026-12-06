import { Link, useNavigate } from 'react-router-dom';
import { Badge, Card, Empty, Loading, StatCard } from '../components/ui';
import { useAuth } from '../lib/auth';
import { dateTime, money, num } from '../lib/format';
import { useApi } from '../lib/hooks';
import { ticketStatusLabel, ticketStatusTone, ticketTypeLabel } from '../lib/labels';
import type { Item, Ticket } from '../lib/types';

export default function Dashboard() {
  const nav = useNavigate();
  const { user } = useAuth();
  const { data, isLoading } = useApi<any>('/dashboard', undefined, { refetchInterval: 30000 });
  if (isLoading || !data) return <Loading />;
  const t = data.tickets;
  return (
    <>
      <div className="relative mb-5 overflow-hidden rounded-xl bg-brand-band p-6 text-white shadow-level-2">
        <div className="absolute -left-10 -top-16 h-56 w-56 rounded-full bg-brand-sky/30 blur-2xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-sm text-white/70">{new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
            <h1 className="mt-1 text-2xl font-semibold">أهلاً {user?.name} 👋</h1>
            <p className="mt-1 text-sm text-white/80">{t.NEW ? `فيه ${num(t.NEW)} بلاغ جديد مستني تعيين فني` : 'مفيش بلاغات جديدة مستنية تعيين'}</p>
          </div>
          <div className="flex gap-2">
            <Link to="/tickets?status=NEW" className="rounded-full bg-white px-4 py-2 text-sm font-medium text-ink hover:bg-brand-ice">البلاغات الجديدة</Link>
            <Link to="/reports" className="rounded-full border border-white/40 px-4 py-2 text-sm font-medium text-white hover:bg-white/10">التقارير</Link>
          </div>
        </div>
      </div>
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
        <Card title="بلاغات تحتاج تدخّل" className="lg:col-span-2" actions={<Link to="/tickets" className="text-sm text-primary">كل البلاغات</Link>}>
          {data.recentTickets.length === 0 ? <Empty>مفيش بلاغات محتاجة تدخّل</Empty> : (
            <div className="divide-y divide-hairline">
              {data.recentTickets.map((tk: Ticket) => (
                <Link key={tk.id} to={`/tickets/${tk.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-canvas-soft">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">#{tk.id} · {ticketTypeLabel[tk.type]} · {tk.customer.name}</div>
                    <div className="truncate text-xs text-ink-mute">{tk.machine.model}{tk.machine.serialNumber ? ` (${tk.machine.serialNumber})` : ''} · {dateTime(tk.createdAt)}</div>
                  </div>
                  <Badge tone={ticketStatusTone[tk.status]}>{ticketStatusLabel[tk.status]}</Badge>
                </Link>
              ))}
            </div>
          )}
        </Card>
        <Card title="أصناف رصيدها قليل" actions={<Link to="/items" className="text-sm text-primary">المخزن</Link>}>
          {data.lowStock.length === 0 ? <Empty>كل الأصناف رصيدها كويس</Empty> : (
            <ul className="divide-y divide-hairline text-sm">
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
