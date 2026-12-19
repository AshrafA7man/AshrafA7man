import {
  BarChart3, Bell, Check, ClipboardList, Copy, ExternalLink, HardHat, LayoutDashboard, LogOut, MapPin, Megaphone, Menu, MessageCircle, Package, Printer, Receipt, Settings, Store, Trash2, Users, Wallet, Wrench, BookImage } from 'lucide-react';
import { ReactNode, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dateTime } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { useConfirm, useToast } from './ui';
import type { Notification, Paged } from '../lib/types';

const nav = [
  { section: 'التشغيل' },
  { to: '/', label: 'الرئيسية', Icon: LayoutDashboard, end: true },
  { to: '/tickets', label: 'البلاغات', Icon: Wrench, badge: 'tickets' },
  { to: '/workshop', label: 'الصيانة الداخلية', Icon: Store, badge: 'workshop' },
  { to: '/machines', label: 'الماكينات', Icon: Printer, badge: 'machines' },
  { to: '/machine-models', label: 'موديلات الماكينات', Icon: BookImage },
  { to: '/customers', label: 'العملاء', Icon: Users },
  { to: '/technicians', label: 'الفنيين', Icon: HardHat },
  { to: '/map', label: 'الخريطة', Icon: MapPin },
  { section: 'المالية والمخزن' },
  { to: '/items', label: 'المخزن', Icon: Package },
  { to: '/custody', label: 'العهد', Icon: ClipboardList },
  { to: '/invoices', label: 'الفواتير', Icon: Receipt },
  { to: '/cash', label: 'النقدية مع الفنيين', Icon: Wallet },
  { section: 'المتابعة' },
  { to: '/reports', label: 'التقارير', Icon: BarChart3 },
  { to: '/broadcast', label: 'إرسال إشعار', Icon: Megaphone },
  { to: '/settings', label: 'الإعدادات', Icon: Settings },
] as const;

function targetOf(n: Notification) {
  const id = n.data?.id;
  switch (n.data?.type) {
    case 'ticket': return `/tickets/${id}`;
    case 'machine': return `/machines/${id}`;
    case 'invoice': return `/invoices/${id}`;
    case 'customer': return `/customers/${id}`;
    case 'workshop': return `/workshop/${id}`;
    case 'technician': return `/technicians/${id}`;
    case 'item': return '/items';
    default: return null;
  }
}

