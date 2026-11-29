import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Pagination } from '../components/ui';
import { api } from '../lib/api';
import { dateTime } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { ownershipLabel, ticketStatusLabel, ticketStatusTone, ticketTypeLabel } from '../lib/labels';
import type { Machine, Paged, Ticket, TicketStatus, TicketType, User } from '../lib/types';

export default function Tickets() {
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const status = params.get('status') ?? '';
  const scope = params.get('scope') ?? (status ? '' : 'open');
  const type = params.get('type') ?? '';
  const technicianId = params.get('technicianId') ?? '';
  const { data: techs } = useApi<User[]>('/technicians');
  const { data, isLoading } = useApi<Paged<Ticket>>('/tickets', { status, scope, type, technicianId, search, page }, { refetchInterval: 30000 });
  useEffect(() => setPage(1), [status, scope, type, technicianId, search]);

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v); else p.delete(k);
    if (k === 'status') p.delete('scope');
    setParams(p);
  };

  return (
    <>
      <PageHeader title="البلاغات" subtitle="طلبات الصيانة والحبر" actions={<Button onClick={() => setCreating(true)}>+ بلاغ جديد</Button>} />
      <Card>
        <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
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
          <select className="input" value={type} onChange={(e) => set('type', e.target.value)}>
            <option value="">كل الأنواع</option>
            <option value="MAINTENANCE">صيانة</option>
            <option value="INK">حبر</option>
          </select>
          <select className="input" value={technicianId} onChange={(e) => set('technicianId', e.target.value)}>
            <option value="">كل الفنيين</option>
            {techs?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        {isLoading ? <Loading /> : !data?.items.length ? <Empty>لا توجد بلاغات</Empty> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>#</th><th>النوع</th><th>العميل</th><th>الماكينة</th><th>الفني</th><th>الحالة</th><th>آخر تحديث</th></tr></thead>
              <tbody>
                {data.items.map((t) => (
                  <tr key={t.id}>
                    <td><Link className="font-semibold text-brand-600" to={`/tickets/${t.id}`}>#{t.id}</Link></td>
                    <td>{ticketTypeLabel[t.type]}</td>
                    <td><div>{t.customer.name}</div><div className="text-xs text-slate-400" dir="ltr">{t.customer.phone}</div></td>
                    <td><div>{t.machine.model}</div><div className="text-xs text-slate-400">{t.machine.serialNumber} · {ownershipLabel[t.machine.ownership]}</div></td>
                    <td>{t.technician?.name ?? <span className="text-slate-400">—</span>}</td>
                    <td><Badge tone={ticketStatusTone[t.status]}>{ticketStatusLabel[t.status]}</Badge></td>
                    <td className="whitespace-nowrap text-xs text-slate-500">{dateTime(t.updatedAt)}</td>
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

function NewTicketModal({ open, onClose, techs, machine }: { open: boolean; onClose: () => void; techs: User[]; machine?: Machine }) {
  const nav = useNavigate();
  const [serial, setSerial] = useState('');
  const [found, setFound] = useState<Machine | null>(machine ?? null);
  const [lookupError, setLookupError] = useState<unknown>(null);
  const [type, setType] = useState<TicketType>('MAINTENANCE');
  const [description, setDescription] = useState('');
  const [technicianId, setTechnicianId] = useState('');
  useEffect(() => { if (open) { setFound(machine ?? null); setSerial(''); setDescription(''); setTechnicianId(''); setLookupError(null); } }, [open, machine]);
  const create = useAction((body: object) => api<Ticket>('/tickets', { body }), 'تم إنشاء البلاغ');

  const lookup = async () => {
    setLookupError(null);
    try { setFound(await api<Machine>(`/machines/by-serial/${encodeURIComponent(serial)}`)); } catch (e) { setFound(null); setLookupError(e); }
  };

  return (
    <Modal open={open} onClose={onClose} title="بلاغ جديد">
      <div className="space-y-3">
        {!machine && (
          <Field label="رقم الشاسيه">
            <div className="flex gap-2">
              <input className="input" dir="ltr" value={serial} onChange={(e) => setSerial(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && lookup()} />
              <Button variant="secondary" onClick={lookup} disabled={!serial}>بحث</Button>
            </div>
          </Field>
        )}
        <ErrorBox error={lookupError} />
        {found && (
          <div className="rounded-lg bg-slate-50 p-3 text-sm">
            <div className="font-medium">{found.model} — {found.serialNumber}</div>
            <div className="text-slate-500">{found.customer?.name} · {ownershipLabel[found.ownership]}</div>
          </div>
        )}
        <Field label="النوع">
          <select className="input" value={type} onChange={(e) => setType(e.target.value as TicketType)}>
            <option value="MAINTENANCE">صيانة</option><option value="INK">حبر</option>
          </select>
        </Field>
        <Field label="الوصف"><textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label="تعيين فني (اختياري)">
          <select className="input" value={technicianId} onChange={(e) => setTechnicianId(e.target.value)}>
            <option value="">بدون تعيين الآن</option>
            {techs.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button
            disabled={!found || description.trim().length < 2}
            loading={create.isPending}
            onClick={() => create.mutate(
              { machineId: found!.id, type, description, technicianId: technicianId ? Number(technicianId) : undefined },
              { onSuccess: (t) => { onClose(); nav(`/tickets/${t.id}`); } },
            )}
          >
            إنشاء
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export { NewTicketModal };
