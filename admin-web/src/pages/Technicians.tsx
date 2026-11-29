import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader } from '../components/ui';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import type { User } from '../lib/types';

type TechRow = User & { openTickets: number; cashBalance: number };

export default function Technicians() {
  const { data, isLoading } = useApi<TechRow[]>('/technicians');
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader title="الفنيين" subtitle="الفني بيدخل التطبيق بالإيميل وكلمة السر اللي بتحددها هنا" actions={<Button onClick={() => setCreating(true)}>+ فني جديد</Button>} />
      <Card>
        {isLoading ? <Loading /> : !data?.length ? <Empty>لم يتم إضافة فنيين بعد</Empty> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>الاسم</th><th>الإيميل</th><th>التليفون</th><th>بلاغات مفتوحة</th><th>نقدية معه</th><th>الحالة</th></tr></thead>
              <tbody>
                {data.map((t) => (
                  <tr key={t.id}>
                    <td><Link className="font-medium text-brand-600" to={`/technicians/${t.id}`}>{t.name}</Link></td>
                    <td dir="ltr" className="text-right">{t.email}</td>
                    <td dir="ltr" className="text-right">{t.phone}</td>
                    <td>{t.openTickets}</td>
                    <td>{money(t.cashBalance)}</td>
                    <td>
                      {t.active ? <Badge tone="green">نشط</Badge> : <Badge>موقوف</Badge>}
                      {t.mustChangePassword && <span className="mr-1"><Badge tone="amber">لم يغيّر كلمة السر</Badge></span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <TechnicianFormModal open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

export function TechnicianFormModal({ open, onClose, tech }: { open: boolean; onClose: () => void; tech?: User }) {
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' });
  useEffect(() => {
    if (open) setF({ name: tech?.name ?? '', email: tech?.email ?? '', phone: tech?.phone ?? '', password: '' });
  }, [open, tech]);
  const save = useAction(
    (body: any) => (tech ? api(`/technicians/${tech.id}`, { method: 'PATCH', body }) : api('/technicians', { body })),
    tech ? 'تم الحفظ' : 'تم إنشاء حساب الفني',
  );
  const set = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  return (
    <Modal open={open} onClose={onClose} title={tech ? 'تعديل بيانات الفني' : 'فني جديد'}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        const { password, ...rest } = f;
        save.mutate(tech ? { ...rest, phone: rest.phone || undefined } : { ...f, phone: f.phone || undefined }, { onSuccess: onClose });
      }}>
        <Field label="الاسم *"><input className="input" required {...set('name')} /></Field>
        <Field label="الإيميل *" hint="الفني بيدخل بيه التطبيق"><input className="input" type="email" dir="ltr" required {...set('email')} /></Field>
        <Field label="التليفون"><input className="input" dir="ltr" {...set('phone')} /></Field>
        {!tech && <Field label="كلمة سر مؤقتة *" hint="الفني هيُطلب منه تغييرها أول ما يدخل"><input className="input" dir="ltr" required minLength={6} {...set('password')} /></Field>}
        <ErrorBox error={save.error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={save.isPending}>حفظ</Button>
        </div>
      </form>
    </Modal>
  );
}
