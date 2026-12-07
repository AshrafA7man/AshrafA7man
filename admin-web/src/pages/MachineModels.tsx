import { useEffect, useMemo, useState } from 'react';
import { MachineKindPicker } from '../components/MachineKind';
import { matchModel, ModelImage } from '../components/ModelPicker';
import { Badge, Button, Card, Empty, ErrorBox, Field, ImageUpload, Loading, Modal, ModalActions, PageHeader, useConfirm } from '../components/ui';
import { api } from '../lib/api';
import { useAction, useApi } from '../lib/hooks';
import { machineKindLabel } from '../lib/labels';
import type { MachineKind, MachineModel } from '../lib/types';

/** قايمة موديلات الماكينات والطابعات اللي العميل والمدير بيختاروا منها */
export default function MachineModels() {
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<MachineKind | ''>('');
  const [showInactive, setShowInactive] = useState(false);
  const [noImage, setNoImage] = useState(false);
  const { data, isLoading } = useApi<MachineModel[]>('/machine-models', { includeInactive: showInactive ? 'true' : undefined });
  const [editing, setEditing] = useState<MachineModel | 'new' | null>(null);
  const confirm = useConfirm();
  const del = useAction((id: number) => api<{ deleted: boolean }>(`/machine-models/${id}`, { method: 'DELETE' }), 'تم');

  const rows = useMemo(
    () => (data ?? []).filter((m) => (!kind || m.kind === kind) && (!noImage || !m.imageUrl) && matchModel(m, search)),
    [data, kind, noImage, search],
  );
  const withImg = (data ?? []).filter((m) => m.imageUrl).length;

  return (
    <>
      <PageHeader
        title="موديلات الماكينات"
        subtitle="القايمة اللي بتظهر لما تضيف ماكينة أو طابعة. اتجابت من دفترة، وتقدر تزود عليها وتحط صور"
        actions={<Button onClick={() => setEditing('new')}>+ موديل جديد</Button>}
      />
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <input className="input max-w-xs" placeholder="بحث بالماركة أو الموديل" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="input max-w-[11rem]" value={kind} onChange={(e) => setKind(e.target.value as MachineKind | '')}>
            <option value="">كل الأنواع</option>
            {(Object.keys(machineKindLabel) as MachineKind[]).map((k) => <option key={k} value={k}>{machineKindLabel[k]}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={noImage} onChange={(e) => setNoImage(e.target.checked)} /> اللي من غير صورة بس</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> عرض الموقوفة</label>
          {data && <span className="ms-auto text-xs text-ink-mute">{rows.length} موديل · {withImg} ليهم صورة</span>}
        </div>
        {isLoading ? <Loading /> : !rows.length ? <Empty>مفيش موديلات بالبحث ده</Empty> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>الصورة</th><th>الماركة والموديل</th><th>النوع</th><th>ماكينات مسجلة</th><th>المصدر</th><th /></tr></thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.id} className={m.active ? '' : 'opacity-50'}>
                    <td><ModelImage url={m.imageUrl} kind={m.kind} size={44} /></td>
                    <td className="font-medium" dir="ltr" style={{ textAlign: 'right' }}>{m.brand} {m.model}</td>
                    <td>{machineKindLabel[m.kind]}</td>
                    <td>{m._count?.machines ?? 0}</td>
                    <td>{m.daftraId ? <Badge tone="blue">دفترة</Badge> : <Badge>يدوي</Badge>}{!m.active && <> <Badge tone="amber">موقوف</Badge></>}</td>
                    <td className="whitespace-nowrap">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(m)}>تعديل</Button>{' '}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          const used = (m._count?.machines ?? 0) > 0;
                          if (await confirm({
                            title: `حذف "${m.brand} ${m.model}"؟`,
                            body: used ? 'عليه ماكينات مسجلة، فهيتوقف بس (مش هيظهر في القايمة) والماكينات القديمة هتفضل زي ما هي.' : 'هيتشال من القايمة.',
                            confirmText: used ? 'إيقاف' : 'حذف',
                            danger: true,
                          })) del.mutate(m.id);
                        }}
                      >حذف</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <ModelModal open={!!editing} onClose={() => setEditing(null)} model={editing === 'new' ? undefined : editing ?? undefined} />
    </>
  );
}

function ModelModal({ open, onClose, model }: { open: boolean; onClose: () => void; model?: MachineModel }) {
  const [f, setF] = useState({ brand: '', model: '', imageUrl: '', active: true });
  const [kind, setKind] = useState<MachineKind | null>(null);
  const [kindErr, setKindErr] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF({ brand: model?.brand ?? '', model: model?.model ?? '', imageUrl: model?.imageUrl ?? '', active: model?.active ?? true });
    setKind(model?.kind ?? null); setKindErr(false);
  }, [open, model]);
  const save = useAction(
    (body: object) => (model ? api(`/machine-models/${model.id}`, { method: 'PATCH', body }) : api('/machine-models', { body })),
    model ? 'تم حفظ التعديلات' : 'تمت إضافة الموديل',
  );
  return (
    <Modal open={open} onClose={onClose} title={model ? 'تعديل موديل' : 'موديل جديد'} wide>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (!kind) { setKindErr(true); return; }
        save.mutate({ brand: f.brand.trim(), model: f.model.trim(), kind, imageUrl: f.imageUrl, ...(model ? { active: f.active } : {}) }, { onSuccess: onClose });
      }}>
        <MachineKindPicker value={kind} onChange={(k) => { setKind(k); setKindErr(false); }} error={kindErr} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="الماركة *"><input className="input" dir="ltr" required value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} placeholder="Kyocera" /></Field>
          <Field label="الموديل *"><input className="input" dir="ltr" required value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder="TASKalfa 4002i" /></Field>
        </div>
        <Field label="صورة الماكينة" hint="صورة واضحة للماكينة على خلفية فاتحة">
          <div className="flex flex-wrap items-center gap-3">
            <ImageUpload value={f.imageUrl} onChange={(url) => setF({ ...f, imageUrl: url })} label={f.imageUrl ? 'تغيير الصورة' : 'رفع صورة'} />
            {f.imageUrl && <Button type="button" size="sm" variant="ghost" onClick={() => setF({ ...f, imageUrl: '' })}>شيل الصورة</Button>}
          </div>
        </Field>
        {model && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> بيظهر في القايمة</label>}
        <ErrorBox error={save.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={save.isPending}>حفظ</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
