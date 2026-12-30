import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { rowClick } from '../lib/rowClick';
import { NewTicketModal } from '../components/NewTicketModal';
import { Badge, Button, Card, Empty, Loading, PageHeader, Pagination } from '../components/ui';
import { api } from '../lib/api';
import { customerName, dateTime } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { ownershipLabel, roleLabel, ticketStatusLabel, ticketStatusTone, ticketTypeLabel } from '../lib/labels';
import type { Paged, Ticket, TicketStatus, User } from '../lib/types';

/** لون شارة منشأ البلاغ حسب مين فتحه */
const sourceTone: Record<string, 'blue' | 'green' | 'amber' | 'violet'> = { CUSTOMER: 'blue', TECHNICIAN: 'green', SUPERVISOR: 'amber', ADMIN: 'violet' };

export default function Tickets() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const status = params.get('status') ?? '';
  const scope = params.get('scope') ?? (status ? '' : 'open');
  const type = params.get('type') ?? '';
  const technicianId = params.get('technicianId') ?? '';
  const supervisor = params.get('supervisor') ?? '';
  const { data: techs } = useApi<User[]>('/technicians');
  const { data: sups } = useApi<User[]>('/technicians', { role: 'SUPERVISOR' });
  const { data, isLoading } = useApi<Paged<Ticket>>('/tickets', { status, scope, type, technicianId, supervisor, search, page, sort: 'created' }, { refetchInterval: 30000 });
  useEffect(() => setPage(1), [status, scope, type, technicianId, supervisor, search]);

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v); else p.delete(k);
    if (k === 'status') p.delete('scope');
    setParams(p);
  };

  return (
    <>
      <PageHeader title="البلاغات" subtitle="طلبات الصيانة عند العميل (الفني بيروح للعميل)" actions={<Button onClick={() => setCreating(true)}>+ بلاغ جديد</Button>} />
      <Card>
        <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <input className="input lg:col-span-2" placeholder="بحث: رقم البلاغ، الشاسيه، العميل، التليفون" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="input" value={status || (scope ? `scope:${scope}` : '')} onChange={(e) => {
            const v = e.target.value;
            const p = new URLSearchParams(params);
            p.delete('status'); p.delete('scope');
            if (v.startsWith('scope:')) p.set('scope', v.slice(6)); else if (v) p.set('status', v); else p.set('scope', 'all');
            setParams(p);
          }}>
            <option value="scope:open">كل المفتوحة</option>
            <option value="scope:all">الكل</option>
            {(Object.keys(ticketStatusLabel) as TicketStatus[]).map((s) => <option key={s} value={s}>{ticketStatusLabel[s]}</option>)}
            <option value="scope:closed">المغلقة والملغية</option>
          </select>
          <select className="input" value={technicianId} onChange={(e) => set('technicianId', e.target.value)}>
            <option value="">كل الفنيين</option>
            {techs?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select className="input" value={supervisor} onChange={(e) => set('supervisor', e.target.value)}>
            <option value="">كل المديرين</option>
            <option value="any">المحوّلة لمدير فنيين</option>
            <option value="none">غير المحوّلة لمدير</option>
            {sups?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        {isLoading ? <Loading /> : !data?.items.length ? <Empty>لا توجد بلاغات</Empty> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>#</th><th>النوع</th><th>العميل</th><th>الماكينة</th><th>العطل</th><th>الفني</th><th>منشأ البلاغ</th><th>الحالة</th><th>تاريخ البلاغ</th></tr></thead>
              <tbody>
                {data.items.map((t) => (
                  <tr key={t.id} className="cursor-pointer" onClick={(e) => rowClick(e, () => nav(`/tickets/${t.id}`))}>
                    <td><Link className="font-semibold text-primary" to={`/tickets/${t.id}`}>#{t.id}</Link></td>
                    <td>{ticketTypeLabel[t.type]}</td>
                    <td><div>{customerName(t.customer)}</div><div className="text-xs text-ink-mute" dir="ltr">{t.customer.phone}</div></td>
                    <td><div>{t.machine.model}</div>{(t.machine.serialNumber || t.machine.ownership === 'WARRANTY') && (
                      <div className="text-xs text-ink-mute"><span dir="ltr">{t.machine.serialNumber}</span>{t.machine.serialNumber && t.machine.ownership === 'WARRANTY' ? ' · ' : ''}{t.machine.ownership === 'WARRANTY' ? ownershipLabel.WARRANTY : ''}</div>
                    )}</td>
                    <td className="max-w-xs whitespace-pre-wrap text-sm text-ink-secondary">{t.description || <span className="text-ink-mute">—</span>}</td>
                    <td>{t.technician?.name ?? (['NEW', 'ASSIGNED', 'IN_PROGRESS', 'DONE'].includes(t.status) ? <QuickAssign ticketId={t.id} techs={techs} /> : <span className="text-ink-mute">—</span>)}</td>
                    <td>{t.createdBy
                      ? <><Badge tone={sourceTone[t.createdBy.role] ?? 'gray'}>{roleLabel[t.createdBy.role]}</Badge>{t.createdBy.role !== 'CUSTOMER' && <div className="text-xs text-ink-mute">{t.createdBy.name}</div>}</>
                      : <span className="text-ink-mute">—</span>}</td>
                    <td><Badge tone={ticketStatusTone[t.status]}>{ticketStatusLabel[t.status]}</Badge></td>
                    <td className="whitespace-nowrap text-xs text-ink-mute">{dateTime(t.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={data.page} pages={data.pages} onChange={setPage} />}
      </Card>
      <NewTicketModal open={creating} onClose={() => setCreating(false)} techs={techs ?? []} />
    </>
  );
}

/** تعيين فني للبلاغ مباشرة من القائمة */
function QuickAssign({ ticketId, techs }: { ticketId: number; techs?: User[] }) {
  const assign = useAction((technicianId: number) => api(`/tickets/${ticketId}/assign`, { body: { technicianId } }), 'تم التعيين وإرسال إشعار للفني');
  const active = techs?.filter((x) => x.active) ?? [];
  if (techs && !active.length) return <Link className="text-xs text-warning underline" to="/technicians">ضيف فني الأول</Link>;
  return (
    <select className="input w-36 py-1 text-xs" value="" disabled={assign.isPending} onChange={(e) => e.target.value && assign.mutate(Number(e.target.value))}>
      <option value="">{assign.isPending ? 'جاري التعيين...' : 'عيّن فني...'}</option>
      {active.map((x: any) => <option key={x.id} value={x.id}>{x.name} ({x.openTickets} مفتوح)</option>)}
    </select>
  );
}
