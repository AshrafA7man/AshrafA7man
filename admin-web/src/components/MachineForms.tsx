import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { isoDate } from '../lib/format';
import { useAction } from '../lib/hooks';
import { ownershipLabel } from '../lib/labels';
import type { Machine, Ownership } from '../lib/types';
import { Button, ErrorBox, Field, ImageUpload, Modal } from './ui';

export interface ContractForm { baseFee: string; baseCopies: string; extraCopyPrice: string; initialCounter: string; startDate: string; endDate: string }

export const contractFrom = (m?: Machine | null): ContractForm => ({
  baseFee: m?.contract ? String(Number(m.contract.baseFee)) : '',
  baseCopies: m?.contract ? String(m.contract.baseCopies) : '',
  extraCopyPrice: m?.contract ? String(Number(m.contract.extraCopyPrice)) : '',
  initialCounter: m?.contract ? String(m.contract.initialCounter) : String(m?.meterReadings?.[0]?.counter ?? ''),
  startDate: isoDate(m?.contract?.startDate ?? new Date()),
  endDate: isoDate(m?.contract?.endDate),
});

export const contractPayload = (c: ContractForm) => ({
  baseFee: Number(c.baseFee),
  baseCopies: Number(c.baseCopies),
  extraCopyPrice: Number(c.extraCopyPrice),
  initialCounter: c.initialCounter ? Number(c.initialCounter) : 0,
  startDate: c.startDate,
  endDate: c.endDate || undefined,
});

/** حقول عقد الإيجار والضمان حسب نوع الماكينة */
export function OwnershipFields({
  ownership, contract, setContract, warranty, setWarranty,
}: {
  ownership: Ownership;
  contract: ContractForm; setContract: (c: ContractForm) => void;
  warranty: { start: string; end: string }; setWarranty: (w: { start: string; end: string }) => void;
}) {
  const c = (k: keyof ContractForm) => ({ value: contract[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setContract({ ...contract, [k]: e.target.value }) });
  if (ownership === 'WARRANTY') {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="بداية الضمان"><input type="date" className="input" value={warranty.start} onChange={(e) => setWarranty({ ...warranty, start: e.target.value })} /></Field>
        <Field label="نهاية الضمان *"><input type="date" className="input" required value={warranty.end} onChange={(e) => setWarranty({ ...warranty, end: e.target.value })} /></Field>
      </div>
    );
  }
  if (ownership === 'RENTAL') {
    return (
      <div className="grid gap-3 rounded-lg bg-violet-50/60 p-3 sm:grid-cols-2">
        <Field label="المبلغ الثابت شهرياً (ج.م) *"><input type="number" min={0} step="0.01" className="input" required {...c('baseFee')} /></Field>
        <Field label="عدد النسخ الأساسي *" hint="النسخ اللي المبلغ الثابت بيغطيها"><input type="number" min={0} className="input" required {...c('baseCopies')} /></Field>
        <Field label="سعر النسخة الزيادة (ج.م) *"><input type="number" min={0} step="0.0001" className="input" required {...c('extraCopyPrice')} /></Field>
        <Field label="عداد بداية العقد"><input type="number" min={0} className="input" {...c('initialCounter')} /></Field>
        <Field label="بداية العقد *"><input type="date" className="input" required {...c('startDate')} /></Field>
        <Field label="نهاية العقد"><input type="date" className="input" {...c('endDate')} /></Field>
      </div>
    );
  }
  return null;
}

