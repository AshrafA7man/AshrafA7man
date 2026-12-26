import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { directionsUrl, pinIcon, TILES } from '../components/MachineMap';
import { MapPin, Navigation } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, Empty, Loading, PageHeader } from '../components/ui';
import { api } from '../lib/api';
import { customerName, dateTime, num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { ticketStatusLabel, ticketStatusTone, ticketTypeLabel } from '../lib/labels';

interface TechLoc {
  id: number; name: string; phone?: string | null; trackLocation: boolean;
  lastLat?: number | null; lastLng?: number | null; lastAccuracy?: number | null; lastLocationAt?: string | null;
  technicianTickets: { id: number; type: 'MAINTENANCE'; status: string; customer: { name: string; address?: string | null } }[];
}

interface Site {
  id: number; type: 'MAINTENANCE'; status: string; createdAt: string;
  customer: { id: number; name: string; phone: string; address?: string | null };
  technician?: { id: number; name: string } | null;
  machine: { id: number; brand?: string | null; model: string; serialNumber?: string | null; location?: string | null; lat: number; lng: number };
}

/** لون الدبوس حسب حالة البلاغ: جديد أحمر، متعيّن برتقالي، جاري أزرق، بانتظار العميل أخضر */
const SITE_COLOR: Record<string, string> = { NEW: '#d92d20', ASSIGNED: '#dc6803', IN_PROGRESS: '#0a7fb5', DONE: '#079455' };

const CAIRO: [number, number] = [30.0444, 31.2357];
const minutesAgo = (iso?: string | null) => (iso ? Math.round((Date.now() - new Date(iso).getTime()) / 60000) : null);
const freshness = (iso?: string | null) => {
  const m = minutesAgo(iso);
  if (m === null) return { text: 'مفيش موقع لسه', tone: 'gray' as const };
  if (m <= 5) return { text: m <= 1 ? 'دلوقتي' : `من ${num(m)} دقيقة`, tone: 'green' as const };
  if (m <= 60) return { text: `من ${num(m)} دقيقة`, tone: 'amber' as const };
  return { text: `آخر ظهور ${dateTime(iso)}`, tone: 'gray' as const };
};

function FlyTo({ pos }: { pos: [number, number] | null }) {
  const map = useMap();
  useEffect(() => { if (pos) map.flyTo(pos, 15, { duration: 0.8 }); }, [pos, map]);
  return null;
}

function FitAll({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = points.map((p) => p.join(',')).join('|');
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 14);
    else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [40, 40] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}

export default function LiveMap() {
  const { data, isLoading } = useApi<TechLoc[]>('/location/technicians', undefined, { refetchInterval: 20000 });
  const [focus, setFocus] = useState<number | null>(null);
  const { data: trail } = useApi<{ lat: number; lng: number; createdAt: string }[]>(focus ? `/location/technicians/${focus}/trail` : null, { hours: 8 }, { refetchInterval: 30000 });
  const toggle = useAction(({ id, on }: { id: number; on: boolean }) => api(`/technicians/${id}`, { method: 'PATCH', body: { trackLocation: on } }), 'تم التحديث وإبلاغ الفني');

  const { data: sites } = useApi<{ items: Site[]; missing: number }>('/location/sites', undefined, { refetchInterval: 60000 });
  const [show, setShow] = useState({ techs: true, sites: true });
  const located = useMemo(() => (data ?? []).filter((t) => t.trackLocation && t.lastLat != null && t.lastLng != null), [data]);
  const focused = located.find((t) => t.id === focus);
  const [siteFocus, setSiteFocus] = useState<[number, number] | null>(null);
  const sitePoints = show.sites ? (sites?.items ?? []).map((x) => [x.machine.lat, x.machine.lng] as [number, number]) : [];

  if (isLoading) return <Loading />;
  return (
    <>
      <PageHeader
        title="الخريطة"
        subtitle="مواقع الفنيين (كل 20 ثانية، للي التتبع مفعّل لهم) وأماكن الصيانة للبلاغات المفتوحة اللي العميل حدد مكانها."
        actions={
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={show.techs} onChange={(e) => setShow((v) => ({ ...v, techs: e.target.checked }))} /> الفنيين</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={show.sites} onChange={(e) => setShow((v) => ({ ...v, sites: e.target.checked }))} /> أماكن الصيانة ({num(sites?.items.length ?? 0)})</label>
          </div>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:order-2">
        <Card title="الفنيين">
          {!data?.length ? <Empty>لم يتم إضافة فنيين بعد</Empty> : (
            <ul className="-mx-2 space-y-1">
              {data.map((t) => {
                const f = freshness(t.lastLocationAt);
                return (
                  <li key={t.id} className={`rounded-lg p-2 ${focus === t.id ? 'bg-brand-ice' : 'hover:bg-canvas-soft'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <button className="min-w-0 flex-1 text-right" disabled={!t.trackLocation || t.lastLat == null} onClick={() => setFocus(t.id)}>
                        <div className="truncate text-sm font-medium text-ink">{t.name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          {t.trackLocation ? <Badge tone={f.tone}>{f.text}</Badge> : <Badge>التتبع مقفول</Badge>}
                          {t.technicianTickets.length > 0 && <Badge tone="violet">{num(t.technicianTickets.length)} بلاغ مفتوح{t.technicianTickets.some((x: { status: string }) => x.status === 'DONE') ? `، منها ${num(t.technicianTickets.filter((x: { status: string }) => x.status === 'DONE').length)} بانتظار العميل` : ''}</Badge>}
                        </div>
                      </button>
                      <Button size="sm" variant={t.trackLocation ? 'secondary' : 'primary'} onClick={() => toggle.mutate({ id: t.id, on: !t.trackLocation })}>
                        {t.trackLocation ? 'إيقاف' : 'تفعيل'}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card title="أماكن الصيانة">
          <div className="mb-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-secondary">
            {Object.entries(SITE_COLOR).map(([k, c]) => (
              <span key={k} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{ticketStatusLabel[k as keyof typeof ticketStatusLabel]}</span>
            ))}
          </div>
          {!sites?.items.length ? <Empty>مفيش بلاغات مفتوحة متحدد مكانها</Empty> : (
            <ul className="-mx-2 max-h-72 space-y-1 overflow-y-auto">
              {sites.items.map((x) => (
                <li key={x.id}>
                  <button className="w-full rounded-lg p-2 text-right hover:bg-canvas-soft" onClick={() => { setShow((v) => ({ ...v, sites: true })); setSiteFocus([x.machine.lat, x.machine.lng]); }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{customerName(x.customer)}</span>
                      <Badge tone={ticketStatusTone[x.status as keyof typeof ticketStatusTone]}>{ticketStatusLabel[x.status as keyof typeof ticketStatusLabel]}</Badge>
                    </div>
                    <div className="truncate text-xs text-ink-mute">{ticketTypeLabel[x.type]} #{x.id} · {x.machine.brand} {x.machine.model}{x.technician ? ` · ${x.technician.name}` : ''}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!!sites?.missing && (
            <p className="mt-3 rounded-lg bg-[#fdf4e3] px-3 py-2 text-xs text-warning">
              {num(sites.missing)} بلاغ مفتوح ماكينته مش متحدد مكانها. افتح البلاغ وحدد المكان، أو اطلب من العميل يحدده من التطبيق.
            </p>
          )}
        </Card>
        </div>

        <div className="card relative z-0 overflow-hidden lg:col-span-2" style={{ minHeight: 480 }}>
          <MapContainer center={CAIRO} zoom={11} style={{ height: 520, width: '100%' }} scrollWheelZoom>
            <TileLayer attribution='&copy; OpenStreetMap' url={TILES} />
            <FitAll points={[...(show.techs ? located.map((t) => [t.lastLat!, t.lastLng!] as [number, number]) : []), ...sitePoints]} />
            <FlyTo pos={focused ? [focused.lastLat!, focused.lastLng!] : null} />
            <FlyTo pos={siteFocus} />
            {show.sites && sites?.items.map((x) => (
              <Marker key={`s${x.id}`} position={[x.machine.lat, x.machine.lng]} icon={pinIcon(SITE_COLOR[x.status] ?? '#64748d', 30)}>
                <Popup>
                  <div dir="rtl" className="space-y-1 text-right text-xs">
                    <div className="text-sm font-semibold"><Link to={`/tickets/${x.id}`}>{ticketTypeLabel[x.type]} #{x.id}</Link> · {ticketStatusLabel[x.status as keyof typeof ticketStatusLabel]}</div>
                    <div><Link to={`/customers/${x.customer.id}`}>{customerName(x.customer)}</Link> · <a href={`tel:${x.customer.phone}`} dir="ltr">{x.customer.phone}</a></div>
                    <div><Link to={`/machines/${x.machine.id}`}>{x.machine.brand} {x.machine.model}</Link>{x.machine.location ? ` — ${x.machine.location}` : ''}</div>
                    <div>{x.technician ? `الفني: ${x.technician.name}` : 'لسه متعيّنش فني'}</div>
                    <a href={directionsUrl(x.machine.lat, x.machine.lng)} target="_blank" rel="noreferrer">الاتجاهات في خرائط جوجل</a>
                  </div>
                </Popup>
              </Marker>
            ))}
            {trail && trail.length > 1 && <Polyline positions={trail.map((p) => [p.lat, p.lng])} pathOptions={{ color: '#0a7fb5', weight: 3, opacity: 0.6 }} />}
            {show.techs && located.map((t) => (
              <CircleMarker key={t.id} center={[t.lastLat!, t.lastLng!]} radius={focus === t.id ? 11 : 9}
                pathOptions={{ color: '#ffffff', weight: 2, fillColor: freshness(t.lastLocationAt).tone === 'green' ? '#0b9eda' : '#64748d', fillOpacity: 1 }}
                eventHandlers={{ click: () => setFocus(t.id) }}>
                <Tooltip direction="top" offset={[0, -8]} permanent={located.length <= 8}>{t.name}</Tooltip>
                <Popup>
                  <div dir="rtl" className="space-y-1 text-right text-xs">
                    <div className="text-sm font-semibold">{t.name}</div>
                    <div>{freshness(t.lastLocationAt).text}{t.lastAccuracy ? ` · دقة ${Math.round(t.lastAccuracy)} م` : ''}</div>
                    {t.technicianTickets.map((k) => (
                      <div key={k.id}><Link to={`/tickets/${k.id}`}>{ticketTypeLabel[k.type]} #{k.id}</Link> — {customerName(k.customer)}</div>
                    ))}
                    <a href={`https://www.google.com/maps?q=${t.lastLat},${t.lastLng}`} target="_blank" rel="noreferrer">فتح في خرائط جوجل</a>
                  </div>
                </Popup>
              </CircleMarker>
            ))}
          </MapContainer>
          {!located.length && (
            <div className="flex items-center gap-2 border-t border-hairline px-4 py-3 text-sm text-ink-mute">
              <MapPin size={16} /> مفيش فني مفعّل له التتبع وباعت موقعه. فعّل التتبع لفني من القائمة، وهيظهر أول ما يفتح التطبيق.
            </div>
          )}
          {focused && (
            <div className="flex items-center gap-2 border-t border-hairline px-4 py-3 text-sm text-ink-secondary">
              <Navigation size={16} className="text-primary" /> {focused.name}: المسار في آخر 8 ساعات ({num(trail?.length ?? 0)} نقطة)
            </div>
          )}
        </div>
      </div>
    </>
  );
}
