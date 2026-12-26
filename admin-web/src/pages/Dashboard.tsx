import { Link, useNavigate } from 'react-router-dom';
import { Badge, Card, Empty, Loading } from '../components/ui';
import { useAuth } from '../lib/auth';
import { customerName, dateTime, money, num } from '../lib/format';
import { useApi } from '../lib/hooks';
import { ticketStatusLabel, ticketStatusTone, ticketTypeLabel } from '../lib/labels';
import type { Item, Ticket } from '../lib/types';

export default function Dashboard() {
  const nav = useNavigate();
  const { user } = useAuth();
  const { data, isLoading } = useApi<any>('/dashboard', undefined, { refetchInterval: 30000 });
  if (isLoading || !data) return <Loading />;
  const t = data.tickets;
  // مسار البلاغ الفعلي: كل مرحلة بتودّي على قائمتها
  const stages = [
    { key: 'NEW', label: 'جديد', hint: 'مستني تعيين فني', count: t.NEW, to: '/tickets?status=NEW', urgent: true },
    { key: 'ASSIGNED', label: 'معيّن لفني', hint: 'الفني لسه مبدأش', count: t.ASSIGNED, to: '/tickets?status=ASSIGNED' },
    { key: 'IN_PROGRESS', label: 'جاري العمل', hint: 'الفني عند العميل', count: t.IN_PROGRESS, to: '/tickets?status=IN_PROGRESS' },
    { key: 'DONE', label: 'بانتظار العميل', hint: 'يوافق على الفاتورة', count: t.DONE, to: '/tickets?status=DONE' },
  ];
  const hour = new Date().getHours();
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-ink-mute">{new Date().toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="mt-0.5 text-2xl font-semibold text-ink">{hour < 12 ? 'صباح الخير' : 'مساء الخير'}، {user?.name}</h1>
        </div>
        <div className="flex gap-2">
          <Link to="/reports" className="inline-flex h-9 items-center rounded-lg border border-hairline-input bg-white px-3.5 text-sm font-medium text-ink hover:bg-canvas-soft">التقارير</Link>
          <Link to="/tickets" className="inline-flex h-9 items-center rounded-lg bg-ink px-3.5 text-sm font-medium text-white hover:bg-ink-hover">كل البلاغات</Link>
        </div>
      </div>

      <section className="card overflow-hidden" aria-label="مسار البلاغات">
        <div className="flex items-baseline justify-between px-5 pt-4">
          <h2 className="text-[15px] font-semibold">البلاغات المفتوحة</h2>
          <span className="num text-sm text-ink-mute">{num(t.NEW + t.ASSIGNED + t.IN_PROGRESS + t.DONE)} بلاغ</span>
        </div>
        <ol className="mt-3 grid grid-cols-2 border-t border-hairline lg:grid-cols-4">
          {stages.map((st, i) => {
            const hot = st.urgent && st.count > 0;
            return (
              <li key={st.key} className={`relative border-hairline ${i % 2 === 1 ? 'border-r' : ''} ${i >= 2 ? 'border-t lg:border-t-0' : ''} ${i > 0 ? 'lg:border-r' : ''}`}>
                <button onClick={() => nav(st.to)} className={`block h-full w-full px-5 py-4 text-right transition hover:bg-canvas-soft ${hot ? 'bg-[#fdf3f4]' : ''}`}>
                  <div className={`text-[13px] font-medium ${hot ? 'text-danger' : 'text-ink-secondary'}`}>{st.label}</div>
                  {st.count ? (
                    <div className={`num mt-1 text-[32px] font-semibold leading-none ${hot ? 'text-danger' : 'text-ink'}`}>{num(st.count)}</div>
                  ) : (
                    <div className="mt-1 flex h-8 items-end text-base text-ink-mute">لا يوجد</div>
                  )}
                  <div className="mt-2 text-xs text-ink-mute">{st.hint}</div>
                </button>
                {i < stages.length - 1 && (
                  <span aria-hidden className="absolute -left-[9px] top-1/2 z-10 hidden h-4 w-4 -translate-y-1/2 rotate-45 border-b border-l border-hairline bg-white lg:block" />
                )}
              </li>
            );
          })}
        </ol>
      </section>

      {(() => {
        const w = data.workshop ?? {};
        const cells = [
          { label: 'طلبات جديدة', hint: 'مستنية موافقتك', count: w.REQUESTED ?? 0, to: '/workshop?status=REQUESTED', urgent: true },
          { label: 'في انتظار التسليم', hint: 'العميل لسه مسلّمش', count: w.ACCEPTED ?? 0, to: '/workshop?status=ACCEPTED' },
          { label: 'في الصيانة', hint: 'اتسلمت أو جاري الإصلاح', count: (w.RECEIVED ?? 0) + (w.IN_REPAIR ?? 0), to: '/workshop' },
          { label: 'جاهزة للاستلام', hint: 'مستنية العميل ييجي', count: w.READY ?? 0, to: '/workshop?status=READY' },
          { label: 'عربون للمراجعة', hint: data.pendingDeposits?.count ? money(data.pendingDeposits.total) : 'إيصالات من العملاء', count: data.pendingDeposits?.count ?? 0, to: '/workshop?tab=deposits', urgent: true },
        ];
        return (
          <section className="card mt-4 overflow-hidden" aria-label="الصيانة الداخلية">
            <div className="flex items-baseline justify-between px-5 pt-4">
              <h2 className="text-[15px] font-semibold">الصيانة الداخلية</h2>
              <Link to="/workshop" className="text-sm font-medium text-primary">كل الطلبات</Link>
            </div>
            <div className="mt-3 grid grid-cols-2 border-t border-hairline sm:grid-cols-3 lg:grid-cols-5">
              {cells.map((c) => {
                const hot = c.urgent && c.count > 0;
                return (
                  <button key={c.label} onClick={() => nav(c.to)} className={`border-b border-l border-hairline px-5 py-4 text-right transition hover:bg-canvas-soft ${hot ? 'bg-[#fdf3f4]' : ''}`}>
                    <div className={`text-[13px] font-medium ${hot ? 'text-danger' : 'text-ink-secondary'}`}>{c.label}</div>
                    <div className={`num mt-1 text-2xl font-semibold leading-none ${hot ? 'text-danger' : c.count ? 'text-ink' : 'text-ink-mute'}`}>{num(c.count)}</div>
                    <div className="mt-2 text-xs text-ink-mute">{c.hint}</div>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })()}

      <section className="card mt-4 grid grid-cols-2 lg:grid-cols-5" aria-label="أرقام سريعة">
        {[
          { label: 'فواتير غير مدفوعة', value: money(data.unpaidInvoices.total), to: '/invoices?status=UNPAID' },
          { label: 'المحصّل هذا الشهر', value: money(data.paidThisMonth) },
          { label: 'نقدية مع الفنيين', value: money(data.cashWithTechnicians), to: '/cash' },
          { label: 'ماكينات تنتظر الموافقة', value: data.pendingMachines ? num(data.pendingMachines) : 'لا يوجد', to: '/machines?status=PENDING', warn: data.pendingMachines > 0 },
          { label: 'العملاء / الفنيين', value: `${num(data.customers)} / ${num(data.technicians)}`, to: '/customers' },
        ].map((f, i) => (
          <button key={f.label} disabled={!f.to} onClick={() => f.to && nav(f.to)}
            className={`border-hairline px-5 py-4 text-right transition enabled:hover:bg-canvas-soft ${i % 2 === 1 ? 'border-r' : ''} ${i >= 2 ? 'border-t lg:border-t-0' : ''} ${i > 0 ? 'lg:border-r' : ''}`}>
            <div className="text-[13px] text-ink-mute">{f.label}</div>
            <div className={`num mt-1 text-lg font-semibold ${f.warn ? 'text-warning' : 'text-ink'}`}>{f.value}</div>
          </button>
        ))}
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card title="بلاغات تحتاج تدخّل" className="lg:col-span-2" actions={<Link to="/tickets" className="text-sm text-primary">كل البلاغات</Link>}>
          {data.recentTickets.length === 0 ? <Empty>مفيش بلاغات محتاجة تدخّل</Empty> : (
            <div className="divide-y divide-hairline">
              {data.recentTickets.map((tk: Ticket) => (
                <Link key={tk.id} to={`/tickets/${tk.id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-canvas-soft">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-ink">{customerName(tk.customer)} <span className="font-normal text-ink-mute">— {ticketTypeLabel[tk.type]} #{tk.id}</span></div>
                    <div className="truncate text-xs text-ink-mute">{tk.machine.model}{tk.machine.serialNumber ? ` (${tk.machine.serialNumber})` : ''}، {dateTime(tk.createdAt)}</div>
                  </div>
                  <Badge tone={ticketStatusTone[tk.status]}>{ticketStatusLabel[tk.status]}</Badge>
                </Link>
              ))}
            </div>
          )}
        </Card>
        <Card title="أصناف قربت تخلص" actions={<Link to="/items" className="text-sm text-primary">المخزن</Link>}>
          {data.lowStock.length === 0 && !data.lowStockSupervisors?.length ? <Empty>كل المخازن رصيدها كويس</Empty> : (
            <div className="space-y-4">
              <div>
                <div className="mb-1 text-xs font-semibold text-ink-mute">المخزن الرئيسي</div>
                {data.lowStock.length === 0 ? <div className="py-1 text-sm text-ink-mute">رصيده كويس</div> : (
                  <ul className="divide-y divide-hairline text-sm">
                    {data.lowStock.map((i: Item) => (
                      <li key={i.id} className="flex justify-between py-2">
                        <span>{i.name}</span>
                        <Badge tone={i.warehouseQty === 0 ? 'red' : 'amber'}>{num(i.warehouseQty)} {i.unit}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {(data.lowStockSupervisors ?? []).map((s: { id: number; name: string; items: { id: number; name: string; unit: string; qty: number; minStock: number }[] }) => (
                <div key={s.id}>
                  <Link to={`/technicians/${s.id}`} className="mb-1 block text-xs font-semibold text-ink-mute hover:text-primary">مخزن {s.name}</Link>
                  <ul className="divide-y divide-hairline text-sm">
                    {s.items.map((i) => (
                      <li key={i.id} className="flex justify-between py-2">
                        <span>{i.name}</span>
                        <Badge tone={i.qty === 0 ? 'red' : 'amber'}>{num(i.qty)} {i.unit}</Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
