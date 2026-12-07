import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Card, Empty, ErrorBox, Field, Loading, PageHeader, Thumb, DateInput, useLeaveGuard } from '../components/ui';
import { api } from '../lib/api';
import { date, dateTime, isoDate, money, num } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import type { Invoice, Machine, Paged } from '../lib/types';

/** حساب فاتورة الإيجار على الواجهة (نفس معادلة السيرفر) للعرض الفوري أثناء التعديل */
function calc(prev: number, cur: number, baseFee: number, baseCopies: number, extraPrice: number) {
  const copies = Math.max(0, cur - prev);
  const extra = Math.max(0, copies - baseCopies);
  const extraAmount = Math.round(extra * extraPrice * 100) / 100;
  return { copies, extra, extraAmount, total: baseFee + extraAmount };
}

export default function RentalBilling() {
  const [params, setParams] = useSearchParams();
  const machineId = params.get('machineId');
  const { data: machines, isLoading } = useApi<Paged<Machine>>('/machines', { ownership: 'RENTAL', status: 'ACTIVE', pageSize: 200 });

  return (
    <>
      <PageHeader title="فواتير الإيجار" subtitle="اختار ماكينة، والسيستم هيحسب الفاتورة من آخر قراءة عداد، وإنت تراجعها قبل الحفظ" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="ماكينات الإيجار">
          {isLoading ? <Loading /> : !machines?.items.length ? <Empty>مفيش ماكينات إيجار مفعّلة</Empty> : (
            <div className="-m-2 max-h-[70vh] overflow-y-auto">
              {machines.items.map((m) => (
                <button key={m.id} onClick={() => setParams({ machineId: String(m.id) })}
                  className={`block w-full rounded-lg p-2 text-right text-sm hover:bg-canvas-soft ${String(m.id) === machineId ? 'bg-brand-ice ring-1 ring-brand-mist' : ''}`}>
                  <div className="font-medium">{m.customer?.name}</div>
                  <div className="text-xs text-ink-mute">{m.model} · <span dir="ltr">{m.serialNumber}</span></div>
                </button>
              ))}
            </div>
          )}
        </Card>
        <div className="lg:col-span-2">
          {machineId ? <RentalForm key={machineId} machineId={Number(machineId)} /> : <Card><Empty>اختار ماكينة من القائمة</Empty></Card>}
        </div>
      </div>
    </>
  );
}

