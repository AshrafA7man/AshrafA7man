import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { MachineFormModal } from '../components/MachineForms';
import { MACHINE_KINDS, MachineKindIcon } from '../components/MachineKind';
import { ModelImage } from '../components/ModelPicker';
import { Badge, Button, Card, Empty, Loading, PageHeader, Pagination } from '../components/ui';
import { customerName, date } from '../lib/format';
import { useApi } from '../lib/hooks';
import { machineKindLabel, machineStatusLabel, machineStatusTone, ownershipLabel, ownershipTone } from '../lib/labels';
import type { Machine, MachineStatus, Ownership, Paged } from '../lib/types';

export default function Machines() {
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const status = params.get('status') ?? '';
  const ownership = params.get('ownership') ?? '';
  const kind = params.get('kind') ?? '';
  const { data, isLoading } = useApi<Paged<Machine>>('/machines', { status, ownership, kind, search, page });
  useEffect(() => setPage(1), [status, ownership, kind, search]);
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p); };

  return (
    <>
      <PageHeader title="الماكينات والطابعات" subtitle="الماكينات المسجلة والموافقة على ماكينات الضمان"
        actions={<Button onClick={() => setAdding(true)}><Plus size={16} /> ماكينة جديدة</Button>} />
      <MachineFormModal open={adding} onClose={() => setAdding(false)} />
      <Card>
        <div className="mb-4 grid gap-2 sm:grid-cols-5">
          <input className="input sm:col-span-2" placeholder="بحث: الشاسيه، الموديل، العميل" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="input" value={status} onChange={(e) => set('status', e.target.value)}>
            <option value="">كل الحالات</option>
            {(Object.keys(machineStatusLabel) as MachineStatus[]).map((s) => <option key={s} value={s}>{machineStatusLabel[s]}</option>)}
          </select>
          <select className="input" value={kind} onChange={(e) => set('kind', e.target.value)}>
            <option value="">كل الأجهزة</option>
            {MACHINE_KINDS.map((k) => <option key={k} value={k}>{machineKindLabel[k]}</option>)}
          </select>
          <select className="input" value={ownership} onChange={(e) => set('ownership', e.target.value)}>
            <option value="">ملك وضمان</option>
            {(Object.keys(ownershipLabel) as Ownership[]).map((s) => <option key={s} value={s}>{ownershipLabel[s]}</option>)}
          </select>
        </div>
        {isLoading ? <Loading /> : !data?.items.length ? <Empty /> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>الماكينة</th><th>رقم الشاسيه</th><th>العميل</th><th>الملكية</th><th>الحالة</th><th>الضمان / العقد</th><th>تاريخ التسجيل</th></tr></thead>
              <tbody>
                {data.items.map((m) => (
                  <tr key={m.id}>
                    <td><Link className="inline-flex items-center gap-2 font-medium text-primary" to={`/machines/${m.id}`} title={m.kind ? machineKindLabel[m.kind] : undefined}>{m.catalog?.imageUrl
                      ? <ModelImage url={m.catalog.imageUrl} kind={m.kind} size={32} />
                      : <MachineKindIcon kind={m.kind} size={18} className={m.kind ? 'shrink-0 text-ink-secondary' : 'shrink-0 text-hairline-input'} />} {m.brand} {m.model}</Link></td>
                    <td dir="ltr" className="text-right">{m.serialNumber || '—'}</td>
                    <td>{customerName(m.customer)}</td>
                    <td><Badge tone={ownershipTone[m.ownership]}>{ownershipLabel[m.ownership]}</Badge></td>
                    <td><Badge tone={machineStatusTone[m.status]}>{machineStatusLabel[m.status]}</Badge></td>
                    <td className="text-xs">
                      {m.ownership === 'WARRANTY' && m.warrantyEnd && (m.underWarranty ? `حتى ${date(m.warrantyEnd)}` : <span className="text-danger">منتهي</span>)}
                    </td>
                    <td className="text-xs text-ink-mute">{date(m.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={data.page} pages={data.pages} onChange={setPage} />}
      </Card>
    </>
  );
}
