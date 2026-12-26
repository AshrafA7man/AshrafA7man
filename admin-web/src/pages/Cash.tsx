import { Receipt, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, Field, ImageUpload, Loading, Modal, PageHeader, Pagination, ModalActions, useConfirm } from '../components/ui';
import { api, fileUrl } from '../lib/api';
import { customerName, dateTime, money } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { cashIn, cashTypeLabel } from '../lib/labels';
import type { Paged } from '../lib/types';

export default function CashPage() {
  const { data, isLoading } = useApi<{ id: number; name: string; active: boolean; balance: string; role?: string; supervisors?: { id: number; name: string }[] }[]>('/cash/technicians');
  const [handover, setHandover] = useState<{ id: number; balance: number } | null>(null);
  const [money2, setMoney2] = useState<{ id: number; balance: number; mode: 'advance' | 'expense' } | null>(null);
  const total = data?.reduce((s, t) => s + Number(t.balance), 0) ?? 0;
  return (
    <>
      <PageHeader title="النقدية مع الفنيين" subtitle={`الإجمالي: ${money(total)}`} />
      <Card>
        {isLoading ? <Loading /> : !data?.length ? <Empty /> : (
          <table className="table-base">
            <thead><tr><th>الفني</th><th>المبلغ معه</th><th /></tr></thead>
            <tbody>
              {data.map((t) => (
                <tr key={t.id}>
                  <td>
                    <Link className="text-primary" to={`/technicians/${t.id}`}>{t.name}</Link>
                    {t.role === 'SUPERVISOR' && <span className="mr-1"><Badge tone="violet">مدير فنيين</Badge></span>}
                    {!!t.supervisors?.length && <span className="block text-xs text-ink-mute">فريق {t.supervisors.map((s) => s.name).join('، ')}</span>}
                  </td>
                  <td className="font-semibold">{money(t.balance)}</td>
                  <td>
                    <div className="flex flex-wrap justify-end gap-1">
                      <Button size="sm" variant="secondary" onClick={() => setMoney2({ id: t.id, balance: Number(t.balance), mode: 'advance' })}>عهدة نقدية</Button>
                      <Button size="sm" variant="secondary" disabled={Number(t.balance) <= 0} onClick={() => setMoney2({ id: t.id, balance: Number(t.balance), mode: 'expense' })}>مصروف</Button>
                      <Button size="sm" variant="success" disabled={Number(t.balance) <= 0} title={Number(t.balance) <= 0 ? 'مفيش فلوس مع الفني' : undefined} onClick={() => setHandover({ id: t.id, balance: Number(t.balance) })}>استلام</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <ExpensesCard />
      {handover && <HandoverModal open onClose={() => setHandover(null)} technicianId={handover.id} balance={handover.balance} />}
      {money2 && <CashMoveModal open onClose={() => setMoney2(null)} technicianId={money2.id} balance={money2.balance} mode={money2.mode} />}
    </>
  );
}

export function HandoverModal({ open, onClose, technicianId, balance }: { open: boolean; onClose: () => void; technicianId: number; balance: number }) {
  const [amount, setAmount] = useState(String(balance));
  const [note, setNote] = useState('');
  const act = useAction((body: object) => api('/cash/handover', { body }), 'تم تسجيل الاستلام');
  return (
    <Modal open={open} onClose={onClose} title="استلام نقدية من الفني">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act.mutate({ technicianId, amount: Number(amount), note: note || undefined }, { onSuccess: onClose }); }}>
        <div className="text-sm text-ink-mute">رصيد الفني: <b>{money(balance)}</b></div>
        <Field label="المبلغ المستلم"><input className="input" type="number" min={0.01} max={balance} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="ملاحظة"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <ErrorBox error={act.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" variant="success" loading={act.isPending}>تأكيد</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

/** آخر المصروفات والعُهد النقدية لكل الفنيين (للمراجعة) */
function ExpensesCard() {
  const [page, setPage] = useState(1);
  const [type, setType] = useState('EXPENSE,ADVANCE');
  const { data } = useApi<Paged<any> & { totals: Record<string, string> }>('/cash/movements', { type, page, pageSize: 15 });
  return (
    <Card
      title="المصروفات والعُهد النقدية"
      className="mt-6"
      actions={
        <select className="input w-auto" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
          <option value="EXPENSE,ADVANCE">الكل</option>
          <option value="EXPENSE">المصروفات</option>
          <option value="ADVANCE">العُهد النقدية</option>
        </select>
      }
    >
      {data && (
        <div className="mb-3 flex flex-wrap gap-4 text-sm text-ink-secondary">
          {type.includes('ADVANCE') && <span>إجمالي العُهد: <b className="text-ink">{money(data.totals.ADVANCE ?? 0)}</b></span>}
          {type.includes('EXPENSE') && <span>إجمالي المصروفات: <b className="text-ink">{money(data.totals.EXPENSE ?? 0)}</b></span>}
        </div>
      )}
      {!data ? <Loading /> : !data.items.length ? <Empty>مفيش مصروفات أو عُهد لسه</Empty> : (
        <>
          <ul className="divide-y divide-hairline">
            {data.items.map((m) => <CashMovementRow key={m.id} m={m} showTechnician />)}
          </ul>
          <Pagination page={data.page} pages={data.pages} onChange={setPage} />
        </>
      )}
    </Card>
  );
}

/** سطر حركة نقدية: النوع والمبلغ والوصف والبلاغ والإيصال، ومسح العهدة/المصروف الغلط */
export function CashMovementRow({ m, showTechnician }: { m: any; showTechnician?: boolean }) {
  const confirm = useConfirm();
  const del = useAction(() => api(`/cash/movements/${m.id}`, { method: 'DELETE' }), 'تم المسح');
  const plus = cashIn(m.type);
  const editable = m.type === 'ADVANCE' || m.type === 'EXPENSE';
  return (
    <li className="flex flex-wrap items-start gap-3 py-2.5 text-sm">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={m.type === 'EXPENSE' ? 'amber' : m.type === 'ADVANCE' ? 'violet' : plus ? 'green' : 'gray'}>{m.type === 'HANDOVER' && m.peer ? 'تسليم لمدير الفنيين' : cashTypeLabel[m.type]}</Badge>
          {showTechnician && m.technician && <Link className="font-semibold text-primary" to={`/technicians/${m.technician.id}`}>{m.technician.name}</Link>}
          {m.note && <span className="text-ink">{m.invoice ? <Link className="text-primary" to={`/invoices/${m.invoice.id}`}>{m.note}</Link> : m.note}</span>}
        </div>
        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ink-mute">
          <span>{dateTime(m.createdAt)}</span>
          {m.peer && <span>{m.type === 'HANDOVER' || m.type === 'GIVE' ? 'لـ' : 'من'} <Link className="text-primary" to={`/technicians/${m.peer.id}`}>{m.peer.name}</Link></span>}
          {m.ticket && <Link className="text-primary" to={`/tickets/${m.ticket.id}`}>بلاغ #{m.ticket.id}{m.ticket.customer ? ` · ${customerName(m.ticket.customer)}` : ''}</Link>}
          {m.createdBy && m.type !== 'COLLECT' && m.type !== 'REVERSE' && <span>سجّلها: {m.createdBy.name}</span>}
          {m.receiptUrl && <a className="inline-flex items-center gap-1 text-primary" href={fileUrl(m.receiptUrl)} target="_blank" rel="noreferrer"><Receipt size={12} /> الإيصال</a>}
        </div>
      </div>
      <span className={`font-semibold ${plus ? 'text-emerald-600' : 'text-danger'}`}>{plus ? '+' : '−'}{money(m.amount)}</span>
      {editable && (
        <button
          className="text-ink-mute hover:text-danger"
          aria-label="مسح"
          title="مسح (لو اتسجلت غلط)"
          onClick={async () => {
            if (await confirm({ title: `مسح ${cashTypeLabel[m.type]} ${money(m.amount)}؟`, body: 'استخدمها لو الحركة اتسجلت غلط. رصيد الفني هيتعدّل.', confirmText: 'مسح', danger: true })) del.mutate(undefined);
          }}
        ><Trash2 size={14} /></button>
      )}
    </li>
  );
}

/** صرف عهدة نقدية للفني، أو تسجيل مصروف من النقدية اللي معاه. الوصف إجباري */
export function CashMoveModal({ open, onClose, technicianId, balance, mode }: { open: boolean; onClose: () => void; technicianId: number; balance: number; mode: 'advance' | 'expense' }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [ticketId, setTicketId] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const { data: tickets } = useApi<Paged<any>>(open ? '/tickets' : null, { technicianId, scope: 'open', pageSize: 50 });
  const act = useAction((body: object) => api(`/cash/${mode}`, { body }), mode === 'advance' ? 'تم صرف العهدة وإبلاغ الفني' : 'تم تسجيل المصروف');
  const expense = mode === 'expense';
  return (
    <Modal open={open} onClose={onClose} title={expense ? 'تسجيل مصروف للفني' : 'صرف عهدة نقدية للفني'}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        act.mutate({
          technicianId, amount: Number(amount), note: note.trim(),
          ...(ticketId ? { ticketId: Number(ticketId) } : {}),
          ...(expense && receiptUrl ? { receiptUrl } : {}),
        }, { onSuccess: onClose });
      }}>
        <div className="text-sm text-ink-mute">النقدية مع الفني دلوقتي: <b>{money(balance)}</b></div>
        <Field label="المبلغ">
          <input className="input" type="number" min={0.01} max={expense ? balance : undefined} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </Field>
        <Field label="الوصف" hint={expense ? 'مثلاً: مواصلات رايح جاي للعميل، أكل، ركنة' : 'مثلاً: عهدة لبلاغ في السويس (مواصلات وإقامة)'}>
          <input className="input" required minLength={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <Field label="البلاغ (اختياري)">
          <select className="input" value={ticketId} onChange={(e) => setTicketId(e.target.value)}>
            <option value="">— من غير بلاغ —</option>
            {tickets?.items.map((t) => <option key={t.id} value={t.id}>#{t.id} · {customerName(t.customer)}</option>)}
          </select>
        </Field>
        {expense && <Field label="صورة الإيصال (اختياري)"><ImageUpload value={receiptUrl} onChange={setReceiptUrl} label="رفع صورة الإيصال" /></Field>}
        <ErrorBox error={act.error} />
        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button type="submit" loading={act.isPending}>{expense ? 'تسجيل المصروف' : 'صرف العهدة'}</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
