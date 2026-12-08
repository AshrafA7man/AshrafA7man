import { PackageMinus, PackagePlus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import CustodyModal from '../components/CustodyModal';
import { Badge, Button, Card, Empty, Loading, PageHeader, Pagination, StatCard } from '../components/ui';
import { dateTime, money, num } from '../lib/format';
import { useApi } from '../lib/hooks';
import { custodyIn, custodyTypeLabel } from '../lib/labels';
import type { Paged, User } from '../lib/types';

interface Summary { id: number; name: string; active: boolean; role?: string; totalQty: number; value: number; items: { itemId: number; name: string; unit: string; qty: number }[] }

export default function Custody() {
  const { data, isLoading } = useApi<Summary[]>('/custody/summary');
  const { data: techs } = useApi<User[]>('/technicians', { role: 'all' });
  const [page, setPage] = useState(1);
  const [techFilter, setTechFilter] = useState('');
  const { data: moves } = useApi<Paged<any>>('/custody/movements', { technicianId: techFilter, page, pageSize: 15 });
  const [modal, setModal] = useState<{ mode: 'issue' | 'return'; technicianId?: number } | null>(null);

  const totalValue = data?.reduce((s, t) => s + t.value, 0) ?? 0;
  const totalQty = data?.reduce((s, t) => s + t.totalQty, 0) ?? 0;

  return (
    <>
      <PageHeader
        title="العهد"
        subtitle="صرف قطع الغيار والحبر من المخزن للفنيين، والمرتجع، وكل الحركات"
        actions={
          <>
            <Button onClick={() => setModal({ mode: 'issue' })}><PackagePlus size={16} /> صرف عهدة لفني</Button>
            <Button variant="secondary" onClick={() => setModal({ mode: 'return' })}><PackageMinus size={16} /> مرتجع للمخزن</Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="قيمة العهد مع الفنيين" value={money(totalValue)} tone="blue" />
        <StatCard label="عدد القطع مع الفنيين" value={num(totalQty)} tone="violet" />
        <StatCard label="فنيين معاهم عهدة" value={`${num(data?.filter((t) => t.totalQty > 0).length ?? 0)} / ${num(data?.length ?? 0)}`} tone="gray" />
      </div>

      <Card title="عهدة كل فني">
        {isLoading ? <Loading /> : !data?.length ? <Empty>لم يتم إضافة فنيين بعد. ضيف فني من صفحة <Link className="text-primary" to="/technicians">الفنيين</Link>.</Empty> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>الفني</th><th>الأصناف اللي معاه</th><th>عدد القطع</th><th>القيمة</th><th /></tr></thead>
              <tbody>
                {data.map((t) => (
                  <tr key={t.id}>
                    <td><Link className="font-medium text-primary" to={`/technicians/${t.id}`}>{t.name}</Link>{t.role === 'SUPERVISOR' && <span className="mr-1"><Badge tone="violet">مدير فنيين</Badge></span>}{!t.active && <span className="mr-1"><Badge>موقوف</Badge></span>}</td>
                    <td className="max-w-md">
                      {t.items.length ? (
                        <div className="flex flex-wrap gap-1">
                          {t.items.map((i) => <span key={i.itemId} className="num rounded-full bg-canvas-soft px-2 py-0.5 text-xs text-ink-secondary">{i.name} × {num(i.qty)}</span>)}
                        </div>
                      ) : <span className="text-ink-mute">العهدة فاضية</span>}
                    </td>
                    <td className="num">{num(t.totalQty)}</td>
                    <td className="num font-medium">{money(t.value)}</td>
                    <td className="whitespace-nowrap">
                      <Button size="sm" onClick={() => setModal({ mode: 'issue', technicianId: t.id })} disabled={!t.active} title={!t.active ? 'حساب الفني موقوف' : undefined}>صرف</Button>{' '}
                      <Button size="sm" variant="secondary" onClick={() => setModal({ mode: 'return', technicianId: t.id })} disabled={!t.totalQty} title={!t.totalQty ? 'عهدة الفني فاضية' : undefined}>مرتجع</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="سجل الحركات" className="mt-4"
        actions={
          <select className="input w-44" value={techFilter} onChange={(e) => { setTechFilter(e.target.value); setPage(1); }}>
            <option value="">كل الفنيين</option>
            {techs?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        }>
        {!moves?.items.length ? <Empty>لا توجد حركات</Empty> : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>النوع</th><th>الفني</th><th>الصنف</th><th>الكمية</th><th>بواسطة</th><th>التاريخ</th><th>ملاحظة</th></tr></thead>
                <tbody>
                  {moves.items.map((m) => {
                    const plus = custodyIn(m.type);
                    return (
                      <tr key={m.id}>
                        <td><Badge tone={plus ? 'green' : m.type === 'CONSUME' ? 'blue' : 'gray'}>{custodyTypeLabel[m.type]}</Badge></td>
                        <td>{m.technician.name}{m.peer && <span className="block text-xs text-ink-mute">{m.type === 'TRANSFER_IN' ? 'من' : 'لـ'} {m.peer.name}</span>}</td>
                        <td>{m.item.name}</td>
                        <td className="num">{plus ? '+' : '−'}{num(m.qty)}</td>
                        <td>{m.createdBy.name}</td>
                        <td className="text-xs text-ink-mute">{dateTime(m.createdAt)}</td>
                        <td className="text-xs">{m.invoice ? <Link className="text-primary" to={`/invoices/${m.invoice.id}`}>{m.note}</Link> : m.note}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={moves.page} pages={moves.pages} onChange={setPage} />
          </>
        )}
      </Card>

      <CustodyModal open={!!modal} onClose={() => setModal(null)} mode={modal?.mode ?? 'issue'} technicianId={modal?.technicianId} />
    </>
  );
}
