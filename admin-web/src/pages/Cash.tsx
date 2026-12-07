import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, ModalActions } from '../components/ui';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';

export default function CashPage() {
  const { data, isLoading } = useApi<{ id: number; name: string; active: boolean; balance: string }[]>('/cash/technicians');
  const [handover, setHandover] = useState<{ id: number; balance: number } | null>(null);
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
                  <td><Link className="text-primary" to={`/technicians/${t.id}`}>{t.name}</Link></td>
                  <td className="font-semibold">{money(t.balance)}</td>
                  <td><Button size="sm" variant="success" disabled={Number(t.balance) <= 0} title={Number(t.balance) <= 0 ? 'مفيش فلوس مع الفني' : undefined} onClick={() => setHandover({ id: t.id, balance: Number(t.balance) })}>استلام</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {handover && <HandoverModal open onClose={() => setHandover(null)} technicianId={handover.id} balance={handover.balance} />}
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
