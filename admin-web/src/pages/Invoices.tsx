import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge, Card, Empty, Loading, PageHeader, Pagination, StatCard } from '../components/ui';
import { date, money } from '../lib/format';
import { useApi } from '../lib/hooks';
import { invoiceStatusLabel, invoiceStatusTone, invoiceTypeLabel } from '../lib/labels';
import type { Invoice, InvoiceStatus, Paged, User } from '../lib/types';

export default function Invoices() {
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const status = params.get('status') ?? '';
  const type = params.get('type') ?? '';
  const technicianId = params.get('technicianId') ?? '';
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data: techs } = useApi<User[]>('/technicians');
  const { data, isLoading } = useApi<Paged<Invoice> & { totals: Record<string, number> }>('/invoices', {
    status, type, technicianId, from: from || undefined, to: to ? `${to}T23:59:59` : undefined, page,
  });
  useEffect(() => setPage(1), [status, type, technicianId, from, to]);
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p); };

  return (
    <>
      <PageHeader title="الفواتير" />
      {data && (
        <div className="mb-4 grid grid-cols-3 gap-3">
          <StatCard label="غير مدفوعة" value={money(data.totals.UNPAID ?? 0)} tone="amber" />
          <StatCard label="مدفوعة" value={money(data.totals.PAID ?? 0)} tone="green" />
          <StatCard label="ملغية" value={money(data.totals.CANCELLED ?? 0)} tone="gray" />
        </div>
      )}
      <Card>
        <div className="mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <select className="input" value={status} onChange={(e) => set('status', e.target.value)}>
            <option value="">كل الحالات</option>
            {(Object.keys(invoiceStatusLabel) as InvoiceStatus[]).map((s) => <option key={s} value={s}>{invoiceStatusLabel[s]}</option>)}
          </select>
          <select className="input" value={type} onChange={(e) => set('type', e.target.value)}>
            <option value="">كل الأنواع</option><option value="SERVICE">صيانة / حبر</option><option value="RENTAL">إيجار</option>
          </select>
          <select className="input" value={technicianId} onChange={(e) => set('technicianId', e.target.value)}>
            <option value="">كل الفنيين</option>
            {techs?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} title="من تاريخ" />
          <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} title="إلى تاريخ" />
        </div>
        {isLoading ? <Loading /> : !data?.items.length ? <Empty /> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>#</th><th>النوع</th><th>العميل</th><th>الماكينة</th><th>الفني</th><th>الإجمالي</th><th>الحالة</th><th>التاريخ</th></tr></thead>
              <tbody>
                {data.items.map((i) => (
                  <tr key={i.id}>
                    <td><Link className="font-semibold text-primary" to={`/invoices/${i.id}`}>#{i.id}</Link></td>
                    <td>{invoiceTypeLabel[i.type]}</td>
                    <td>{i.customer.name}</td>
                    <td className="text-xs">{i.machine ? `${i.machine.model}${i.machine.serialNumber ? ` (${i.machine.serialNumber})` : ''}` : '—'}</td>
                    <td>{i.technician?.name ?? '—'}</td>
                    <td className="font-medium">{money(i.total)}</td>
                    <td><Badge tone={invoiceStatusTone[i.status]}>{invoiceStatusLabel[i.status]}</Badge></td>
                    <td className="text-xs text-ink-mute">{date(i.createdAt)}</td>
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
