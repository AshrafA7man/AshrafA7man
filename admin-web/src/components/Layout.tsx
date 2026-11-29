import { ReactNode, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dateTime } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import type { Notification, Paged } from '../lib/types';

const nav = [
  { to: '/', label: 'الرئيسية', icon: '◫', end: true },
  { to: '/tickets', label: 'البلاغات', icon: '🛠', badge: 'tickets' },
  { to: '/machines', label: 'الماكينات', icon: '🖨', badge: 'machines' },
  { to: '/customers', label: 'العملاء', icon: '👥' },
  { to: '/technicians', label: 'الفنيين', icon: '👷' },
  { to: '/items', label: 'المخزن', icon: '📦' },
  { to: '/invoices', label: 'الفواتير', icon: '🧾' },
  { to: '/rental-billing', label: 'فواتير الإيجار', icon: '📈' },
  { to: '/cash', label: 'النقدية مع الفنيين', icon: '💵' },
];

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

function Bell() {
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const { data } = useApi<Paged<Notification> & { unread: number }>('/notifications', { pageSize: 15 }, { refetchInterval: 30000 });
  const readAll = useAction(() => api('/notifications/read-all', { method: 'POST' }));
  const read = useAction((id: number) => api(`/notifications/${id}/read`, { method: 'POST' }));
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="relative rounded-lg p-2 text-xl hover:bg-slate-100" aria-label="الإشعارات">
        🔔
        {!!data?.unread && (
          <span className="absolute -top-0.5 -left-0.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-bold text-white">{data.unread}</span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="card absolute left-0 z-40 mt-2 w-80 max-w-[90vw] overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
              <span className="font-semibold">الإشعارات</span>
              {!!data?.unread && <button className="text-xs text-brand-600" onClick={() => readAll.mutate(undefined)}>تعليم الكل كمقروء</button>}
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
                  className={`block w-full border-b border-slate-50 px-3 py-2 text-right hover:bg-slate-50 ${n.read ? '' : 'bg-brand-50/50'}`}
                >
                  <div className="text-sm font-medium">{n.title}</div>
                  <div className="text-xs text-slate-500">{n.body}</div>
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
      <aside className={`no-print fixed inset-y-0 right-0 z-40 w-64 transform bg-slate-900 text-slate-200 transition lg:static lg:translate-x-0 ${menu ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="flex h-16 items-center gap-2 border-b border-slate-800 px-5">
          <span className="text-2xl">🖨</span>
          <span className="font-bold">إدارة الصيانة</span>
        </div>
        <nav className="space-y-1 p-3">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              onClick={() => setMenu(false)}
              className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${isActive ? 'bg-brand-600 text-white' : 'hover:bg-slate-800'}`}
            >
              <span className="w-5 text-center">{n.icon}</span>
              <span className="flex-1">{n.label}</span>
              {n.badge && badges[n.badge] > 0 && <span className="rounded-full bg-red-500 px-2 text-xs font-bold text-white">{badges[n.badge]}</span>}
            </NavLink>
          ))}
        </nav>
      </aside>
      {menu && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setMenu(false)} />}

      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur">
          <button className="rounded-lg p-2 text-xl hover:bg-slate-100 lg:hidden" onClick={() => setMenu(true)} aria-label="القائمة">☰</button>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-2">
            <Bell />
            <span className="hidden text-sm text-slate-600 sm:inline">{user?.name}</span>
            <button onClick={logout} className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">خروج</button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
