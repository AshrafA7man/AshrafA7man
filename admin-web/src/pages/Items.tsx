import { useEffect, useState } from 'react';
import CustodyModal from '../components/CustodyModal';
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, ModalActions } from '../components/ui';
import { api } from '../lib/api';
import { money, num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { itemKindLabel } from '../lib/labels';
import type { Item, ItemKind } from '../lib/types';

export default function Items() {
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const { data, isLoading } = useApi<Item[]>('/items', { search, kind, includeInactive: showInactive ? 'true' : undefined });
  const [editing, setEditing] = useState<Item | 'new' | null>(null);
  const [stock, setStock] = useState<Item | null>(null);
  const [issue, setIssue] = useState<Item | null>(null);

  return (
    <>
      <PageHeader title="المخزن" subtitle="قطع الغيار والحبر. ضيف الصنف ورصيده، وبعدين اصرفه للفنيين" actions={<Button onClick={() => setEditing('new')}>+ صنف جديد</Button>} />
      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <input className="input max-w-xs" placeholder="بحث بالاسم أو الكود" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="input max-w-[10rem]" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">كل الأنواع</option>
            {(Object.keys(itemKindLabel) as ItemKind[]).map((k) => <option key={k} value={k}>{itemKindLabel[k]}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> عرض الموقوفة</label>
        </div>
        {isLoading ? <Loading /> : !data?.length ? <Empty /> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>الصنف</th><th>الكود</th><th>النوع</th><th>سعر البيع</th><th>التكلفة</th><th>في المخزن</th><th>في مخازن المديرين</th><th>في عهدة الفنيين</th><th /></tr></thead>
              <tbody>
                {data.map((i) => (
                  <tr key={i.id} className={i.active ? '' : 'opacity-50'}>
                    <td className="font-medium">{i.name}</td>
                    <td dir="ltr" className="text-right text-xs">{i.sku}</td>
                    <td>{itemKindLabel[i.kind]}</td>
                    <td>{Number(i.price) > 0 ? money(i.price) : <span className="text-ink-mute">حر</span>}</td>
                    <td className="text-ink-mute">{Number(i.cost ?? 0) > 0 ? money(i.cost!) : '—'}</td>
                    <td><Badge tone={i.warehouseQty === 0 ? 'red' : i.warehouseQty <= 5 ? 'amber' : 'green'}>{num(i.warehouseQty)} {i.unit}</Badge></td>
                    <td>{num(i.inSupervisorsQty ?? 0)}</td>
                    <td>{num(i.inCustodyQty)}</td>
                    <td className="whitespace-nowrap">
                      <Button size="sm" onClick={() => setIssue(i)} disabled={!i.active || i.warehouseQty <= 0} title={!i.active ? 'الصنف موقوف' : i.warehouseQty <= 0 ? 'رصيد المخزن صفر' : undefined}>صرف لفني</Button>{' '}
                      <Button size="sm" variant="secondary" onClick={() => setStock(i)}>رصيد</Button>{' '}
                      <Button size="sm" variant="ghost" onClick={() => setEditing(i)}>تعديل</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <ItemModal open={!!editing} onClose={() => setEditing(null)} item={editing === 'new' ? undefined : editing ?? undefined} />
      <StockModal item={stock} onClose={() => setStock(null)} />
      <CustodyModal open={!!issue} onClose={() => setIssue(null)} mode="issue" initialItemId={issue?.id} />
    </>
  );
}

function ItemModal({ open, onClose, item }: { open: boolean; onClose: () => void; item?: Item }) {
  const [f, setF] = useState({ name: '', sku: '', kind: 'PART' as ItemKind, unit: 'قطعة', price: '', cost: '', warehouseQty: '0', active: true });
  useEffect(() => {
    if (open) setF({
      name: item?.name ?? '', sku: item?.sku ?? '', kind: item?.kind ?? 'PART', unit: item?.unit ?? 'قطعة',
      price: item ? String(Number(item.price)) : '', cost: item ? String(Number(item.cost ?? 0)) : '', warehouseQty: '0', active: item?.active ?? true,
    });
  }, [open, item]);
  const save = useAction(
    (body: any) => (item ? api(`/items/${item.id}`, { method: 'PATCH', body }) : api('/items', { body })),
    'تم الحفظ',
  );
  return (
    <Modal open={open} onClose={onClose} title={item ? 'تعديل صنف' : 'صنف جديد'}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        const body: any = { name: f.name, sku: f.sku || undefined, kind: f.kind, unit: f.unit, price: Number(f.price) || 0, cost: Number(f.cost) || 0 };
        if (item) body.active = f.active; else body.warehouseQty = Number(f.warehouseQty);
        save.mutate(body, { onSuccess: onClose });
      }}>
        <Field label="الاسم *"><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الكود"><input className="input" dir="ltr" value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} /></Field>
          <Field label="النوع">
            <select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as ItemKind })}>
              {(Object.keys(itemKindLabel) as ItemKind[]).map((k) => <option key={k} value={k}>{itemKindLabel[k]}</option>)}
            </select>
          </Field>
          <Field label="الوحدة"><input className="input" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field>
          <Field label="سعر البيع" hint="اختياري. لو اتحدد، الفني ميقدرش يبيع بأقل منه (يقدر يزوّد)"><input className="input" type="number" min={0} step="0.01" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
          <Field label="سعر التكلفة" hint={Number(f.price) > 0 && f.cost !== '' ? `الربح في الوحدة ${money(Number(f.price) - Number(f.cost))}` : 'بيستخدم في حساب الربح في التقارير'}>
            <input className="input" type="number" min={0} step="0.01" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} />
          </Field>
          {!item && <Field label="الكمية الافتتاحية"><input className="input" type="number" min={0} value={f.warehouseQty} onChange={(e) => setF({ ...f, warehouseQty: e.target.value })} /></Field>}
        </div>
        {item && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> الصنف نشط</label>}
        <ErrorBox error={save.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={save.isPending}>حفظ</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function StockModal({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const [mode, setMode] = useState<'add' | 'sub'>('add');
  const [qty, setQty] = useState('');
  useEffect(() => { setQty(''); setMode('add'); }, [item]);
  const adjust = useAction((body: object) => api(`/items/${item!.id}/stock`, { body }), 'تم تحديث الرصيد');
  return (
    <Modal open={!!item} onClose={onClose} title={`تعديل رصيد: ${item?.name ?? ''}`}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        adjust.mutate({ delta: (mode === 'add' ? 1 : -1) * Number(qty) }, { onSuccess: onClose });
      }}>
        <div className="text-sm text-ink-mute">الرصيد الحالي: <b>{num(item?.warehouseQty)}</b></div>
        <div className="flex gap-2">
          <Button type="button" variant={mode === 'add' ? 'success' : 'secondary'} onClick={() => setMode('add')}>إضافة (توريد)</Button>
          <Button type="button" variant={mode === 'sub' ? 'danger' : 'secondary'} onClick={() => setMode('sub')}>خصم (تالف / تسوية)</Button>
        </div>
        <Field label="الكمية"><input className="input" type="number" min={1} required value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={adjust.isPending}>حفظ</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