function BellMenu() {
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const { data } = useApi<Paged<Notification> & { unread: number }>('/notifications', { pageSize: 15 }, { refetchInterval: 30000 });
  const readAll = useAction(() => api('/notifications/read-all', { method: 'POST' }));
  const read = useAction((id: number) => api(`/notifications/${id}/read`, { method: 'POST' }));
  const del = useAction((id: number) => api(`/notifications/${id}`, { method: 'DELETE' }));
  const delMany = useAction((onlyRead: boolean) => api(`/notifications${onlyRead ? '?read=true' : ''}`, { method: 'DELETE' }), 'تم الحذف');
  const confirm = useConfirm();
  const hasRead = !!data?.items.some((n) => n.read);
  const clear = async (onlyRead: boolean) => {
    const ok = await confirm({
      title: onlyRead ? 'حذف الإشعارات المقروءة؟' : 'حذف كل الإشعارات؟',
      body: 'الإشعارات هتتمسح من عندك بس، ومش هتقدر ترجّعها.',
      confirmText: 'حذف', danger: true,
    });
    if (ok) delMany.mutate(onlyRead);
  };
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="relative rounded-lg p-2 text-ink-secondary hover:bg-canvas-soft" aria-label="الإشعارات">
        <Bell size={18} strokeWidth={1.75} />
        {!!data?.unread && (
          <span className="num absolute -top-0.5 -left-0.5 min-w-5 rounded-full bg-danger px-1 text-center text-[11px] font-semibold text-white">{data.unread}</span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="card absolute left-0 z-40 mt-2 w-80 max-w-[90vw] overflow-hidden shadow-level-2">
            <div className="flex items-center justify-between border-b border-hairline px-4 py-2.5">
              <span className="font-semibold">الإشعارات</span>
              {!!data?.unread && <button className="text-xs font-medium text-primary" onClick={() => readAll.mutate(undefined)}>تعليم الكل كمقروء</button>}
            </div>
            {!!data?.items.length && (
              <div className="flex items-center gap-3 border-b border-hairline bg-canvas-soft px-4 py-1.5 text-xs">
                {hasRead && <button className="font-medium text-ink-secondary hover:text-danger" onClick={() => clear(true)}>حذف المقروءة</button>}
                <button className="font-medium text-ink-secondary hover:text-danger" onClick={() => clear(false)}>حذف الكل</button>
              </div>
            )}
            <div className="max-h-96 overflow-y-auto">
              {data?.items.length === 0 && <div className="p-6 text-center text-sm text-ink-mute">لا توجد إشعارات</div>}
              {data?.items.map((n) => (
                <div key={n.id} className={`group relative border-b border-hairline last:border-0 ${n.read ? '' : 'bg-brand-ice/60'}`}>
                <button
                  onClick={() => {
                    if (!n.read) read.mutate(n.id);
                    const t = targetOf(n);
                    if (t) { nav(t); setOpen(false); }
                  }}
                  className="block w-full py-2.5 pl-10 pr-4 text-right hover:bg-canvas-soft"
                >
                  <div className="text-sm font-medium">{n.title}</div>
                  <div className="text-xs text-ink-mute">{n.body}</div>
                  <div className="mt-0.5 text-[11px] text-ink-mute">{dateTime(n.createdAt)}</div>
                </button>
                <button
                  aria-label="حذف الإشعار" title="حذف"
                  onClick={() => del.mutate(n.id)}
                  className="absolute left-2 top-2 rounded-md p-1.5 text-ink-mute opacity-60 hover:bg-[#fcecee] hover:text-danger group-hover:opacity-100"
                ><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const [menu, setMenu] = useState(false);
  const { data: stats } = useApi<any>('/dashboard', undefined, { refetchInterval: 60000 });
  const badges: Record<string, number> = { tickets: stats?.tickets?.NEW ?? 0, machines: stats?.pendingMachines ?? 0,
    workshop: (stats?.workshop?.REQUESTED ?? 0) + (stats?.pendingDeposits?.count ?? 0) };

  return (
    <div className="min-h-screen lg:flex">
      <aside className={`no-print fixed inset-y-0 right-0 z-40 flex w-60 transform flex-col border-l border-hairline bg-white transition lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${menu ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="flex h-16 items-center gap-3 px-5">
          <img src="/logo.png" alt="wecan" className="h-8 w-auto" />
        </div>
        <nav className="flex-1 overflow-y-auto px-3 pb-6">
          {nav.map((n, i) =>
            'section' in n ? (
              <div key={i} className="px-3 pb-1.5 pt-5 text-[12px] text-ink-mute">{n.section}</div>
            ) : (
              <NavLink
                key={n.to}
                to={n.to}
                end={'end' in n ? n.end : undefined}
                onClick={() => setMenu(false)}
                className={({ isActive }) =>
                  `group relative flex items-center gap-3 rounded-lg px-3 py-[7px] text-sm transition ${isActive ? 'bg-canvas-soft font-medium text-ink' : 'text-ink-secondary hover:bg-canvas-soft hover:text-ink'}`}
              >
                {({ isActive }) => (
                  <>
                    {isActive && <span className="absolute inset-y-1.5 -right-3 w-[3px] rounded-l bg-brand" />}
                    <n.Icon size={17} strokeWidth={1.75} className={isActive ? 'text-primary' : 'text-ink-mute group-hover:text-ink-secondary'} />
                    <span className="flex-1">{n.label}</span>
                    {'badge' in n && badges[n.badge] > 0 && (
                      <span className="num min-w-5 rounded-md bg-[#fcecee] px-1.5 text-center text-xs font-semibold text-danger">{badges[n.badge]}</span>
                    )}
                  </>
                )}
              </NavLink>
            ),
          )}
        </nav>
        <AppLinks />
      </aside>
      {menu && <div className="fixed inset-0 z-30 bg-ink/30 lg:hidden" onClick={() => setMenu(false)} />}

      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between border-b border-hairline bg-white/95 px-4 backdrop-blur sm:px-8">
          <button className="rounded-lg p-2 text-ink-secondary hover:bg-canvas-soft lg:hidden" onClick={() => setMenu(true)} aria-label="القائمة"><Menu size={20} /></button>
          <img src="/logo.png" alt="wecan" className="h-6 w-auto lg:hidden" />
          <div className="hidden lg:block" />
          <div className="flex items-center gap-1">
            <BellMenu />
            <div className="mx-2 hidden h-6 w-px bg-hairline sm:block" />
            <span className="hidden h-7 w-7 items-center justify-center rounded-full bg-ink text-xs font-semibold text-white sm:flex">{user?.name?.slice(0, 1)}</span>
            <span className="mr-2 hidden text-sm text-ink-secondary sm:inline">{user?.name}</span>
            <button onClick={logout} className="mr-2 rounded-lg p-2 text-ink-mute hover:bg-canvas-soft hover:text-danger" aria-label="خروج" title="خروج"><LogOut size={17} /></button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
    </div>
  );
}


/** روابط صفحات التطبيقات: تتنسخ وتتبعت للعملاء والفنيين (تحميل أندرويد أو نسخة المتصفح) */
const appLinks = [
  { path: '/customer/', label: 'تطبيق العملاء', Icon: Users, share: 'حمّل تطبيق wecan للعملاء عشان تطلب صيانة وتتابع طلباتك:' },
  { path: '/technician/', label: 'تطبيق الفنيين', Icon: HardHat, share: 'تطبيق wecan للفنيين:' },
];

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // متصفحات قديمة
    const t = document.createElement('textarea');
    t.value = text;
    document.body.appendChild(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
}

function AppLinks() {
  const toast = useToast();
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <div className="border-t border-hairline px-3 py-3">
      <div className="mb-1.5 px-2 text-[11px] font-medium text-ink-mute">روابط التطبيقات</div>
      {appLinks.map((a) => {
        const url = `${window.location.origin}${a.path}`;
        const done = copied === a.path;
        return (
          <div key={a.path} className="flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-canvas-soft">
            <a.Icon size={15} strokeWidth={1.75} className="shrink-0 text-ink-mute" />
            <span className="flex-1 truncate text-[13px] text-ink-secondary" title={url}>{a.label}</span>
            <button
              type="button"
              title="نسخ الرابط"
              aria-label={`نسخ رابط ${a.label}`}
              className={`rounded-md p-1.5 ${done ? 'text-success' : 'text-ink-mute hover:bg-white hover:text-primary'}`}
              onClick={async () => {
                await copyText(url);
                setCopied(a.path);
                toast(`اتنسخ رابط ${a.label}، ابعته في واتساب أو رسالة`);
                setTimeout(() => setCopied((c) => (c === a.path ? null : c)), 2000);
              }}
            >
              {done ? <Check size={15} /> : <Copy size={15} />}
            </button>
            <a
              title="إرسال على واتساب"
              aria-label={`إرسال رابط ${a.label} على واتساب`}
              className="rounded-md p-1.5 text-ink-mute hover:bg-white hover:text-primary"
              href={`https://wa.me/?text=${encodeURIComponent(`${a.share}\n${url}`)}`}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle size={15} />
            </a>
            <a title="فتح الصفحة" aria-label={`فتح صفحة ${a.label}`} className="rounded-md p-1.5 text-ink-mute hover:bg-white hover:text-primary" href={a.path} target="_blank" rel="noreferrer">
              <ExternalLink size={15} />
            </a>
          </div>
        );
      })}
    </div>
  );
}
