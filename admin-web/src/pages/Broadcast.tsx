import { Megaphone, Smartphone, X } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Field, PageHeader } from '../components/ui';
import { api } from '../lib/api';
import { dateTime, num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { audienceLabel } from '../lib/labels';
import type { Audience, Paged, User } from '../lib/types';

type Picked = { id: number; name: string; role: 'TECHNICIAN' | 'CUSTOMER' };

export default function Broadcast() {
  const [audience, setAudience] = useState<Audience>('ALL_TECHNICIANS');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [picked, setPicked] = useState<Picked[]>([]);
  const [search, setSearch] = useState('');
  const { data: techs } = useApi<User[]>('/technicians');
  const { data: customers } = useApi<Paged<User>>(audience === 'SELECTED' && search.length >= 2 ? '/customers' : null, { search, pageSize: 8 });
  const { data: log } = useApi<any[]>('/notifications/broadcasts');
  const send = useAction((b: object) => api('/notifications/send', { body: b }));
  const [sent, setSent] = useState<number | null>(null);

  const add = (p: Picked) => setPicked((x) => (x.some((y) => y.id === p.id) ? x : [...x, p]));
  const techMatches = (techs ?? []).filter((t) => t.active && (!search || t.name.includes(search)));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSent(null);
    send.mutate(
      { audience, title, body, userIds: audience === 'SELECTED' ? picked.map((p) => p.id) : undefined },
      { onSuccess: (r: any) => { setSent(r.recipients); setTitle(''); setBody(''); setPicked([]); } },
    );
  };

  return (
    <>
      <PageHeader title="إرسال إشعار" subtitle="يوصل في التطبيق، وكإشعار على الموبايل لو الإشعارات مفعّلة" />
      <div className="grid gap-4 lg:grid-cols-5">
        <Card title="إشعار جديد" className="lg:col-span-3">
          <form className="space-y-4" onSubmit={submit}>
            <div>
              <span className="label">يتبعت لمين؟</span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(Object.keys(audienceLabel) as Audience[]).map((a) => (
                  <button type="button" key={a} onClick={() => setAudience(a)}
                    className={`rounded-lg border px-3 py-2.5 text-sm transition ${audience === a ? 'border-primary bg-brand-ice font-medium text-primary' : 'border-hairline text-ink-secondary hover:bg-canvas-soft'}`}>
                    {audienceLabel[a]}
                  </button>
                ))}
              </div>
            </div>
            {audience === 'SELECTED' && (
              <div className="space-y-2 rounded-lg border border-hairline bg-canvas-soft p-3">
                <input className="input" placeholder="ابحث باسم فني أو اسم / تليفون عميل" value={search} onChange={(e) => setSearch(e.target.value)} />
                <div className="flex flex-wrap gap-1.5">
                  {techMatches.slice(0, 6).map((t) => (
                    <button type="button" key={`t${t.id}`} onClick={() => add({ id: t.id, name: t.name, role: 'TECHNICIAN' })} className="rounded-full border border-hairline bg-white px-3 py-1 text-xs hover:border-primary">
                      + {t.name} <span className="text-ink-mute">(فني)</span>
                    </button>
                  ))}
                  {customers?.items.map((c) => (
                    <button type="button" key={`c${c.id}`} onClick={() => add({ id: c.id, name: c.name, role: 'CUSTOMER' })} className="rounded-full border border-hairline bg-white px-3 py-1 text-xs hover:border-primary">
                      + {c.name} <span className="text-ink-mute">(عميل)</span>
                    </button>
                  ))}
                </div>
                {picked.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 border-t border-hairline pt-2">
                    {picked.map((p) => (
                      <span key={p.id} className="flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs text-white">
                        {p.name}
                        <button type="button" onClick={() => setPicked((x) => x.filter((y) => y.id !== p.id))} aria-label="إزالة"><X size={12} /></button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
            <Field label="العنوان"><input className="input" required minLength={2} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً: عرض خاص على الحبر" /></Field>
            <Field label="نص الإشعار"><textarea className="input" rows={4} required minLength={2} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
            <ErrorBox error={send.error} />
            {sent !== null && <div className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">تم الإرسال لـ {num(sent)} شخص</div>}
            <div className="flex justify-end">
              <Button type="submit" loading={send.isPending} disabled={audience === 'SELECTED' && !picked.length}><Megaphone size={16} /> إرسال</Button>
            </div>
          </form>
        </Card>

        <Card title="معاينة على الموبايل" className="lg:col-span-2">
          <div className="mx-auto max-w-xs rounded-[28px] bg-ink p-3 shadow-level-2">
            <div className="rounded-[20px] bg-canvas-soft p-3">
              <div className="flex gap-3 rounded-xl bg-white p-3 shadow-level-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-ice text-primary"><Smartphone size={18} /></span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-ink">{title || 'عنوان الإشعار'}</div>
                  <div className="line-clamp-3 text-xs text-ink-secondary">{body || 'نص الإشعار هيظهر هنا'}</div>
                </div>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <Card title="الإشعارات اللي اتبعتت" className="mt-4">
        {!log?.length ? <Empty>لسه مفيش إشعارات اتبعتت</Empty> : (
          <table className="table-base">
            <thead><tr><th>العنوان</th><th>لمين</th><th>عدد المستلمين</th><th>بواسطة</th><th>التاريخ</th></tr></thead>
            <tbody>
              {log.map((b) => (
                <tr key={b.id}>
                  <td><div className="font-medium">{b.title}</div><div className="line-clamp-1 text-xs text-ink-mute">{b.body}</div></td>
                  <td><Badge tone="blue">{audienceLabel[b.audience as Audience]}</Badge></td>
                  <td className="num">{num(b.recipients)}</td>
                  <td>{b.createdBy.name}</td>
                  <td className="text-xs text-ink-mute">{dateTime(b.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