/** الموافقة على ماكينة ضمان / إيجار */
export function ApproveModal({ open, onClose, machine }: { open: boolean; onClose: () => void; machine: Machine }) {
  const [ownership, setOwnership] = useState<Ownership>(machine.ownership);
  const [contract, setContract] = useState(contractFrom(machine));
  const [warranty, setWarranty] = useState({ start: isoDate(machine.warrantyStart ?? new Date()), end: isoDate(machine.warrantyEnd) });
  useEffect(() => { if (open) { setOwnership(machine.ownership); setContract(contractFrom(machine)); } }, [open, machine]);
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
              contract: ownership === 'RENTAL' ? contractPayload(contract) : undefined,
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
        <OwnershipFields ownership={ownership} contract={contract} setContract={setContract} warranty={warranty} setWarranty={setWarranty} />
        <ErrorBox error={approve.error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" variant="success" loading={approve.isPending}>موافقة وتفعيل</Button>
        </div>
      </form>
    </Modal>
  );
}

/** إضافة أو تعديل ماكينة من الإدارة */
export function MachineFormModal({ open, onClose, customerId, machine }: { open: boolean; onClose: () => void; customerId?: number; machine?: Machine }) {
  const [f, setF] = useState({ brand: '', model: '', serialNumber: '', location: '', notes: '', testSheetUrl: '' });
  const [ownership, setOwnership] = useState<Ownership>('OWNED');
  const [contract, setContract] = useState(contractFrom(machine));
  const [warranty, setWarranty] = useState({ start: '', end: '' });
  useEffect(() => {
    if (!open) return;
    setF({
      brand: machine?.brand ?? '', model: machine?.model ?? '', serialNumber: machine?.serialNumber ?? '',
      location: machine?.location ?? '', notes: machine?.notes ?? '', testSheetUrl: machine?.testSheetUrl ?? '',
    });
    setOwnership(machine?.ownership ?? 'OWNED');
    setContract(contractFrom(machine));
    setWarranty({ start: isoDate(machine?.warrantyStart ?? new Date()), end: isoDate(machine?.warrantyEnd) });
  }, [open, machine]);

  const save = useAction(
    (body: object) => (machine ? api(`/machines/${machine.id}`, { method: 'PATCH', body }) : api('/machines/admin', { body: { ...body, customerId } })),
    machine ? 'تم حفظ التعديلات' : 'تمت إضافة الماكينة',
  );
  const set = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });

  return (
    <Modal open={open} onClose={onClose} title={machine ? 'تعديل الماكينة' : 'إضافة ماكينة'} wide>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(
            {
              ...f,
              brand: f.brand || undefined, location: f.location || undefined, notes: f.notes || undefined, testSheetUrl: f.testSheetUrl || undefined,
              ownership,
              warrantyStart: ownership === 'WARRANTY' ? warranty.start || undefined : undefined,
              warrantyEnd: ownership === 'WARRANTY' ? warranty.end || undefined : undefined,
              contract: ownership === 'RENTAL' ? contractPayload(contract) : undefined,
            },
            { onSuccess: onClose },
          );
        }}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="الماركة"><input className="input" {...set('brand')} /></Field>
          <Field label="الموديل *"><input className="input" required {...set('model')} /></Field>
          <Field label={ownership === 'OWNED' ? 'رقم الشاسيه (اختياري)' : 'رقم الشاسيه *'}><input className="input" dir="ltr" required={ownership !== 'OWNED'} {...set('serialNumber')} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="مكان الماكينة"><input className="input" {...set('location')} /></Field>
          <Field label="النوع">
            <select className="input" value={ownership} onChange={(e) => setOwnership(e.target.value as Ownership)}>
              {(Object.keys(ownershipLabel) as Ownership[]).map((o) => <option key={o} value={o}>{ownershipLabel[o]}</option>)}
            </select>
          </Field>
        </div>
        <OwnershipFields ownership={ownership} contract={contract} setContract={setContract} warranty={warranty} setWarranty={setWarranty} />
        <Field label="ملاحظات"><input className="input" {...set('notes')} /></Field>
        <Field label="ورقة التست"><ImageUpload value={f.testSheetUrl} onChange={(u) => setF({ ...f, testSheetUrl: u })} /></Field>
        <ErrorBox error={save.error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={save.isPending}>حفظ</Button>
        </div>
      </form>
    </Modal>
  );
}
