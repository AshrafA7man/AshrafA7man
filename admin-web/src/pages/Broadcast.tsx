import { Megaphone, Smartphone, X } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Field, PageHeader, useConfirm } from '../components/ui';
import { api } from '../lib/api';
import { dateTime, num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { audienceLabel } from '../lib/labels';
import type { Audience, Paged, User } from '../lib/types';

interface PushResult { firebase: boolean; devices: number; success: number; failure: number; errors: Record<string, number> }
interface PushStatus { firebase: boolean; projectId: string | null; initError: string | null; byRole: Record<string, { devices: number; users: number }> }

/** شرح أشهر أخطاء Firebase بالعربي */
function explain(err: string) {
  if (/mismatched-credential|SenderId mismatch/i.test(err)) return 'ملف حساب الخدمة على السيرفر من مشروع Firebase غير مشروع التطبيقات. نزّل المفتاح من نفس المشروع.';
  if (/third-party-auth-error|invalid-apns/i.test(err)) return 'مشكلة في مصادقة Firebase.';
  if (/registration-token-not-registered|invalid-registration-token/i.test(err)) return 'الجهاز ده اتمسح منه التطبيق أو اتسطّب من جديد (اتشال من القائمة تلقائياً).';
  if (/PERMISSION_DENIED|permission|cloudmessaging|FCM API|has not been used|disabled/i.test(err)) return 'خدمة Firebase Cloud Messaging API مش مفعّلة في المشروع، أو حساب الخدمة مالوش صلاحية.';
  return '';
}

function SendResult({ sent }: { sent: { recipients: number; push?: PushResult } }) {
  const p = sent.push;
  return (
    <div className="space-y-1 rounded-lg border border-hairline bg-canvas-soft px-3 py-2 text-sm">
      <div className="text-success">اتحفظ في التطبيق لـ {num(sent.recipients)} شخص ✓</div>
      {!p ? null : !p.firebase ? (
        <div className="text-warning">إشعار الموبايل: Firebase مش مفعّل على السيرفر.</div>
      ) : p.devices === 0 ? (
        <div className="text-warning">إشعار الموبايل: مفيش ولا جهاز مسجّل للمستلمين دول. لازم يسجّلوا دخول من نسخة التطبيق الجديدة ويوافقوا على الإشعارات.</div>
      ) : (
        <div className={p.failure ? 'text-danger' : 'text-success'}>إشعار الموبايل: وصل لـ {num(p.success)} جهاز{p.failure ? `، وفشل لـ ${num(p.failure)}` : ' ✓'}</div>
      )}
      {p && Object.entries(p.errors).map(([e, n]) => (
        <div key={e} className="text-xs text-danger" dir="auto">
          {explain(e) && <div className="font-medium">{explain(e)}</div>}
          <div className="num text-ink-mute" dir="ltr">{e} ({n})</div>
        </div>
      ))}
    </div>
  );
}

function PushStatusCard({ status }: { status?: PushStatus }) {
  if (!status) return null;
  const row = (label: string, role: string) => {
    const r = status.byRole[role];
    return <div className="flex justify-between"><span className="text-ink-secondary">{label}</span><span className="num">{r ? `${num(r.users)} شخص · ${num(r.devices)} جهاز` : <span className="text-warning">ولا جهاز</span>}</span></div>;
  };
  return (
    <Card title="حالة إشعارات الموبايل">
      <div className="space-y-2 text-sm">
        <div className="flex justify-between"><span className="text-ink-secondary">Firebase على السيرفر</span>
          {status.firebase ? <Badge tone="green">مفعّل</Badge> : <Badge tone="red">مش مفعّل</Badge>}</div>
        {status.projectId && <div className="flex justify-between"><span className="text-ink-secondary">المشروع</span><span className="num" dir="ltr">{status.projectId}</span></div>}
        {status.initError && <div className="text-xs text-danger" dir="ltr">{status.initError}</div>}
        {row('فنيين مسجّلين للإشعارات', 'TECHNICIAN')}
        {row('مديرين فنيين مسجّلين للإشعارات', 'SUPERVISOR')}
        {row('عملاء مسجّلين للإشعارات', 'CUSTOMER')}
      </div>
    </Card>
  );
}

type Picked = { id: number; name: string; role: 'TECHNICIAN' | 'SUPERVISOR' | 'CUSTOMER' };

export default function Broadcast() {
  const [audience, setAudience] = useState<Audience>('ALL_TECHNICIANS');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [picked, setPicked] = useState<Picked[]>([]);
  const [search, setSearch] = useState('');
  const { data: techs } = useApi<User[]>('/technicians', { role: 'all' });
  const { data: customers } = useApi<Paged<User>>(audience === 'SELECTED' && search.length >= 2 ? '/customers' : null, { search, pageSize: 8 });
  const { data: log } = useApi<any[]>('/notifications/broadcasts');
  const send = useAction((b: object) => api('/notifications/send', { body: b }));
  const confirm = useConfirm();
  const del = useAction((bid: number) => api(`/notifications/broadcasts/${bid}`, { method: 'DELETE' }), 'اتمسحت من السجل ومن عند اللي وصلتهم');
  const [sent, setSent] = useState<{ recipients: number; push?: PushResult } | null>(null);
  const { data: status } = useApi<PushStatus>('/notifications/push-status');

  const add = (p: Picked) => setPicked((x) => (x.some((y) => y.id === p.id) ? x : [...x, p]));
  const techMatches = (techs ?? []).filter((t) => t.active && (!search || t.name.includes(search)));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSent(null);
    send.mutate(
      { audience, title, body, userIds: audience === 'SELECTED' ? picked.map((p) => p.id) : undefined },
      { onSuccess: (r: any) => { setSent({ recipients: r.recipients, push: r.push }); setTitle(''); setBody(''); setPicked([]); } },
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
                    <button type="button" key={`t${t.id}`} onClick={() => add({ id: t.id, name: t.name, role: t.role === 'SUPERVISOR' ? 'SUPERVISOR' : 'TECHNICIAN' })} className="rounded-full border border-hairline bg-white px-3 py-1 text-xs hover:border-primary">
                      + {t.name} <span className="text-ink-mute">({t.role === 'SUPERVISOR' ? 'مدير فنيين' : 'فني'})</span>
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
            {sent && <SendResult sent={sent} />}
            <div className="flex justify-end">
              {audience === 'SELECTED' && !picked.length && <span className="ml-3 self-center text-xs text-ink-mute">اختار عميل أو فني واحد على الأقل</span>}
              <Button type="submit" loading={send.isPending} disabled={audience === 'SELECTED' && !picked.length}><Megaphone size={16} /> إرسال</Button>
            </div>
          </form>
        </Card>

        <div className="space-y-4 lg:col-span-2">
        <PushStatusCard status={status} />
        <Card title="معاينة على الموبايل">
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
      </div>

      <Card title="الإشعارات اللي اتبعتت" className="mt-4">
        {!log?.length ? <Empty>لسه مفيش إشعارات اتبعتت</Empty> : (
          <table className="table-base">
            <thead><tr><th>العنوان</th><th>لمين</th><th>عدد المستلمين</th><th>بواسطة</th><th>التاريخ</th><th /></tr></thead>
            <tbody>
              {log.map((b) => (
                <tr key={b.id}>
                  <td><div className="font-medium">{b.title}</div><div className="line-clamp-1 text-xs text-ink-mute">{b.body}</div></td>
                  <td><Badge tone="blue">{audienceLabel[b.audience as Audience]}</Badge></td>
                  <td className="num">{num(b.recipients)}</td>
                  <td>{b.createdBy.name}</td>
                  <td className="text-xs text-ink-mute">{dateTime(b.createdAt)}</td>
                  <td>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        if (await confirm({
                          title: `مسح "${b.title}"؟`,
                          body: 'هتتشال من السجل ومن صفحة الإشعارات عند كل اللي وصلتهم. الإشعار اللي ظهر قبل كده على موبايلاتهم مش هيترجع.',
                          confirmText: 'مسح',
                          danger: true,
                        })) del.mutate(b.id);
                      }}
                    >مسح</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
