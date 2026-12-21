import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, ModalActions, PhoneInput, PasswordInput } from '../components/ui';
import { normalizePhone, phoneError } from '../lib/phone';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import type { ServiceLocation, User } from '../lib/types';

type TechRow = User & { openTickets: number; waitingCustomer?: number; cashBalance: number };

export default function Technicians() {
  const { data, isLoading } = useApi<TechRow[]>('/technicians', { role: 'all' });
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader title="الفنيين" subtitle="الفني ومدير الفنيين بيدخلوا تطبيق الفني بالإيميل وكلمة السر اللي بتحددها هنا" actions={<Button onClick={() => setCreating(true)}>+ حساب جديد</Button>} />
      <Card>
        {isLoading ? <Loading /> : !data?.length ? <Empty>لم يتم إضافة فنيين بعد</Empty> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>الاسم</th><th>الإيميل</th><th>التليفون</th><th>الفريق</th><th>بلاغات مفتوحة</th><th>نقدية معه</th><th>الحالة</th></tr></thead>
              <tbody>
                {data.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <Link className="font-medium text-primary" to={`/technicians/${t.id}`}>{t.name}</Link>
                      {t.role === 'SUPERVISOR' && <span className="mr-1"><Badge tone="violet">مدير فنيين</Badge></span>}
                    </td>
                    <td dir="ltr" className="text-right">{t.email}</td>
                    <td dir="ltr" className="text-right">{t.phone}</td>
                    <td className="text-sm">
                      {t.role === 'SUPERVISOR'
                        ? <>{t.teamCount ?? 0} فني{t.location && <span className="block text-xs text-ink-mute">نقطة الاستلام: {t.location.name}</span>}</>
                        : t.supervisors?.length
                          ? t.supervisors.map((s, i) => <span key={s.id}>{i > 0 && '، '}<Link className="text-primary" to={`/technicians/${s.id}`}>{s.name}</Link></span>)
                          : <span className="text-ink-mute">—</span>}
                    </td>
                    <td>{t.role === 'SUPERVISOR' ? '—' : t.openTickets}{!!t.waitingCustomer && <span className="block text-xs text-ink-mute">منها {t.waitingCustomer} بانتظار العميل</span>}</td>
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
  const [role, setRole] = useState<'TECHNICIAN' | 'SUPERVISOR'>('TECHNICIAN');
  const [supervisorIds, setSupervisorIds] = useState<number[]>([]);
  const [locationId, setLocationId] = useState('');
  const { data: sups } = useApi<User[]>(open ? '/technicians' : null, { role: 'SUPERVISOR' });
  const { data: locs } = useApi<ServiceLocation[]>(open ? '/service-locations' : null, { all: 'true' });
  useEffect(() => {
    if (open) {
      setF({ name: tech?.name ?? '', email: tech?.email ?? '', phone: tech?.phone ?? '', password: '' });
      setRole(tech?.role === 'SUPERVISOR' ? 'SUPERVISOR' : 'TECHNICIAN');
      setSupervisorIds(tech?.supervisors?.map((s) => s.id) ?? []);
      setLocationId(tech?.location ? String(tech.location.id) : '');
    }
  }, [open, tech]);
  const isSup = role === 'SUPERVISOR';
  const save = useAction(
    (body: any) => (tech ? api(`/technicians/${tech.id}`, { method: 'PATCH', body }) : api('/technicians', { body })),
    tech ? 'تم الحفظ' : 'تم إنشاء حساب الفني',
  );
  const set = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  const [showErrors, setShowErrors] = useState(false);
  useEffect(() => { if (open) setShowErrors(false); }, [open]);
  const phoneErr = tech && normalizePhone(f.phone) === (tech.phone ?? '') ? null : phoneError(f.phone, false);
  return (
    <Modal open={open} onClose={onClose} title={tech ? (isSup ? 'تعديل بيانات مدير الفنيين' : 'تعديل بيانات الفني') : 'حساب جديد'}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (phoneErr) { setShowErrors(true); return; }
        const phone = normalizePhone(f.phone) || undefined;
        const { password, ...rest } = f;
        const links = isSup ? { locationId: locationId ? Number(locationId) : null } : { supervisorIds };
        save.mutate(tech ? { ...rest, phone, ...links } : { ...f, phone, role, ...links }, { onSuccess: onClose });
      }}>
        {!tech && (
          <Field label="نوع الحساب *">
            <div className="grid grid-cols-2 gap-2">
              {([['TECHNICIAN', 'فني', 'بياخد البلاغات ويصلّح'], ['SUPERVISOR', 'مدير فنيين', 'يوزّع البلاغات ويستلم من فريقه']] as const).map(([v, l, d]) => (
                <button type="button" key={v} onClick={() => setRole(v)}
                  className={`rounded-lg border p-2.5 text-right transition ${role === v ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-hairline hover:bg-canvas-soft'}`}>
                  <span className="block text-sm font-semibold">{l}</span>
                  <span className="block text-xs text-ink-mute">{d}</span>
                </button>
              ))}
            </div>
          </Field>
        )}
        <Field label="الاسم *"><input className="input" required {...set('name')} /></Field>
        <Field label="الإيميل *" hint="الفني بيدخل بيه التطبيق"><input className="input" type="email" dir="ltr" required {...set('email')} /></Field>
        <Field label="التليفون (اختياري)" error={showErrors ? phoneErr : null}><PhoneInput value={f.phone} invalid={showErrors && !!phoneErr} onChange={(v) => setF({ ...f, phone: v })} /></Field>
        {isSup ? (
          <Field label="نقطة الاستلام" hint="بيستلم الماكينات ويتابع طلبات الصيانة الداخلية في المكان ده">
            <select className="input" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              <option value="">— من غير نقطة استلام —</option>
              {locs?.map((l) => <option key={l.id} value={l.id}>{l.name}{!l.active ? ' (مقفول)' : ''}</option>)}
            </select>
          </Field>
        ) : (
          <Field label="مديرين الفنيين" hint="تقدر تختار أكتر من مدير. كل مدير يقدر يوزّع على الفني بلاغات ويصرف له عهدة ويستلم منه النقدية. من غير اختيار = تبع الإدارة مباشرة">
            {!sups?.length ? <p className="text-sm text-ink-mute">مفيش مديرين فنيين لسه</p> : (
              <div className="flex flex-wrap gap-2">
                {sups.map((u) => {
                  const on = supervisorIds.includes(u.id);
                  return (
                    <button type="button" key={u.id} aria-pressed={on}
                      onClick={() => setSupervisorIds(on ? supervisorIds.filter((x) => x !== u.id) : [...supervisorIds, u.id])}
                      className={`rounded-full border px-3 py-1.5 text-sm transition ${on ? 'border-primary bg-primary/5 font-medium text-primary ring-1 ring-primary' : 'border-hairline hover:bg-canvas-soft'}`}>
                      {on ? '✓ ' : ''}{u.name}{u.location ? <span className="text-xs text-ink-mute"> · {u.location.name}</span> : null}
                    </button>
                  );
                })}
              </div>
            )}
          </Field>
        )}
        {!tech && <Field label="كلمة سر مؤقتة *" hint="الفني هيُطلب منه تغييرها أول ما يدخل"><PasswordInput required minLength={6} value={f.password} onChange={(v) => setF({ ...f, password: v })} /></Field>}
        <ErrorBox error={save.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={save.isPending}>حفظ</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
