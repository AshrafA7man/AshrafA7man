import { Plus, Search, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAction, useApi } from '../lib/hooks';
import { customerTypeLabel, machineStatusLabel, machineStatusTone, ownershipLabel } from '../lib/labels';
import type { CustomerType, Machine, Paged, Ticket, TicketType, User } from '../lib/types';
import { Badge, Button, ErrorBox, Field, Modal } from './ui';

/** كلمة سر مؤقتة للعميل الجديد (المدير يقدر يغيّرها من صفحة العميل) */
const tempPassword = () => Math.random().toString(36).slice(2, 6) + Math.floor(1000 + Math.random() * 9000);

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/**
 * بلاغ جديد من الإدارة: بحث بالعميل أو التليفون أو الشاسيه أو الموديل،
 * أو تسجيل عميل / ماكينة جديدة وفتح البلاغ في خطوة واحدة.
 */
export function NewTicketModal({ open, onClose, techs, machine }: { open: boolean; onClose: () => void; techs: User[]; machine?: Machine }) {
  const nav = useNavigate();
  const [mode, setMode] = useState<'search' | 'new'>('search');
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim());
  const [picked, setPicked] = useState<Machine | null>(machine ?? null);
  const [type, setType] = useState<TicketType>('MAINTENANCE');
  const [description, setDescription] = useState('');
  const [technicianId, setTechnicianId] = useState('');
  const [created, setCreated] = useState<{ ticketId: number; phone?: string; password?: string } | null>(null);

  // بيانات العميل / الماكينة الجديدة
  const [custQ, setCustQ] = useState('');
  const custQuery = useDebounced(custQ.trim());
  const [existingCustomer, setExistingCustomer] = useState<User | null>(null);
  const [nc, setNc] = useState({ name: '', phone: '', customerType: 'INDIVIDUAL' as CustomerType, customerTypeOther: '', address: '' });
  const [nm, setNm] = useState({ brand: '', model: '', serialNumber: '' });

  useEffect(() => {
    if (!open) return;
    setMode('search'); setQ(''); setPicked(machine ?? null); setType('MAINTENANCE'); setDescription(''); setTechnicianId('');
    setCreated(null); setCustQ(''); setExistingCustomer(null);
    setNc({ name: '', phone: '', customerType: 'INDIVIDUAL', customerTypeOther: '', address: '' }); setNm({ brand: '', model: '', serialNumber: '' });
  }, [open, machine]);

  const { data: results, isFetching } = useApi<Paged<Machine>>(open && mode === 'search' && !picked && query.length >= 2 ? '/machines' : null, { search: query, pageSize: 8 });
  const { data: customers } = useApi<Paged<User & { _count: { machines: number } }>>(open && mode === 'new' && !existingCustomer && custQuery.length >= 2 ? '/customers' : null, { search: custQuery, pageSize: 6 });

  const submit = useAction(async () => {
    let machineId = picked?.id;
    let creds: { phone?: string; password?: string } = {};
    if (mode === 'new') {
      let customerId = existingCustomer?.id;
      if (!customerId) {
        const password = tempPassword();
        const c = await api<User>('/customers', {
          body: { ...nc, customerTypeOther: nc.customerType === 'OTHER' ? nc.customerTypeOther : undefined, address: nc.address || undefined, password },
        });
        customerId = c.id;
        creds = { phone: c.phone ?? undefined, password };
      }
      const m = await api<Machine>('/machines/admin', {
        body: { customerId, brand: nm.brand || undefined, model: nm.model, serialNumber: nm.serialNumber.trim() || undefined, ownership: 'OWNED' },
      });
      machineId = m.id;
    }
    const t = await api<Ticket>('/tickets', { body: { machineId, type, description, technicianId: technicianId ? Number(technicianId) : undefined } });
    return { ticketId: t.id, ...creds };
  }, 'تم إنشاء البلاغ');

  const canSubmit = description.trim().length >= 2 && (
    mode === 'search' ? !!picked
      : (existingCustomer || (nc.name.trim().length >= 2 && nc.phone.trim().length >= 8 && (nc.customerType !== 'OTHER' || nc.customerTypeOther.trim().length >= 2)))
        && nm.model.trim() && (!nm.serialNumber.trim() || nm.serialNumber.trim().length >= 3)
  );

  if (created) {
    return (
      <Modal open={open} onClose={onClose} title="تم إنشاء البلاغ">
        <div className="space-y-4">
          <div className="rounded-lg bg-success/10 px-4 py-3 text-sm text-success">تم فتح البلاغ #{created.ticketId} بنجاح.</div>
          {created.password && (
            <div className="rounded-lg border border-hairline bg-canvas-soft p-4 text-sm">
              <div className="mb-2 font-semibold text-ink">بيانات دخول العميل لتطبيق العملاء</div>
              <div>رقم التليفون: <b dir="ltr" className="num">{created.phone}</b></div>
              <div>كلمة السر المؤقتة: <b dir="ltr" className="num">{created.password}</b></div>
              <div className="mt-2 text-xs text-ink-mute">ابعتهاله دلوقتي، لأنها مش هتظهر تاني. تقدر تغيّرها في أي وقت من صفحة العميل.</div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>إغلاق</Button>
            <Button onClick={() => { onClose(); nav(`/tickets/${created.ticketId}`); }}>فتح البلاغ</Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open={open} onClose={onClose} title="بلاغ جديد" wide>
      <div className="space-y-4">
        {!machine && (
          <div className="flex rounded-full border border-hairline bg-canvas-soft p-1 text-sm">
            <button className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 ${mode === 'search' ? 'bg-white font-medium text-ink shadow-level-1' : 'text-ink-mute'}`} onClick={() => setMode('search')}>
              <Search size={15} /> عميل / ماكينة مسجلة
            </button>
            <button className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 ${mode === 'new' ? 'bg-white font-medium text-ink shadow-level-1' : 'text-ink-mute'}`} onClick={() => { setMode('new'); setPicked(null); }}>
              <UserPlus size={15} /> عميل أو ماكينة جديدة
            </button>
          </div>
        )}

        {mode === 'search' && (
          picked ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/30 bg-brand-ice px-4 py-3 text-sm">
              <div>
                <div className="font-medium text-ink">{picked.brand} {picked.model} {picked.serialNumber && <> — <span dir="ltr">{picked.serialNumber}</span></>}</div>
                <div className="text-ink-secondary">{picked.customer?.name} · {ownershipLabel[picked.ownership]}</div>
              </div>
              {!machine && <Button size="sm" variant="secondary" onClick={() => setPicked(null)}>تغيير</Button>}
            </div>
          ) : (
            <div>
              <Field label="ابحث بالعميل أو التليفون أو رقم الشاسيه أو الموديل">
                <input className="input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="مثلاً: شركة الفجر، 0109...، VIS-2، iR 2502" />
              </Field>
              {query.length >= 2 && (
                <div className="mt-2 max-h-64 overflow-y-auto rounded-lg border border-hairline">
                  {isFetching && !results ? <div className="p-4 text-center text-sm text-ink-mute">جاري البحث...</div> : !results?.items.length ? (
                    <div className="space-y-2 p-4 text-center text-sm text-ink-mute">
                      <div>مفيش ماكينة مطابقة.</div>
                      <Button size="sm" variant="secondary" onClick={() => setMode('new')}><Plus size={14} /> سجّل عميل أو ماكينة جديدة</Button>
                    </div>
                  ) : results.items.map((m) => (
                    <button key={m.id} onClick={() => setPicked(m)} className="flex w-full items-center justify-between gap-3 border-b border-hairline px-4 py-2.5 text-right last:border-0 hover:bg-brand-ice/50">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-ink">{m.customer?.name} <span className="text-xs font-normal text-ink-mute" dir="ltr">{m.customer?.phone}</span></div>
                        <div className="truncate text-xs text-ink-secondary">{m.brand} {m.model} {m.serialNumber && <> · <span dir="ltr">{m.serialNumber}</span></>} · {ownershipLabel[m.ownership]}</div>
                      </div>
                      {m.status !== 'ACTIVE' && <Badge tone={machineStatusTone[m.status]}>{machineStatusLabel[m.status]}</Badge>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        )}

        {mode === 'new' && (
          <div className="space-y-4 rounded-lg border border-hairline p-4">
            <div className="text-sm font-semibold text-ink">العميل</div>
            {existingCustomer ? (
              <div className="flex items-center justify-between rounded-lg bg-brand-ice px-3 py-2 text-sm">
                <span>{existingCustomer.name} <span className="text-ink-mute" dir="ltr">{existingCustomer.phone}</span></span>
                <Button size="sm" variant="secondary" onClick={() => setExistingCustomer(null)}>تغيير</Button>
              </div>
            ) : (
              <>
                <Field label="عميل موجود؟ ابحث بالاسم أو التليفون (أو سيبه فاضي لعميل جديد)">
                  <input className="input" value={custQ} onChange={(e) => setCustQ(e.target.value)} />
                </Field>
                {!!customers?.items.length && (
                  <div className="flex flex-wrap gap-1.5">
                    {customers.items.map((c) => (
                      <button key={c.id} onClick={() => setExistingCustomer(c)} className="rounded-full border border-hairline bg-white px-3 py-1 text-xs hover:border-primary">
                        {c.name} <span className="text-ink-mute" dir="ltr">{c.phone}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="اسم العميل الجديد *"><input className="input" value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} /></Field>
                  <Field label="رقم التليفون *"><input className="input" dir="ltr" value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} /></Field>
                  <Field label="التصنيف">
                    <select className="input" value={nc.customerType} onChange={(e) => setNc({ ...nc, customerType: e.target.value as CustomerType })}>
                      {(Object.keys(customerTypeLabel) as CustomerType[]).map((t) => <option key={t} value={t}>{customerTypeLabel[t]}</option>)}
                    </select>
                  </Field>
                  {nc.customerType === 'OTHER'
                    ? <Field label="اكتب التصنيف *"><input className="input" value={nc.customerTypeOther} onChange={(e) => setNc({ ...nc, customerTypeOther: e.target.value })} /></Field>
                    : <Field label="العنوان"><input className="input" value={nc.address} onChange={(e) => setNc({ ...nc, address: e.target.value })} /></Field>}
                </div>
              </>
            )}
            <div className="border-t border-hairline pt-4 text-sm font-semibold text-ink">الماكينة</div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="الماركة"><input className="input" value={nm.brand} onChange={(e) => setNm({ ...nm, brand: e.target.value })} /></Field>
              <Field label="الموديل *"><input className="input" value={nm.model} onChange={(e) => setNm({ ...nm, model: e.target.value })} /></Field>
              <Field label="رقم الشاسيه (اختياري)"><input className="input" dir="ltr" value={nm.serialNumber} onChange={(e) => setNm({ ...nm, serialNumber: e.target.value })} /></Field>
            </div>
            <p className="text-xs text-ink-mute">الماكينة بتتسجل "ملك العميل". لو ضمان أو إيجار، عدّلها بعدين من صفحة الماكينة وحط تاريخ الضمان أو بيانات العقد.</p>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="النوع">
            <select className="input" value={type} onChange={(e) => setType(e.target.value as TicketType)}>
              <option value="MAINTENANCE">صيانة</option><option value="INK">حبر</option>
            </select>
          </Field>
          <Field label="تعيين فني (اختياري)">
            <select className="input" value={technicianId} onChange={(e) => setTechnicianId(e.target.value)}>
              <option value="">بدون تعيين الآن</option>
              {techs.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="وصف المشكلة / الطلب *"><textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <ErrorBox error={submit.error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button disabled={!canSubmit} loading={submit.isPending} onClick={() => submit.mutate(undefined, { onSuccess: (r) => setCreated(r) })}>إنشاء البلاغ</Button>
        </div>
      </div>
    </Modal>
  );
}
