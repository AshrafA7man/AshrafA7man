import { ReactNode, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Pagination, ModalActions, PhoneInput, PasswordInput } from '../components/ui';
import { normalizePhone, phoneError } from '../lib/phone';
import { rowClick } from '../lib/rowClick';
import { api } from '../lib/api';
import { date } from '../lib/format';
import { useAction, useApi, useSameNameCustomers } from '../lib/hooks';
import { customerTypeLabel, customerTypeText, customerTypeTone } from '../lib/labels';
import type { CustomerType, Paged, User } from '../lib/types';

type CustomerRow = User & { _count: { machines: number; customerTickets: number }; machines: { ownership: string; status: string }[] };

export default function Customers() {
  const nav = useNavigate();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [creating, setCreating] = useState(false);
  const { data, isLoading } = useApi<Paged<CustomerRow>>('/customers', { search, customerType: type, page });
  useEffect(() => setPage(1), [search, type]);

  return (
    <>
      <PageHeader title="العملاء" actions={<Button onClick={() => setCreating(true)}>+ عميل جديد</Button>} />
      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <input className="input max-w-md" placeholder="بحث: الاسم، التليفون، الشركة" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="input max-w-[11rem]" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">كل التصنيفات</option>
            {(Object.keys(customerTypeLabel) as CustomerType[]).map((t) => <option key={t} value={t}>{customerTypeLabel[t]}</option>)}
          </select>
        </div>
        {isLoading ? <Loading /> : !data?.items.length ? <Empty /> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>الاسم</th><th>التصنيف</th><th>التليفون</th><th>الماكينات</th><th>البلاغات</th><th>الحالة</th><th>تاريخ التسجيل</th></tr></thead>
              <tbody>
                {data.items.map((c) => {
                  const pending = c.machines.filter((m) => m.status === 'PENDING').length;
                  return (
                    <tr key={c.id} className="cursor-pointer" onClick={(e) => rowClick(e, () => nav(`/customers/${c.id}`))}>
                      <td><Link className="font-medium text-primary" to={`/customers/${c.id}`}>{c.name}</Link>{c.companyName && <div className="text-xs text-ink-mute">{c.companyName}</div>}</td>
                      <td>{c.customerType ? <Badge tone={customerTypeTone[c.customerType]}>{customerTypeText(c.customerType, c.customerTypeOther)}</Badge> : <span className="text-ink-mute">—</span>}</td>
                      <td dir="ltr" className="text-right">{c.phone}</td>
                      <td>{c._count.machines} {pending > 0 && <Badge tone="amber">{pending} قيد المراجعة</Badge>}</td>
                      <td>{c._count.customerTickets}</td>
                      <td>{c.active ? <Badge tone="green">نشط</Badge> : <Badge tone="gray">موقوف</Badge>}</td>
                      <td className="text-xs text-ink-mute">{date(c.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={data.page} pages={data.pages} onChange={setPage} />}
      </Card>
      <CustomerFormModal open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

export function CustomerFormModal({ open, onClose, customer }: { open: boolean; onClose: () => void; customer?: User }) {
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', phone: '', password: '', address: '', companyName: '', customerType: 'INDIVIDUAL', customerTypeOther: '' });
  useEffect(() => {
    if (open) setF({
      name: customer?.name ?? '', phone: customer?.phone ?? '', password: '', address: customer?.address ?? '', companyName: customer?.companyName ?? '',
      customerType: customer?.customerType ?? 'INDIVIDUAL', customerTypeOther: customer?.customerTypeOther ?? '',
    });
  }, [open, customer]);
  const save = useAction(
    (body: any) => (customer ? api(`/customers/${customer.id}`, { method: 'PATCH', body }) : api<User>('/customers', { body })),
    customer ? 'تم الحفظ' : 'تمت إضافة العميل',
  );
  const set = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  const [showErrors, setShowErrors] = useState(false);
  useEffect(() => { if (open) setShowErrors(false); }, [open]);
  const sameName = useSameNameCustomers(open ? f.name : '', customer?.id);
  const errors = {
    name: f.name.trim().length < 2 ? 'الاسم مطلوب' : null,
    // التعديل: الرقم القديم يفضل مقبول حتى لو مش بالصيغة الجديدة
    phone: customer && normalizePhone(f.phone) === customer.phone ? null : phoneError(f.phone),
    password: !customer && f.password.length < 6 ? 'كلمة السر 6 حروف على الأقل' : null,
    typeOther: f.customerType === 'OTHER' && f.customerTypeOther.trim().length < 2 ? 'اكتب التصنيف' : null,
  };
  const err = (k: keyof typeof errors) => (showErrors ? errors[k] : null);
  return (
    <Modal open={open} onClose={onClose} title={customer ? 'تعديل بيانات العميل' : 'عميل جديد'}>
      <form className="space-y-3" noValidate onSubmit={(e) => {
        e.preventDefault();
        if (Object.values(errors).some(Boolean)) { setShowErrors(true); return; }
        const { password, ...rest } = { ...f, phone: normalizePhone(f.phone) };
        const body = { ...rest, password, customerTypeOther: f.customerType === 'OTHER' ? f.customerTypeOther : undefined };
        const restBody = { ...rest, customerTypeOther: f.customerType === 'OTHER' ? f.customerTypeOther : undefined };
        save.mutate(customer ? restBody : body, { onSuccess: (u: any) => { onClose(); if (!customer) nav(`/customers/${u.id}`); } });
      }}>
        <Field label="الاسم *" error={err('name')} hint={sameName.length ? <span className="text-warning">⚠ فيه عميل بنفس الاسم: {sameName.map((c) => <Link key={c.id} to={`/customers/${c.id}`} target="_blank" className="underline">{c.phone ?? `#${c.id}`}</Link>).reduce<ReactNode[]>((a, x, i) => (i ? [...a, '، ', x] : [x]), [])}. اتأكد إنه مش نفس العميل.</span> : undefined}><input className="input" autoFocus {...set('name')} /></Field>
        <Field label="رقم التليفون *" hint="العميل بيدخل التطبيق بيه" error={err('phone')}>
          <PhoneInput value={f.phone} invalid={!!err('phone')} onChange={(v) => setF({ ...f, phone: v })} />
        </Field>
        {!customer && (
          <Field label="كلمة السر *" error={err('password')}>
            <PasswordInput value={f.password} onChange={(v) => setF({ ...f, password: v })} />
          </Field>
        )}
        <Field label="التصنيف">
          <select className="input" value={f.customerType} onChange={(e) => setF({ ...f, customerType: e.target.value })}>
            {(Object.keys(customerTypeLabel) as CustomerType[]).map((t) => <option key={t} value={t}>{customerTypeLabel[t]}</option>)}
          </select>
        </Field>
        {f.customerType === 'OTHER' && <Field label="اكتب التصنيف *" error={err('typeOther')}><input className="input" {...set('customerTypeOther')} /></Field>}
        <Field label="اسم الشركة / الجهة"><input className="input" {...set('companyName')} /></Field>
        <Field label="العنوان"><input className="input" {...set('address')} /></Field>
        <ErrorBox error={save.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={save.isPending}>حفظ</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

export function ResetPasswordModal({ open, onClose, path }: { open: boolean; onClose: () => void; path: string }) {
  const [password, setPassword] = useState('');
  const reset = useAction((p: string) => api(path, { body: { password: p } }), 'تم تغيير كلمة السر، وهيُطلب تغييرها عند أول دخول');
  return (
    <Modal open={open} onClose={onClose} title="إعادة تعيين كلمة السر">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); reset.mutate(password, { onSuccess: () => { setPassword(''); onClose(); } }); }}>
        <Field label="كلمة السر الجديدة (مؤقتة)"><input className="input" dir="ltr" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={reset.isPending}>حفظ</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
