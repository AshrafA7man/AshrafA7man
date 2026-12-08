import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { useAction, useApi } from '../lib/hooks';
import { Button, ErrorBox, Field, Loading, Modal, ModalActions } from './ui';

type Kind = 'customers' | 'tickets' | 'invoices';

const titles: Record<Kind, string> = { customers: 'حذف العميل نهائياً', tickets: 'حذف البلاغ نهائياً', invoices: 'حذف الفاتورة نهائياً' };
const after: Record<Kind, string> = { customers: '/customers', tickets: '/tickets', invoices: '/invoices' };

/** اللي هيتمسح مع كل نوع، من بيانات السيرفر */
function lines(kind: Kind, p: any): string[] {
  if (kind === 'customers') {
    return [
      'حساب العميل وبياناته، ومش هيقدر يدخل التطبيق تاني',
      `${p.machines} ماكينة/طابعة وقراءات العداد بتاعتها`,
      `${p.tickets} بلاغ بسجلاتها`,
      `${p.invoices} فاتورة${p.paidInvoices ? ` (منهم ${p.paidInvoices} متدفع منها فلوس)` : ''} ومدفوعاتها`,
      ...(p.workshop ? [`${p.workshop} طلب صيانة داخلية`] : []),
      ...(p.deposits ? [`${p.deposits} عربون`] : []),
      'إشعاراته',
    ];
  }
  if (kind === 'tickets') {
    return [
      `البلاغ وسجله (${p.events} حركة)`,
      ...(p.invoices ? [`${p.invoices} فاتورة مربوطة بيه (${p.invoiceNumbers.map((n: number) => '#' + n).join('، ')})${p.paidInvoices ? `، منهم ${p.paidInvoices} متدفع منها فلوس` : ''}`] : []),
    ];
  }
  return [
    `الفاتورة #${p.number} (${money(p.total)})، ${p.lines} بند`,
    ...(p.payments ? [`${p.payments} دفعة متسجلة عليها (${money(p.paidAmount)})`] : []),
  ];
}

/**
 * الحذف النهائي للمدير: بيعرض كل اللي هيتمسح، وبيطلب كلمة السر بتاعته للتأكيد.
 */
export function PurgeModal({ kind, id, open, onClose }: { kind: Kind; id: number | string; open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const [password, setPassword] = useState('');
  const { data: preview, isLoading, error } = useApi<any>(open ? `/purge/${kind}/${id}` : null);
  const purge = useAction(() => api(`/purge/${kind}/${id}`, { body: { password } }), 'تم الحذف نهائياً');

  return (
    <Modal open={open} onClose={() => { setPassword(''); onClose(); }} title={titles[kind]}>
      {isLoading ? <Loading /> : error ? <ErrorBox error={error} /> : preview && (
        <form onSubmit={(e) => { e.preventDefault(); purge.mutate(undefined, { onSuccess: () => { onClose(); nav(after[kind], { replace: true }); } }); }}>
          <div className="mb-4 rounded-lg border border-danger/30 bg-[#fcecee] p-4 text-sm text-danger">
            <div className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle size={18} /> تحذير: الحذف ده نهائي ومينفعش يترجع</div>
            <p className="mb-2">كل البيانات المربوطة هتتمسح معاه:</p>
            <ul className="list-disc space-y-1 pr-5">
              {lines(kind, preview).map((l) => <li key={l}>{l}</li>)}
            </ul>
          </div>
          <p className="mb-4 text-sm text-ink-secondary">
            الفواتير بتتلغي الأول قبل ما تتمسح: قطع الغيار بترجع لعهدة الفني أو المخزن، والفلوس اللي لسه مع الفني بتتشال من رصيده، عشان حسابات الفنيين تفضل مظبوطة.
          </p>
          <Field label="كلمة السر بتاعتك (للتأكيد)">
            <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          </Field>
          <ModalActions>
            <Button type="button" variant="ghost" onClick={onClose}>رجوع</Button>
            <Button type="submit" variant="danger" loading={purge.isPending} disabled={!password}>حذف نهائي</Button>
          </ModalActions>
        </form>
      )}
    </Modal>
  );
}
