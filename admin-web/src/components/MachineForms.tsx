import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { isoDate } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { ownershipLabel } from '../lib/labels';
import type { Machine, MachineKind, Ownership, Paged, User } from '../lib/types';
import { MachineKindPicker } from './MachineKind';
import { ModelPicker } from './ModelPicker';
import { Button, Combo, ErrorBox, Field, ImageUpload, Modal, ModalActions, DateInput } from './ui';

/** حقول الضمان لو الماكينة ضمان */
export function OwnershipFields({
  ownership, warranty, setWarranty,
}: {
  ownership: Ownership;
  warranty: { start: string; end: string }; setWarranty: (w: { start: string; end: string }) => void;
}) {
  if (ownership === 'WARRANTY') {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="بداية الضمان"><DateInput value={warranty.start} max={warranty.end || undefined} onChange={(v) => setWarranty({ ...warranty, start: v })} /></Field>
        <Field label="نهاية الضمان *"><DateInput required value={warranty.end} min={warranty.start || undefined} onChange={(v) => setWarranty({ ...warranty, end: v })} /></Field>
      </div>
    );
  }
  return null;
}

/** الموافقة على ماكينة ضمان */
export function ApproveModal({ open, onClose, machine }: { open: boolean; onClose: () => void; machine: Machine }) {
  const [ownership, setOwnership] = useState<Ownership>(machine.ownership);
  const [warranty, setWarranty] = useState({ start: isoDate(machine.warrantyStart ?? new Date()), end: isoDate(machine.warrantyEnd) });
  useEffect(() => { if (open) { setOwnership(machine.ownership); } }, [open, machine]);
  const approve = useAction((body: object) => api(`/machines/${machine.id}/approve`, { body }), 'تمت الموافقة وإرسال إشعار للعميل');

  return (
    <Modal open={open} onClose={onClose} title="الموافقة على الماكينة" wide>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          approve.mutate(
            {
              ownership,
              warrantyStart: ownership === 'WARRANTY' ? warranty.start || undefined : undefined,
              warrantyEnd: ownership === 'WARRANTY' ? warranty.end : undefined,
            },
            { onSuccess: onClose },
          );
        }}
      >
        <Field label="نوع الماكينة" hint="تقدر تغيّر النوع لو العميل اختار غلط">
          <select className="input" value={ownership} onChange={(e) => setOwnership(e.target.value as Ownership)}>
            {(Object.keys(ownershipLabel) as Ownership[]).map((o) => <option key={o} value={o}>{ownershipLabel[o]}</option>)}
          </select>
        </Field>
        <OwnershipFields ownership={ownership} warranty={warranty} setWarranty={setWarranty} />
        <ErrorBox error={approve.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" variant="success" loading={approve.isPending}>موافقة وتفعيل</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

/** إضافة أو تعديل ماكينة من الإدارة */
export function MachineFormModal({ open, onClose, customerId, machine }: { open: boolean; onClose: () => void; customerId?: number; machine?: Machine }) {
  const [f, setF] = useState({ brand: '', model: '', serialNumber: '', location: '', notes: '', testSheetUrl: '' });
  const [ownership, setOwnership] = useState<Ownership>('OWNED');
  const [kind, setKind] = useState<MachineKind | null>(null);
  const [kindErr, setKindErr] = useState(false);
  const [catalogId, setCatalogId] = useState<number | null>(null);
  const [warranty, setWarranty] = useState({ start: '', end: '' });
  // من صفحة الماكينات: المدير بيختار العميل الأول
  const pickCustomer = !machine && !customerId;
  const [custQ, setCustQ] = useState('');
  const [cust, setCust] = useState<{ id: number; name: string; phone?: string | null } | null>(null);
  const [custErr, setCustErr] = useState(false);
  const [custSearch, setCustSearch] = useState('');
  useEffect(() => { const t = setTimeout(() => setCustSearch(custQ.trim()), 300); return () => clearTimeout(t); }, [custQ]);
  const { data: customers } = useApi<Paged<User>>(open && pickCustomer && !cust && custSearch.length >= 2 ? '/customers' : null, { search: custSearch, pageSize: 6 });
  useEffect(() => {
    if (!open) return;
    setCust(null); setCustQ(''); setCustErr(false);
    setF({
      brand: machine?.brand ?? '', model: machine?.model ?? '', serialNumber: machine?.serialNumber ?? '',
      location: machine?.location ?? '', notes: machine?.notes ?? '', testSheetUrl: machine?.testSheetUrl ?? '',
    });
    setOwnership(machine?.ownership ?? 'OWNED');
    setKind(machine?.kind ?? null); setKindErr(false);
    setCatalogId(machine?.catalogId ?? null);
    setWarranty({ start: isoDate(machine?.warrantyStart ?? new Date()), end: isoDate(machine?.warrantyEnd) });
  }, [open, machine]);

  const save = useAction(
    (body: object) => (machine ? api(`/machines/${machine.id}`, { method: 'PATCH', body }) : api<Machine>('/machines/admin', { body: { ...body, customerId: customerId ?? cust?.id } })),
    machine ? 'تم حفظ التعديلات' : 'تمت إضافة الماكينة',
  );
  const set = (k: keyof typeof f) => ({
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setF({ ...f, [k]: e.target.value });
      // لو غيّر الماركة أو الموديل بإيده يبقى مش الموديل اللي في القايمة
      if (k === 'brand' || k === 'model') setCatalogId(null);
    },
  });

  return (
    <Modal open={open} onClose={onClose} title={machine ? 'تعديل الماكينة' : 'إضافة ماكينة'} wide>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (pickCustomer && !cust) { setCustErr(true); return; }
          if (!kind) { setKindErr(true); return; }
          save.mutate(
            {
              ...f,
              brand: f.brand || undefined, location: f.location || undefined, notes: f.notes || undefined, testSheetUrl: f.testSheetUrl || undefined,
              ownership, kind,
              catalogId: machine ? catalogId : catalogId ?? undefined,
              warrantyStart: ownership === 'WARRANTY' ? warranty.start || undefined : undefined,
              warrantyEnd: ownership === 'WARRANTY' ? warranty.end || undefined : undefined,
            },
            { onSuccess: onClose },
          );
        }}
      >
        {pickCustomer && (
          cust ? (
            <div className="flex items-center justify-between rounded-lg bg-brand-ice px-3 py-2 text-sm">
              <span>العميل: <b>{cust.name}</b> <span className="num text-ink-mute" dir="ltr">{cust.phone}</span></span>
              <Button type="button" size="sm" variant="secondary" onClick={() => setCust(null)}>تغيير</Button>
            </div>
          ) : (
            <Field label="العميل *" error={custErr ? 'اختار العميل من نتايج البحث' : null} hint="ابحث بالاسم أو التليفون. عميل جديد؟ ضيفه من صفحة العملاء الأول">
              <Combo
                autoFocus
                value={custQ}
                onChange={setCustQ}
                items={custSearch === custQ.trim() ? customers?.items : undefined}
                loading={custSearch !== custQ.trim()}
                onPick={(c) => { setCust(c); setCustErr(false); }}
                getKey={(c) => c.id}
                empty="مفيش عميل بالبيانات دي"
                renderItem={(c) => <div className="text-sm text-ink">{c.name} <span className="num text-xs text-ink-mute" dir="ltr">{c.phone}</span></div>}
              />
            </Field>
          )
        )}
        <Field label="اختار الموديل من القايمة" hint="الماركة والموديل والنوع بيتملوا لوحدهم">
          <ModelPicker
            catalogId={catalogId}
            onPick={(m) => { setCatalogId(m.id); setF((cur) => ({ ...cur, brand: m.brand, model: m.model })); setKind(m.kind); setKindErr(false); }}
            onClear={() => setCatalogId(null)}
          />
        </Field>
        <MachineKindPicker value={kind} onChange={(k) => { setKind(k); setKindErr(false); }} error={kindErr} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="الماركة"><input className="input" {...set('brand')} /></Field>
          <Field label="الموديل *"><input className="input" required {...set('model')} /></Field>
          <Field label={ownership === 'OWNED' ? 'رقم الشاسيه (اختياري)' : 'رقم الشاسيه *'}><input className="input" dir="ltr" required={ownership !== 'OWNED'} {...set('serialNumber')} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="مكان الماكينة"><input className="input" {...set('location')} /></Field>
          <Field label="الملكية">
            <select className="input" value={ownership} onChange={(e) => setOwnership(e.target.value as Ownership)}>
              {(Object.keys(ownershipLabel) as Ownership[]).map((o) => <option key={o} value={o}>{ownershipLabel[o]}</option>)}
            </select>
          </Field>
        </div>
        <OwnershipFields ownership={ownership} warranty={warranty} setWarranty={setWarranty} />
        <Field label="ملاحظات"><input className="input" {...set('notes')} /></Field>
        <Field label="ورقة التست"><ImageUpload value={f.testSheetUrl} onChange={(u) => setF({ ...f, testSheetUrl: u })} /></Field>
        <ErrorBox error={save.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={save.isPending}>حفظ</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
