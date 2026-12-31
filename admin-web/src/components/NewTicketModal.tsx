import { Plus, Search, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAction, useApi, useSameNameCustomers } from '../lib/hooks';
import { machineStatusLabel, machineStatusTone, ownershipLabel } from '../lib/labels';
import type { Machine, MachineKind, Paged, Ticket, TicketType, User } from '../lib/types';
import { MachineKindIcon, MachineKindPicker } from './MachineKind';
import { ModelPicker } from './ModelPicker';
import { Badge, Button, Combo, ErrorBox, Field, Modal, ModalActions, PhoneInput } from './ui';
import { normalizePhone, phoneError } from '../lib/phone';
import { customerName } from '../lib/format';

/** كلمة سر مؤقتة للعميل الجديد (المدير يقدر يغيّرها من صفحة العميل) */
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
  const type: TicketType = 'MAINTENANCE';
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState(''); // عنوان العميل (مطلوب لعمل البلاغ)
  const [technicianId, setTechnicianId] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [created, setCreated] = useState<{ ticketId: number; phone?: string; password?: string } | null>(null);

  // بيانات العميل / الماكينة الجديدة
  const [custQ, setCustQ] = useState('');
  const custQuery = useDebounced(custQ.trim());
  const [existingCustomer, setExistingCustomer] = useState<User | null>(null);
  const [nc, setNc] = useState({ name: '', phone: '', address: '' });
  const [nm, setNm] = useState<{ brand: string; model: string; serialNumber: string; kind: MachineKind | null; catalogId: number | null }>({ brand: '', model: '', serialNumber: '', kind: null, catalogId: null });

  useEffect(() => {
    if (!open) return;
    setMode('search'); setQ(''); setPicked(machine ?? null); setDescription(''); setTechnicianId('');
    setAddress(machine?.customer?.address ?? '');
    setCreated(null); setCustQ(''); setExistingCustomer(null); setShowErrors(false);
    setNc({ name: '', phone: '', address: '' }); setNm({ brand: '', model: '', serialNumber: '', kind: null, catalogId: null });
  }, [open, machine]);

  const { data: results, isFetching } = useApi<Paged<Machine>>(open && mode === 'search' && !picked && query.length >= 2 ? '/machines' : null, { search: query, pageSize: 8 });
  const { data: customers } = useApi<Paged<User & { _count: { machines: number } }>>(open && mode === 'new' && !existingCustomer && custQuery.length >= 2 ? '/customers' : null, { search: custQuery, pageSize: 6 });

  // عميل/ماكينة جديدة: كله بيتحفظ على السيرفر في عملية واحدة، لو جزء فشل مفيش حاجة بتتسجل
  const sameName = useSameNameCustomers(open && mode === 'new' && !existingCustomer ? nc.name : '');
  const submit = useAction(async () => {
    const tech = technicianId ? Number(technicianId) : undefined;
    if (mode === 'new') {
      const r = await api<{ ticketId: number; phone: string | null; password: string | null }>('/tickets/quick', {
        body: {
          type, description, technicianId: tech,
          customerId: existingCustomer?.id,
          address: existingCustomer ? address.trim() : undefined,
          newCustomer: existingCustomer ? undefined : {
            name: nc.name, phone: normalizePhone(nc.phone), address: nc.address.trim(),
          },
          newMachine: { kind: nm.kind ?? undefined, catalogId: nm.catalogId ?? undefined, brand: nm.brand || undefined, model: nm.model, serialNumber: nm.serialNumber.trim() || undefined },
        },
      });
      return { ticketId: r.ticketId, phone: r.phone ?? undefined, password: r.password ?? undefined };
    }
    const t = await api<Ticket>('/tickets', { body: { machineId: picked?.id, type, description, technicianId: tech, address: address.trim() } });
    return { ticketId: t.id };
  }, 'تم إنشاء البلاغ');

  // رسالة واضحة تحت كل حقل ناقص بدل زرار رمادي من غير سبب
  const newCustomer = mode === 'new' && !existingCustomer;
  // العنوان مطلوب: في وضع "جديد" لعميل جديد = nc.address، غير كده = حقل العنوان المشترك
  const addressValue = newCustomer ? nc.address : address;
  const addressShown = mode === 'new' ? !!existingCustomer || newCustomer : !!picked;
  const errors = {
    machine: mode === 'search' && !picked ? 'اختار الماكينة من نتايج البحث' : null,
    name: newCustomer && nc.name.trim().length < 2 ? 'اسم العميل مطلوب' : null,
    phone: newCustomer ? phoneError(nc.phone) : null,
    address: addressShown && addressValue.trim().length < 2 ? 'العنوان مطلوب لعمل البلاغ' : null,
    kind: mode === 'new' && !nm.kind ? 'اختار نوع الجهاز' : null,
    model: mode === 'new' && !nm.model.trim() ? 'الموديل مطلوب' : null,
    serial: mode === 'new' && nm.serialNumber.trim() && nm.serialNumber.trim().length < 3 ? 'رقم الشاسيه 3 حروف على الأقل' : null,
    description: description.trim().length < 2 ? 'وصف المشكلة مطلوب' : null,
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const err = (k: keyof typeof errors) => (showErrors ? errors[k] : null);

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
          <ModalActions>
            <Button variant="secondary" onClick={onClose}>إغلاق</Button>
            <Button onClick={() => { onClose(); nav(`/tickets/${created.ticketId}`); }}>فتح البلاغ</Button>
          </ModalActions>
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
            <button className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 ${mode === 'new' ? 'bg-white font-medium text-ink shadow-level-1' : 'text-ink-mute'}`} onClick={() => setMode('new')}>
              <UserPlus size={15} /> عميل أو ماكينة جديدة
            </button>
          </div>
        )}

        {mode === 'search' && (
          picked ? (
            <>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/30 bg-brand-ice px-4 py-3 text-sm">
                <div>
                  <div className="font-medium text-ink">{picked.brand} {picked.model} {picked.serialNumber && <> — <span dir="ltr">{picked.serialNumber}</span></>}</div>
                  <div className="text-ink-secondary">{customerName(picked.customer)} · {ownershipLabel[picked.ownership]}</div>
                </div>
                {!machine && <Button size="sm" variant="secondary" onClick={() => setPicked(null)}>تغيير</Button>}
              </div>
              <Field label="عنوان العميل *" error={err('address')} hint="لازم للفني يروح للعميل">
                <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} />
              </Field>
            </>
          ) : (
            <Field label="ابحث بالعميل أو التليفون أو رقم الشاسيه أو الموديل" error={err('machine')}>
              <Combo
                autoFocus
                value={q}
                onChange={setQ}
                items={query === q.trim() ? results?.items : undefined}
                loading={isFetching || query !== q.trim()}
                onPick={(m) => { setPicked(m); setAddress(m.customer?.address ?? ''); }}
                getKey={(m) => m.id}
                placeholder="مثلاً: شركة الفجر، 0109...، VIS-2، iR 2502"
                empty={<div className="space-y-2"><div>مفيش ماكينة مطابقة.</div><Button size="sm" variant="secondary" onClick={() => setMode('new')}><Plus size={14} /> سجّل عميل أو ماكينة جديدة</Button></div>}
                renderItem={(m) => (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-ink">{customerName(m.customer)} <span className="num text-xs font-normal text-ink-mute" dir="ltr">{m.customer?.phone}</span></div>
                      <div className="truncate text-xs text-ink-secondary">{m.kind && <MachineKindIcon kind={m.kind} size={13} className="me-1 inline-block align-[-2px]" />}{m.brand} {m.model}{m.serialNumber && <>، <span dir="ltr">{m.serialNumber}</span></>}، {ownershipLabel[m.ownership]}</div>
                    </div>
                    {m.status !== 'ACTIVE' && <Badge tone={machineStatusTone[m.status]}>{machineStatusLabel[m.status]}</Badge>}
                  </div>
                )}
              />
            </Field>
          )
        )}

        {mode === 'new' && (
          <div className="space-y-4 rounded-lg border border-hairline p-4">
            <div className="text-sm font-semibold text-ink">العميل</div>
            {existingCustomer ? (
              <>
                <div className="flex items-center justify-between rounded-lg bg-brand-ice px-3 py-2 text-sm">
                  <span>{existingCustomer.name} <span className="text-ink-mute" dir="ltr">{existingCustomer.phone}</span></span>
                  <Button size="sm" variant="secondary" onClick={() => setExistingCustomer(null)}>تغيير</Button>
                </div>
                <Field label="عنوان العميل *" error={err('address')} hint="لازم للفني يروح للعميل">
                  <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} />
                </Field>
              </>
            ) : (
              <>
                <Field label="عميل موجود؟ ابحث بالاسم أو التليفون (أو سيبه فاضي لعميل جديد)">
                  <Combo
                    value={custQ}
                    onChange={setCustQ}
                    items={custQuery === custQ.trim() ? customers?.items : undefined}
                    loading={custQuery !== custQ.trim()}
                    onPick={(c) => { setExistingCustomer(c); setAddress(c.address ?? ''); }}
                    getKey={(c) => c.id}
                    empty="مفيش عميل بالبيانات دي، كمّل بيانات العميل الجديد تحت"
                    renderItem={(c) => <div className="text-sm text-ink">{c.name} <span className="num text-xs text-ink-mute" dir="ltr">{c.phone}</span></div>}
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="اسم العميل الجديد *" error={err('name')} hint={sameName.length ? <span className="text-warning">⚠ فيه عميل بنفس الاسم ({sameName.map((c) => c.phone).filter(Boolean).join('، ')}). لو هو نفسه، اختاره من البحث فوق.</span> : undefined}><input className="input" value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} /></Field>
                  <Field label="رقم التليفون *" error={err('phone')}><PhoneInput value={nc.phone} invalid={!!err('phone')} onChange={(v) => setNc({ ...nc, phone: v })} /></Field>
                  <div className="sm:col-span-2"><Field label="العنوان *" error={err('address')}><input className="input" value={nc.address} onChange={(e) => setNc({ ...nc, address: e.target.value })} /></Field></div>
                </div>
              </>
            )}
            <div className="border-t border-hairline pt-4 text-sm font-semibold text-ink">الماكينة</div>
            <Field label="اختار الموديل من القايمة" hint="الماركة والموديل والنوع بيتملوا لوحدهم">
              <ModelPicker
                catalogId={nm.catalogId}
                onPick={(m) => setNm({ ...nm, catalogId: m.id, brand: m.brand, model: m.model, kind: m.kind })}
                onClear={() => setNm({ ...nm, catalogId: null })}
              />
            </Field>
            <MachineKindPicker value={nm.kind} onChange={(kind) => setNm({ ...nm, kind })} error={!!err('kind')} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="الماركة"><input className="input" value={nm.brand} onChange={(e) => setNm({ ...nm, brand: e.target.value, catalogId: null })} /></Field>
              <Field label="الموديل *" error={err('model')}><input className="input" value={nm.model} onChange={(e) => setNm({ ...nm, model: e.target.value, catalogId: null })} /></Field>
              <Field label="رقم الشاسيه (اختياري)" error={err('serial')}><input className="input" dir="ltr" value={nm.serialNumber} onChange={(e) => setNm({ ...nm, serialNumber: e.target.value })} /></Field>
            </div>
            <p className="text-xs text-ink-mute">الماكينة بتتسجل "ملك العميل". لو ضمان، عدّلها بعدين من صفحة الماكينة وحط تاريخ الضمان.</p>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="تعيين فني (اختياري)">
            <select className="input" value={technicianId} onChange={(e) => setTechnicianId(e.target.value)}>
              <option value="">بدون تعيين الآن</option>
              {techs.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="وصف المشكلة / الطلب *" error={err('description')}><textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <ErrorBox error={submit.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          {showErrors && hasErrors && <span className="ml-auto self-center text-xs font-medium text-danger">كمّل البيانات المعلّمة بالأحمر</span>}
          <Button loading={submit.isPending} onClick={() => {
            if (hasErrors) { setShowErrors(true); return; }
            submit.mutate(undefined, { onSuccess: (r) => setCreated(r) });
          }}>إنشاء البلاغ</Button>
        </ModalActions>
      </div>
    </Modal>
  );
}
