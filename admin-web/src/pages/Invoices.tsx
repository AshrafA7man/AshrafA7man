import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { rowClick } from '../lib/rowClick';
import { Download } from 'lucide-react';
import { Badge, Button, Card, Empty, Loading, PageHeader, Pagination, StatCard, DateInput } from '../components/ui';
import { api } from '../lib/api';
import { downloadCsv } from '../lib/csv';
import { date, money } from '../lib/format';
import { useApi } from '../lib/hooks';
import { invoiceStatusLabel, invoiceStatusTone, invoiceTypeLabel } from '../lib/labels';
import { useToast } from '../components/ui';
import type { Invoice, InvoiceStatus, Paged, User } from '../lib/types';

export default function Invoices() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const status = params.get('status') ?? '';
  const type = params.get('type') ?? '';
  const technicianId = params.get('technicianId') ?? '';
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data: techs } = useApi<User[]>('/technicians');
  const { data, isLoading } = useApi<Paged<Invoice> & { totals: Record<string, number>; outstanding: number }>('/invoices', {
    status, type, technicianId, from: from || undefined, to: to ? `${to}T23:59:59` : undefined, page,
  });
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    setExporting(true);
    try {
      const all: Invoice[] = [];
      for (let p = 1; ; p++) {
        const r = await api<Paged<Invoice>>('/invoices', { query: { status, type, technicianId, from: from || undefined, to: to ? `${to}T23:59:59` : undefined, page: p, pageSize: 200 } });
        all.push(...r.items);
        if (p >= r.pages) break;
      }
      downloadCsv(`فواتير-${new Date().toISOString().slice(0, 10)}`,
        ['رقم الفاتورة', 'التاريخ', 'النوع', 'العميل', 'التليفون', 'الماكينة', 'الفني', 'قبل الخصم', 'الخصم', 'الإجمالي', 'المدفوع', 'الباقي', 'الحالة'],
        all.map((i) => [
          i.number, date(i.createdAt), invoiceTypeLabel[i.type], i.customer.name, i.customer.phone, i.machine ? `${i.machine.model} ${i.machine.serialNumber ?? ''}`.trim() : '',
          i.technician?.name ?? '', Number(i.subtotal), Number(i.discount), Number(i.total), Number(i.paidAmount),
          i.status === 'UNPAID' ? Number(i.total) - Number(i.paidAmount) : 0, invoiceStatusLabel[i.status],
        ]));
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setExporting(false);
    }
  };
  useEffect(() => setPage(1), [status, type, technicianId, from, to]);
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p); };

  return (
    <>
      <PageHeader title="الفواتير" actions={<Button variant="secondary" loading={exporting} onClick={exportCsv}><Download size={15} /> تصدير Excel</Button>} />
      {data && (
        <div className="mb-4 grid grid-cols-3 gap-3">
          <StatCard label="الباقي على العملاء" value={money(data.outstanding ?? 0)} tone="amber" />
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
          <DateInput value={from} onChange={setFrom} max={to || undefined} title="من تاريخ" className="w-40" />
          <DateInput value={to} onChange={setTo} min={from || undefined} title="إلى تاريخ" className="w-40" />
        </div>
        {isLoading ? <Loading /> : !data?.items.length ? <Empty /> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>#</th><th>النوع</th><th>العميل</th><th>الماكينة</th><th>الفني</th><th>الإجمالي</th><th>الحالة</th><th>التاريخ</th></tr></thead>
              <tbody>
                {data.items.map((i) => (
                  <tr key={i.id} className="cursor-pointer" onClick={(e) => rowClick(e, () => nav(`/invoices/${i.id}`))}>
                    <td><Link className="font-semibold text-primary" to={`/invoices/${i.id}`}>#{i.number}</Link></td>
                    <td>{invoiceTypeLabel[i.type]}</td>
                    <td>{i.customer.name}</td>
                    <td className="text-xs">{i.machine ? `${i.machine.model}${i.machine.serialNumber ? ` (${i.machine.serialNumber})` : ''}` : '—'}</td>
                    <td>{i.technician?.name ?? '—'}</td>
                    <td className="font-medium">{money(i.total)}</td>
                    <td>{i.status === 'UNPAID' && Number(i.paidAmount) > 0
                      ? <Badge tone="blue">مدفوعة جزئياً</Badge>
                      : <Badge tone={invoiceStatusTone[i.status]}>{invoiceStatusLabel[i.status]}</Badge>}</td>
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
