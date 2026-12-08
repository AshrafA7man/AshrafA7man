import { ArrowDown, ArrowUp, MapPin, Navigation, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MapContainer, Marker, TileLayer } from 'react-leaflet';
import { CAIRO, ClickToSet, directionsUrl, parseCoords, pinIcon, Recenter, TILES } from '../components/MachineMap';
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Modal, ModalActions, PageHeader, useConfirm } from '../components/ui';
import { api } from '../lib/api';
import { useAction, useApi } from '../lib/hooks';
import type { ServiceLocation } from '../lib/types';

export default function Settings() {
  const { data, isLoading } = useApi<ServiceLocation[]>('/service-locations', { all: 'true' });
  const [editing, setEditing] = useState<ServiceLocation | 'new' | null>(null);
  const confirm = useConfirm();
  const patch = useAction(({ id, body }: { id: number; body: object }) => api(`/service-locations/${id}`, { method: 'PATCH', body }), 'تم الحفظ');
  const del = useAction((id: number) => api(`/service-locations/${id}`, { method: 'DELETE' }), 'تم حذف المكان');
  const move = (i: number, dir: -1 | 1) => {
    const list = data!;
    const a = list[i], b = list[i + dir];
    if (!a || !b) return;
    patch.mutate({ id: a.id, body: { sortOrder: b.sortOrder } });
    patch.mutate({ id: b.id, body: { sortOrder: a.sortOrder } });
  };

  return (
    <>
      <PageHeader title="الإعدادات" />
      <GoogleLoginCard />
      <Card
        title="أماكن الصيانة الداخلية"
        actions={<Button size="sm" onClick={() => setEditing('new')}>+ مكان جديد</Button>}
      >
        <p className="mb-4 text-sm text-ink-secondary">
          الأماكن اللي العميل يقدر يسلّم فيها الماكينة للصيانة (المعارض ومركز الخدمة). العميل بيختار منها في التطبيق، وبيشوف العنوان والتليفون والاتجاهات.
        </p>
        {isLoading ? <Loading /> : !data?.length ? <Empty>مفيش أماكن لسه</Empty> : (
          <ul className="divide-y divide-hairline">
            {data.map((l, i) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="flex flex-col">
                  <button className="text-ink-mute hover:text-ink disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="لفوق"><ArrowUp size={14} /></button>
                  <button className="text-ink-mute hover:text-ink disabled:opacity-30" disabled={i === data.length - 1} onClick={() => move(i, 1)} aria-label="لتحت"><ArrowDown size={14} /></button>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-semibold">
                    {l.name}
                    {!l.active && <Badge tone="gray">مقفول</Badge>}
                    {!!l._count?.orders && <Badge tone="blue">{l._count.orders} طلب مفتوح</Badge>}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-4 text-sm text-ink-secondary">
                    {l.address && <span>{l.address}</span>}
                    {l.phone && <span dir="ltr">{l.phone}</span>}
                    {l.lat != null && l.lng != null
                      ? <a className="inline-flex items-center gap-1 text-primary" href={directionsUrl(l.lat, l.lng)} target="_blank" rel="noreferrer"><Navigation size={13} /> على الخريطة</a>
                      : <span className="text-ink-mute">مش متحدد على الخريطة</span>}
                  </div>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => patch.mutate({ id: l.id, body: { active: !l.active } })}>{l.active ? 'إيقاف' : 'تفعيل'}</Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(l)}><Pencil size={14} /> تعديل</Button>
                  <Button size="sm" variant="ghost" className="text-danger" aria-label="حذف" onClick={async () => {
                    if (await confirm({ title: `حذف "${l.name}"؟`, body: 'لو المكان عليه طلبات قديمة مش هيتمسح، اقفله (إيقاف) بدل كده.', confirmText: 'حذف', danger: true })) del.mutate(l.id);
                  }}><Trash2 size={14} /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <LocationModal open={!!editing} onClose={() => setEditing(null)} location={editing === 'new' ? undefined : editing ?? undefined} />
    </>
  );
}

function LocationModal({ open, onClose, location }: { open: boolean; onClose: () => void; location?: ServiceLocation }) {
  const [f, setF] = useState({ name: '', address: '', phone: '', active: true });
  const [pos, setPos] = useState<[number, number] | null>(null);
  const [jump, setJump] = useState<[number, number] | null>(null);
  const [paste, setPaste] = useState('');
  useEffect(() => {
    if (!open) return;
    setF({ name: location?.name ?? '', address: location?.address ?? '', phone: location?.phone ?? '', active: location?.active ?? true });
    const p: [number, number] | null = location?.lat != null && location?.lng != null ? [location.lat, location.lng] : null;
    setPos(p); setJump(null); setPaste('');
  }, [open, location]);
  const save = useAction(
    (body: object) => (location ? api(`/service-locations/${location.id}`, { method: 'PATCH', body }) : api('/service-locations', { body })),
    location ? 'تم الحفظ' : 'تمت إضافة المكان',
  );
  return (
    <Modal open={open} onClose={onClose} title={location ? `تعديل ${location.name}` : 'مكان صيانة جديد'} wide>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ ...f, address: f.address || undefined, phone: f.phone || undefined, lat: pos?.[0] ?? null, lng: pos?.[1] ?? null }, { onSuccess: onClose });
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="الاسم *"><input className="input" required minLength={2} autoFocus placeholder="مثلاً: معرض قنا" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="التليفون"><input className="input" dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        </div>
        <Field label="العنوان"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label="المكان على الخريطة" hint="اضغط على الخريطة، أو الصق لينك من خرائط جوجل. العميل هيقدر يفتح الاتجاهات.">
          <input className="input" dir="ltr" placeholder="https://maps.google.com/... أو 26.16, 32.72" value={paste} onChange={(e) => {
            setPaste(e.target.value);
            const p = parseCoords(e.target.value);
            if (p) { setPos(p); setJump(p); }
          }} />
        </Field>
        <div className="relative z-0 overflow-hidden rounded-lg border border-hairline">
          <MapContainer center={pos ?? CAIRO} zoom={pos ? 16 : 6} style={{ height: 280, width: '100%' }} scrollWheelZoom>
            <TileLayer attribution="&copy; OpenStreetMap" url={TILES} />
            <ClickToSet onPick={setPos} />
            {jump && <Recenter pos={jump} zoom={16} />}
            {pos && <Marker position={pos} icon={pinIcon('#0b6bcb')} />}
          </MapContainer>
        </div>
        {pos && (
          <div className="flex items-center justify-between text-xs text-ink-mute">
            <span className="flex items-center gap-1"><MapPin size={12} /> <span dir="ltr">{pos[0].toFixed(5)}, {pos[1].toFixed(5)}</span></span>
            <button type="button" className="hover:text-danger" onClick={() => setPos(null)}>مسح المكان</button>
          </div>
        )}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> متاح للعملاء</label>
        <ErrorBox error={save.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={save.isPending}>حفظ</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

/** الدخول بحساب جوجل في تطبيق العميل: رقم تعريف عميل الويب من Google Cloud (مش سري) */
function GoogleLoginCard() {
  const { data } = useApi<{ enabled: boolean; clientId: string | null }>('/auth/google/config');
  const [value, setValue] = useState('');
  useEffect(() => { setValue(data?.clientId ?? ''); }, [data?.clientId]);
  const save = useAction((clientId: string) => api('/auth/google/config', { method: 'PUT', body: { clientId } }), 'تم الحفظ');
  return (
    <Card title="الدخول بحساب جوجل" className="mb-6">
      <p className="mb-3 text-sm text-ink-secondary">
        العميل يقدر يسجّل ويدخل بحساب جوجل، ولو نسي كلمة السر يدخل بيه بدوسة. رقم التليفون بيفضل مطلوب في التسجيل.
        حط هنا <b>Web client ID</b> من Google Cloud (بينتهي بـ <span dir="ltr">.apps.googleusercontent.com</span>). ده مش سري.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[260px] flex-1">
          <Field label="Web client ID">
            <input className="input" dir="ltr" placeholder="1234567890-xxxx.apps.googleusercontent.com" value={value} onChange={(e) => setValue(e.target.value)} />
          </Field>
        </div>
        <Button loading={save.isPending} onClick={() => save.mutate(value.trim())}>حفظ</Button>
      </div>
      <div className="mt-2 text-sm">
        {data?.enabled ? <Badge tone="green">متفعّل</Badge> : <Badge tone="gray">مش متفعّل</Badge>}
      </div>
    </Card>
  );
}