function RentalForm({ machineId }: { machineId: number }) {
  const nav = useNavigate();
  const { data: p, isLoading, error } = useApi<any>('/invoices/rental-preview', { machineId });
  const { data: history } = useApi<Paged<Invoice>>('/invoices', { machineId, type: 'RENTAL', pageSize: 5 });
  const [f, setF] = useState({ prev: '', cur: '', baseFee: '', baseCopies: '', extraPrice: '', start: '', end: '', discount: '0', notes: '' });
  useEffect(() => {
    if (!p) return;
    setF({
      prev: String(p.previousCounter), cur: String(p.currentCounter),
      baseFee: String(Number(p.contract.baseFee)), baseCopies: String(p.contract.baseCopies), extraPrice: String(Number(p.contract.extraCopyPrice)),
      start: isoDate(p.periodStart), end: isoDate(p.periodEnd), discount: '0', notes: '',
    });
  }, [p]);
  const c = useMemo(() => calc(Number(f.prev), Number(f.cur), Number(f.baseFee), Number(f.baseCopies), Number(f.extraPrice)), [f]);
  const create = useAction((body: object) => api<Invoice>('/invoices/rental', { body }), 'تم إنشاء الفاتورة وإرسال إشعار للعميل');
  const set = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  const counterBack = Number(f.cur) < Number(f.prev);
  const net = c.total - (Number(f.discount) || 0);
  const negative = !counterBack && net < 0;
  const [tried, setTried] = useState(false);
  // منع ضياع التعديلات لو خرجت من الصفحة قبل الحفظ
  const dirty = useRef(false);
  useLeaveGuard(useCallback(() => dirty.current && !create.isSuccess, [create.isSuccess]));

  if (isLoading) return <Card><Loading /></Card>;
  if (error) return <Card><ErrorBox error={error} /></Card>;
  if (!p) return null;

  return (
    <div className="space-y-4">
      <Card title={`${p.customer.name} — ${p.machine.model}${p.machine.serialNumber ? ` (${p.machine.serialNumber})` : ''}`}>
        {p.warnings.map((w: string) => <div key={w} className="mb-2 rounded-lg bg-[#fdf4e3] px-3 py-2 text-sm text-warning">⚠ {w}</div>)}
        {p.latestReading && (
          <div className="mb-4 flex items-center gap-4 rounded-lg bg-canvas-soft p-3 text-sm">
            {p.latestReading.imageUrl && <Thumb src={p.latestReading.imageUrl} />}
            <div>
              <div>آخر قراءة: <b>{num(p.latestReading.counter)}</b></div>
              <div className="text-xs text-ink-mute">{dateTime(p.latestReading.createdAt)}</div>
            </div>
          </div>
        )}
        <form className="space-y-4" onInput={() => { dirty.current = true; }} onSubmit={(e) => {
          e.preventDefault();
          if (counterBack || negative) { setTried(true); return; }
          create.mutate({
            machineId, previousCounter: Number(f.prev), currentCounter: Number(f.cur),
            periodStart: f.start, periodEnd: f.end,
            baseFee: Number(f.baseFee), baseCopies: Number(f.baseCopies), extraCopyPrice: Number(f.extraPrice),
            discount: Number(f.discount) || 0, notes: f.notes || undefined,
          }, { onSuccess: (inv) => { dirty.current = false; nav(`/invoices/${inv.id}`); } });
        }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="من تاريخ"><DateInput required value={f.start} max={f.end || undefined} onChange={(v) => setF({ ...f, start: v })} /></Field>
            <Field label="إلى تاريخ"><DateInput required value={f.end} min={f.start || undefined} onChange={(v) => setF({ ...f, end: v })} /></Field>
            <Field label="العداد السابق" hint={p.lastInvoiceId ? `من فاتورة #${p.lastInvoiceNumber ?? p.lastInvoiceId}` : 'عداد بداية العقد'}><input type="number" min={0} className="input" required {...set('prev')} /></Field>
            <Field label="العداد الحالي" error={counterBack ? `لازم يكون ${num(Number(f.prev))} أو أكتر` : null}><input type="number" min={0} className="input" required {...set('cur')} /></Field>
            <Field label="المبلغ الثابت"><input type="number" min={0} step="0.01" className="input" required {...set('baseFee')} /></Field>
            <Field label="النسخ الأساسية"><input type="number" min={0} className="input" required {...set('baseCopies')} /></Field>
            <Field label="سعر النسخة الزيادة"><input type="number" min={0} step="0.0001" className="input" required {...set('extraPrice')} /></Field>
            <Field label="خصم" error={negative ? `الخصم أكبر من قيمة الفاتورة (${money(c.total)})` : null}><input type="number" min={0} step="0.01" className="input" {...set('discount')} /></Field>
          </div>
          <Field label="ملاحظات"><input className="input" {...set('notes')} /></Field>

          <div className="rounded-lg border border-hairline p-3 text-sm">
            {counterBack ? <div className="text-danger">العداد الحالي أقل من السابق، راجع القراءة</div> : (
              <div className="space-y-1">
                <div className="flex justify-between"><span>عدد النسخ</span><b>{num(c.copies)}</b></div>
                <div className="flex justify-between"><span>إيجار أساسي (حتى {num(Number(f.baseCopies))} نسخة)</span><span>{money(f.baseFee)}</span></div>
                <div className="flex justify-between"><span>نسخ زيادة: {num(c.extra)} × {f.extraPrice}</span><span>{money(c.extraAmount)}</span></div>
                {Number(f.discount) > 0 && <div className="flex justify-between"><span>خصم</span><span>− {money(f.discount)}</span></div>}
                <div className={`flex justify-between border-t border-hairline pt-2 text-lg font-bold ${negative ? 'text-danger' : ''}`}><span>الإجمالي</span><span>{money(net)}</span></div>
                {negative && <div className="text-xs font-medium text-danger">الإجمالي بالسالب: قلّل الخصم لحد {money(c.total)} بالكتير</div>}
              </div>
            )}
          </div>
          <ErrorBox error={create.error} />
          <div className="flex items-center justify-end gap-3">
            {tried && (counterBack || negative) && <span className="text-xs font-medium text-danger">صلّح الخانات المعلّمة بالأحمر الأول</span>}
            <Button type="submit" loading={create.isPending}>إنشاء الفاتورة</Button>
          </div>
        </form>
      </Card>
      {!!history?.items.length && (
        <Card title="آخر فواتير الإيجار">
          <table className="table-base">
            <thead><tr><th>#</th><th>الفترة</th><th>النسخ</th><th>الإجمالي</th></tr></thead>
            <tbody>
              {history.items.map((i) => (
                <tr key={i.id} className="cursor-pointer" onClick={() => nav(`/invoices/${i.id}`)}>
                  <td className="text-primary">#{i.number}</td>
                  <td className="text-xs">{date(i.periodStart)} — {date(i.periodEnd)}</td>
                  <td>{num(i.copies)}</td>
                  <td>{money(i.total)}{i.status === 'CANCELLED' && ' (ملغية)'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
