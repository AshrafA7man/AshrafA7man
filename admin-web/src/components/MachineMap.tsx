import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, MapPin, Navigation } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { api } from '../lib/api';
import { dateTime } from '../lib/format';
import { useAction } from '../lib/hooks';
import type { Machine } from '../lib/types';
import { Button, Card, Field, Modal, ModalActions, useConfirm, useToast } from './ui';

export const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const CAIRO: [number, number] = [30.0444, 31.2357];

/** دبوس بلون معيّن (من غير صور leaflet الافتراضية اللي بتبوظ مع Vite) */
export const pinIcon = (color = '#d92d20', size = 34) =>
  L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size + 4],
    html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))"><path fill="${color}" stroke="#fff" stroke-width="1.5" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7z"/><circle cx="12" cy="9" r="2.6" fill="#fff"/></svg>`,
  });

export const directionsUrl = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

/** يقرا إحداثيات من "30.06, 31.24" أو لينك خرائط جوجل (‎@lat,lng أو q=lat,lng) */
export function parseCoords(text: string): [number, number] | null {
  const t = decodeURIComponent(text.trim());
  const m = t.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/)
    ?? t.match(/[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/)
    ?? t.match(/^(-?\d+(?:\.\d+)?)\s*[,،\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return [lat, lng];
}

export function Recenter({ pos, zoom }: { pos: [number, number]; zoom?: number }) {
  const map = useMap();
  useEffect(() => { map.setView(pos, zoom ?? map.getZoom()); }, [pos[0], pos[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export function ClickToSet({ onPick }: { onPick: (p: [number, number]) => void }) {
  useMapEvents({ click: (e) => onPick([e.latlng.lat, e.latlng.lng]) });
  return null;
}

export function MiniMap({ lat, lng, height = 200 }: { lat: number; lng: number; height?: number }) {
  return (
    <div className="relative z-0 overflow-hidden rounded-lg border border-hairline">
      <MapContainer center={[lat, lng]} zoom={16} style={{ height, width: '100%' }} scrollWheelZoom={false} attributionControl={false}>
        <TileLayer url={TILES} />
        <Recenter pos={[lat, lng]} />
        <Marker position={[lat, lng]} icon={pinIcon()} />
      </MapContainer>
    </div>
  );
}

/** كارت "مكان الماكينة": خريطة صغيرة + الاتجاهات + تحديد/تعديل (للمدير) */
export function MachineLocationCard({ machine, editable = true }: { machine: Machine; editable?: boolean }) {
  const [open, setOpen] = useState(false);
  const confirm = useConfirm();
  const clear = useAction(() => api(`/machines/${machine.id}/location`, { method: 'DELETE' }), 'تم مسح الموقع');
  const has = machine.lat != null && machine.lng != null;
  return (
    <Card
      title="مكان الماكينة"
      actions={editable && (
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
          <MapPin size={14} /> {has ? 'تعديل' : 'تحديد على الخريطة'}
        </Button>
      )}
    >
      {machine.location && <p className="mb-2 text-sm">{machine.location}</p>}
      {!has ? (
        <p className="text-sm text-ink-mute">العميل لسه محددش مكان الماكينة على الخريطة.</p>
      ) : (
        <>
          <MiniMap lat={machine.lat!} lng={machine.lng!} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <a className="inline-flex items-center gap-1 text-sm font-medium text-primary" href={directionsUrl(machine.lat!, machine.lng!)} target="_blank" rel="noreferrer">
              <Navigation size={14} /> الاتجاهات في خرائط جوجل
            </a>
            <span className="flex items-center gap-2 text-xs text-ink-mute">
              {machine.locationSetAt && <>اتحدد {dateTime(machine.locationSetAt)}</>}
              {editable && (
                <button className="hover:text-danger" onClick={async () => {
                  if (await confirm({ title: 'مسح موقع الماكينة؟', body: 'الفني مش هيشوف المكان على الخريطة لحد ما يتحدد تاني.', confirmText: 'مسح', danger: true })) clear.mutate(undefined);
                }}>مسح</button>
              )}
            </span>
          </div>
        </>
      )}
      {open && <LocationPickerModal machine={machine} onClose={() => setOpen(false)} />}
    </Card>
  );
}

function LocationPickerModal({ machine, onClose }: { machine: Machine; onClose: () => void }) {
  const toast = useToast();
  const [pos, setPos] = useState<[number, number] | null>(machine.lat != null && machine.lng != null ? [machine.lat, machine.lng] : null);
  // التحريك التلقائي للخريطة بس لما المكان ييجي من لينك أو "موقعي"، مش مع كل ضغطة
  const [jump, setJump] = useState<[number, number] | null>(null);
  const [paste, setPaste] = useState('');
  const [desc, setDesc] = useState(machine.location ?? '');
  const save = useAction((body: object) => api(`/machines/${machine.id}/location`, { method: 'PUT', body }), 'تم حفظ الموقع');
  const center = pos ?? CAIRO;

  const fromPaste = (v: string) => {
    setPaste(v);
    if (!v.trim()) return;
    const p = parseCoords(v);
    if (p) { setPos(p); setJump(p); }
  };
  const mine = () => {
    if (!navigator.geolocation) return toast('المتصفح مش بيدعم تحديد الموقع', true);
    navigator.geolocation.getCurrentPosition(
      (p) => { const q: [number, number] = [p.coords.latitude, p.coords.longitude]; setPos(q); setJump(q); },
      () => toast('مقدرناش نجيب موقعك. اضغط على الخريطة أو الصق لينك الموقع.', true),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  return (
    <Modal open onClose={onClose} title="مكان الماكينة على الخريطة" wide>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (!pos) { toast('اضغط على الخريطة أو الصق لينك الموقع الأول', true); return; }
        save.mutate({ lat: pos[0], lng: pos[1], location: desc }, { onSuccess: onClose });
      }}>
        <p className="text-sm text-ink-secondary">اضغط على مكان الماكينة في الخريطة، أو اسحب الدبوس، أو الصق لينك موقع من خرائط جوجل أو واتساب.</p>
        <div className="flex flex-wrap gap-2">
          <input className="input min-w-0 flex-1" dir="ltr" placeholder="https://maps.google.com/... أو 30.0444, 31.2357" value={paste} onChange={(e) => fromPaste(e.target.value)} />
          <Button type="button" variant="secondary" onClick={mine}><Crosshair size={15} /> موقعي</Button>
        </div>
        {paste.trim() && !parseCoords(paste) && (
          <p className="text-xs text-warning">مش لاقيين إحداثيات في اللينك ده. لو لينك مختصر (goo.gl) افتحه الأول وانسخ اللينك الطويل، أو حدد على الخريطة.</p>
        )}
        <div className="relative z-0 overflow-hidden rounded-lg border border-hairline">
          <MapContainer center={center} zoom={pos ? 16 : 11} style={{ height: 360, width: '100%' }} scrollWheelZoom>
            <TileLayer attribution="&copy; OpenStreetMap" url={TILES} />
            <ClickToSet onPick={setPos} />
            {jump && <Recenter pos={jump} zoom={16} />}
            {pos && (
              <Marker position={pos} icon={pinIcon()} draggable eventHandlers={{
                dragend: (e) => { const l = (e.target as L.Marker).getLatLng(); setPos([l.lat, l.lng]); },
              }} />
            )}
          </MapContainer>
        </div>
        <Field label="وصف المكان (الفرع، الدور، علامة مميزة)">
          <input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} />
        </Field>
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={save.isPending} disabled={!pos}>حفظ الموقع</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
