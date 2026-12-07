import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { MachineFormModal } from '../components/MachineForms';
import { Badge, Button, Card, Empty, Loading, PageHeader, Pagination } from '../components/ui';
import { date } from '../lib/format';
import { useApi } from '../lib/hooks';
import { machineStatusLabel, machineStatusTone, ownershipLabel, ownershipTone } from '../lib/labels';
import type { Machine, MachineStatus, Ownership, Paged } from '../lib/types';

export default function Machines() {
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const status = params.get('status') ?? '';
  const ownership = params.get('ownership') ?? '';
  const { data, isLoading } = useApi<Paged<Machine>>('/machines', { status, ownership, search, page });
  useEffect(() => setPage(1), [status, ownership, search]);
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p); };

  return (
    <>
      <PageHeader title="الماكينات والطابعات" subtitle="الماكينات المسجلة والموافقة على ماكينات الضمان والإيجار"
        actions={<Button onClick={() => setAdding(true)}><Plus size={16} /> ماكينة جديدة</Button>} />
      <MachineFormModal open={adding} onClose={() => setAdding(false)} />
      <Card>
        <div className="mb-4 grid gap-2 sm:grid-cols-4">
          <input className="input sm:col-span-2" placeholder="بحث: الشاسيه، الموديل، العميل" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="input" value={status} onChange={(e) => set('status', e.target.value)}>
            <option value="">كل الحالات</option>
            {(Object.keys(machineStatusLabel) as MachineStatus[]).map((s) => <option key={s} value={s}>{machineStatusLabel[s]}</option>)}
          </select>
          <select className="input" value={ownership} onChange={(e) => set('ownership', e.target.value)}>
            <option value="">كل الأنواع</option>
            {(Object.keys(ownershipLabel) as Ownership[]).map((s) => <option key={s} value={s}>{ownershipLabel[s]}</option>)}
          </select>
        </div>
        {isLoading ? <Loading /> : !data?.items.length ? <Empty /> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>الماكينة</th><th>رقم الشاسيه</th><th>العميل</th><th>النوع</th><th>الحالة</th><th>الضمان / العقد</th><th>تاريخ التسجيل</th></tr></thead>
              <tbody>
                {data.items.map((m) => (
                  <tr key={m.id}>
                    <td><Link className="font-medium text-primary" to={`/machines/${m.id}`}>{m.brand} {m.model}</Link></td>
                    <td dir="ltr" className="text-right">{m.serialNumber || '—'}</td>
                    <td>{m.customer?.name}</td>
                    <td><Badge tone={ownershipTone[m.ownership]}>{ownershipLabel[m.ownership]}</Badge></td>
                    <td><Badge tone={machineStatusTone[m.status]}>{machineStatusLabel[m.status]}</Badge></td>
                    <td className="text-xs">
                      {m.ownership === 'WARRANTY' && m.warrantyEnd && (m.underWarranty ? `حتى ${date(m.warrantyEnd)}` : <span className="text-danger">منتهي</span>)}
                      {m.ownership === 'RENTAL' && m.contract && `${Number(m.contract.baseFee)} ج.م / ${m.contract.baseCopies} نسخة`}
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
