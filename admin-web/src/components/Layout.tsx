import {
  BarChart3, Bell, ClipboardList, HardHat, LayoutDashboard, LogOut, MapPin, Megaphone, Menu, Package, Printer, Receipt, TrendingUp, Users, Wallet, Wrench,
} from 'lucide-react';
import { ReactNode, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dateTime } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import type { Notification, Paged } from '../lib/types';

const nav = [
  { section: 'التشغيل' },
  { to: '/', label: 'الرئيسية', Icon: LayoutDashboard, end: true },
  { to: '/tickets', label: 'البلاغات', Icon: Wrench, badge: 'tickets' },
  { to: '/machines', label: 'الماكينات', Icon: Printer, badge: 'machines' },
  { to: '/customers', label: 'العملاء', Icon: Users },
  { to: '/technicians', label: 'الفنيين', Icon: HardHat },
  { to: '/map', label: 'مواقع الفنيين', Icon: MapPin },
  { section: 'المالية والمخزن' },
  { to: '/items', label: 'المخزن', Icon: Package },
  { to: '/custody', label: 'العهد', Icon: ClipboardList },
  { to: '/invoices', label: 'الفواتير', Icon: Receipt },
  { to: '/rental-billing', label: 'فواتير الإيجار', Icon: TrendingUp },
  { to: '/cash', label: 'النقدية مع الفنيين', Icon: Wallet },
  { section: 'المتابعة' },
  { to: '/reports', label: 'التقارير', Icon: BarChart3 },
  { to: '/broadcast', label: 'إرسال إشعار', Icon: Megaphone },
] as const;

function targetOf(n: Notification) {
  const id = n.data?.id;
  switch (n.data?.type) {
    case 'ticket': return `/tickets/${id}`;
    case 'machine': return `/machines/${id}`;
    case 'invoice': return `/invoices/${id}`;
    case 'customer': return `/customers/${id}`;
    default: return null;
  }
}

function BellMenu() {
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const { data } = useApi<Paged<Notification> & { unread: number }>('/notifications', { pageSize: 15 }, { refetchInterval: 30000 });
  const readAll = useAction(() => api('/notifications/read-all', { method: 'POST' }));
  const read = useAction((id: number) => api(`/notifications/${id}/read`, { method: 'POST' }));
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="relative rounded-full p-2 text-ink-secondary hover:bg-canvas-soft" aria-label="الإشعارات">
        <Bell size={20} strokeWidth={1.75} />
        {!!data?.unread && (
          <span className="num absolute -top-0.5 -left-0.5 min-w-5 rounded-full bg-danger px-1 text-center text-[11px] font-semibold text-white">{data.unread}</span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="card absolute left-0 z-40 mt-2 w-80 max-w-[90vw] overflow-hidden shadow-level-2">
            <div className="flex items-center justify-between border-b border-hairline px-3 py-2">
              <span className="font-semibold">الإشعارات</span>
              {!!data?.unread && <button className="text-xs font-medium text-primary" onClick={() => readAll.mutate(undefined)}>تعليم الكل كمقروء</button>}
            </div>
            <div className="max-h-96 overflow-y-auto">
              {data?.items.length === 0 && <div className="p-6 text-center text-sm text-slate-400">لا توجد إشعارات</div>}
              {data?.items.map((n) => (
                <button
                  key={n.id}
                  onClick={() => {
                    if (!n.read) read.mutate(n.id);
                    const t = targetOf(n);
                    if (t) { nav(t); setOpen(false); }
                  }}
                  className={`block w-full border-b border-slate-50 px-3 py-2 text-right hover:bg-canvas-soft ${n.read ? '' : 'bg-brand-ice'}`}
                >
                  <div className="text-sm font-medium">{n.title}</div>
                  <div className="text-xs text-ink-mute">{n.body}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{dateTime(n.createdAt)}</div>
                </button>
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
  const badges: Record<string, number> = { tickets: stats?.tickets?.NEW ?? 0, machines: stats?.pendingMachines ?? 0 };

  return (
    <div className="min-h-screen lg:flex">
      <aside className={`no-print fixed inset-y-0 right-0 z-40 flex w-64 transform flex-col bg-shell text-white/80 transition lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${menu ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="m-3 rounded-lg bg-white px-4 py-3">
          <img src="/logo.png" alt="wecan" className="mx-auto h-9 w-auto" />
          <div className="mt-1 text-center text-[11px] font-medium text-ink-mute">نظام الصيانة والتأجير</div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
          {nav.map((n, i) =>
            'section' in n ? (
              <div key={i} className="px-3 pb-1 pt-4 text-[11px] font-semibold text-white/40">{n.section}</div>
            ) : (
              <NavLink
                key={n.to}
                to={n.to}
                end={'end' in n ? n.end : undefined}
                onClick={() => setMenu(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${isActive ? 'bg-white/10 font-medium text-white shadow-[inset_-3px_0_0_#0b9eda]' : 'hover:bg-white/5 hover:text-white'}`}
              >
                <n.Icon size={18} strokeWidth={1.75} />
                <span className="flex-1">{n.label}</span>
                {'badge' in n && badges[n.badge] > 0 && <span className="num rounded-full bg-danger px-2 text-xs font-semibold text-white">{badges[n.badge]}</span>}
              </NavLink>
            ),
          )}
        </nav>
      </aside>
      {menu && <div className="fixed inset-0 z-30 bg-ink/30 lg:hidden" onClick={() => setMenu(false)} />}

      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between border-b border-hairline bg-white/90 px-4 backdrop-blur sm:px-6">
          <button className="rounded-full p-2 text-ink-secondary hover:bg-canvas-soft lg:hidden" onClick={() => setMenu(true)} aria-label="القائمة"><Menu size={22} /></button>
          <img src="/logo.png" alt="wecan" className="h-7 w-auto lg:hidden" />
          <div className="hidden lg:block" />
          <div className="flex items-center gap-1">
            <BellMenu />
            <span className="mx-2 hidden h-8 w-8 items-center justify-center rounded-full bg-brand-ice text-sm font-semibold text-primary sm:flex">{user?.name?.slice(0, 1)}</span>
            <span className="hidden text-sm text-ink-secondary sm:inline">{user?.name}</span>
            <button onClick={logout} className="mr-1 rounded-full p-2 text-ink-mute hover:bg-canvas-soft hover:text-danger" aria-label="خروج" title="خروج"><LogOut size={18} /></button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}

