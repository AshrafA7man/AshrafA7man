import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../format.dart';
import '../labels.dart';
import '../theme.dart';
import '../widgets.dart';

/// قائمة الفواتير (العميل بيشوف فواتيره، والفني بيشوف الفواتير اللي عملها)
class InvoicesScreen extends StatelessWidget {
  const InvoicesScreen({super.key, this.title = 'الفواتير', this.canCollect = false});
  final String title;
  final bool canCollect;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(title)),
        body: AsyncView<Json>(
          load: () async => await Api.instance.get('/invoices', {'pageSize': 100}) as Json,
          builder: (context, data, reload) {
            final items = data.list('items');
            final totals = data.obj('totals') ?? {};
            if (items.isEmpty) return const EmptyView('لا توجد فواتير', icon: Icons.receipt_long);
            return ListView(padding: const EdgeInsets.all(12), children: [
              if ((totals['UNPAID'] ?? 0) != 0)
                Card(
                  color: Colors.orange.shade50,
                  child: ListTile(leading: const Icon(Icons.info_outline, color: Colors.orange), title: Text('غير مدفوع: ${money(totals['UNPAID'])}')),
                ),
              const SizedBox(height: 8),
              for (final inv in items) ...[
                InvoiceTile(inv, onTap: () async {
                  await Navigator.push(context, MaterialPageRoute(builder: (_) => InvoiceDetailScreen(id: inv.intOf('id'), canCollect: canCollect)));
                  reload();
                }),
                const SizedBox(height: 8),
              ],
            ]);
          },
        ),
      );
}

class InvoiceTile extends StatelessWidget {
  const InvoiceTile(this.inv, {super.key, this.onTap});
  final Json inv;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) {
    final m = inv.obj('machine');
    return Card(
      child: ListTile(
        onTap: onTap,
        title: Text('فاتورة ${invoiceTypeLabel[inv['type']]} #${inv['number'] ?? inv['id']}', style: const TextStyle(fontWeight: FontWeight.bold)),
        subtitle: Text([if (m != null) m.str('serialNumber').isEmpty ? m.str('model') : '${m.str('model')} (${m.str('serialNumber')})', dateFmt(inv['createdAt'])].join('\n')),
        isThreeLine: m != null,
        trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text(money(inv['total']), style: const TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 4),
          invoiceStatusChip(inv),
        ]),
      ),
    );
  }
}

class InvoiceDetailScreen extends StatelessWidget {
  const InvoiceDetailScreen({super.key, required this.id, this.canCollect = false});
  final int id;

  /// الفني يقدر يسجّل إنه حصّل الفاتورة
  final bool canCollect;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('الفاتورة')),
        body: AsyncView<Json>(
          load: () async => await Api.instance.get('/invoices/$id') as Json,
          builder: (context, inv, reload) {
            final m = inv.obj('machine');
            final lines = inv.list('lines');
            final rental = inv['type'] == 'RENTAL';
            return ListView(padding: const EdgeInsets.all(12), children: [
              SectionCard(
                title: 'فاتورة ${invoiceTypeLabel[inv['type']]} #${inv['number'] ?? inv['id']}',
                trailing: invoiceStatusChip(inv),
                children: [
                  InfoRow('العميل', inv.obj('customer')?.str('name') ?? ''),
                  if (m != null) InfoRow('الماكينة', [m.str('model'), if (m.str('serialNumber').isNotEmpty) m.str('serialNumber')].join(' - ')),
                  if (inv.obj('ticket') != null) InfoRow('البلاغ', '#${inv.obj('ticket')!['id']}'),
                  if (inv.obj('technician') != null) InfoRow('الفني', inv.obj('technician')!.str('name')),
                  InfoRow('التاريخ', dateTimeFmt(inv['createdAt'])),
                  if (inv['type'] == 'SERVICE' && inv['status'] != 'CANCELLED')
                    InfoRow('موافقة العميل', inv['customerApprovedAt'] != null ? 'تمت ${dateTimeFmt(inv['customerApprovedAt'])}' : 'في الانتظار'),
                  if (rental) ...[
                    InfoRow('الفترة', '${dateFmt(inv['periodStart'])} - ${dateFmt(inv['periodEnd'])}'),
                    InfoRow('العداد', '${numFmt(inv['previousCounter'])} ← ${numFmt(inv['currentCounter'])}'),
                    InfoRow('عدد النسخ', numFmt(inv['copies'])),
                    InfoRow('النسخ الأساسية', numFmt(inv['baseCopies'])),
                    InfoRow('النسخ الزيادة', numFmt(inv['extraCopies'])),
                  ],
                ],
              ),
              const SizedBox(height: 10),
              SectionCard(title: 'البنود', children: [
                for (final l in lines)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6),
                    child: Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(l.str('description')),
                          Text('${numFmt(l['qty'])} × ${money(l['unitPrice'])}${l['covered'] == true ? '  (مشمول)' : ''}',
                              style: TextStyle(fontSize: 12, color: l['covered'] == true ? Colors.blue : Colors.grey)),
                        ]),
                      ),
                      Text(money(l['total'])),
                    ]),
                  ),
                const Divider(),
                if (inv.numOf('discount') > 0) ...[
                  _TotalRow('الإجمالي قبل الخصم', money(inv['subtotal'])),
                  _TotalRow('الخصم', '- ${money(inv['discount'])}'),
                ],
                _TotalRow('الإجمالي', money(inv['total']), bold: true),
                if (inv.numOf('paidAmount') > 0 && inv['status'] != 'CANCELLED') _TotalRow('المدفوع', money(inv['paidAmount'])),
                if (_remaining(inv) > 0 && inv.numOf('paidAmount') > 0 && inv['status'] == 'UNPAID') _TotalRow('الباقي', money(_remaining(inv)), bold: true),
                if (inv['paidAt'] != null) Text('تم الدفع بالكامل ${dateTimeFmt(inv['paidAt'])}', style: const TextStyle(color: Colors.green, fontSize: 12)),
              ]),
              if (inv.list('payments').isNotEmpty) ...[
                const SizedBox(height: 10),
                SectionCard(title: 'الدفعات', children: [
                  for (final p in inv.list('payments'))
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Row(children: [
                        Expanded(child: Text('${dateFmt(p['paidAt'])} · ${paymentMethodLabel[p['method']] ?? ''}${p.obj('collectedBy') != null ? ' · ${p.obj('collectedBy')!.str('name')}' : ''}', style: const TextStyle(fontSize: 13))),
                        Text(money(p['amount']), style: const TextStyle(fontWeight: FontWeight.w600)),
                      ]),
                    ),
                ]),
              ],
              if (inv.str('notes').isNotEmpty) ...[
                const SizedBox(height: 10),
                SectionCard(title: 'ملاحظات', children: [Text(inv.str('notes'))]),
              ],
              if (canCollect && inv['status'] == 'UNPAID' && inv['customerApprovedAt'] == null && inv['type'] == 'SERVICE' && inv.numOf('paidAmount') == 0) ...[
                const SizedBox(height: 16),
                Card(
                  color: Colors.orange.shade50,
                  child: const ListTile(
                    leading: Icon(Icons.hourglass_top, color: Colors.orange),
                    title: Text('في انتظار موافقة العميل'),
                    subtitle: Text('تقدر تسجّل التحصيل بعد ما العميل يضغط "إتمام وموافقة" من تطبيقه.'),
                  ),
                ),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  icon: const Icon(Icons.edit_note, color: Colors.red),
                  label: const Text('إلغاء الفاتورة لتعديلها'),
                  onPressed: () async {
                    final reason = await askText(context, title: 'إلغاء الفاتورة', label: 'السبب', confirm: 'إلغاء الفاتورة');
                    if (reason == null || !context.mounted) return;
                    if (await runAction(context, () => Api.instance.post('/invoices/$id/cancel', {'reason': reason}),
                        success: 'تم الإلغاء والأصناف رجعت لعهدتك. اعمل فاتورة جديدة من صفحة البلاغ')) {
                      reload();
                    }
                  },
                ),
              ],
              if (canCollect && inv['status'] == 'UNPAID' && (inv['customerApprovedAt'] != null || inv['type'] != 'SERVICE')) ...[
                const SizedBox(height: 16),
                FilledButton.icon(
                  icon: const Icon(Icons.payments),
                  label: Text('تم تحصيل ${money(_remaining(inv))}'),
                  onPressed: () async {
                    if (!await confirmDialog(context, 'تأكيد التحصيل', 'المبلغ هيتسجل في عهدتك النقدية لحد ما تسلّمه للإدارة.')) return;
                    if (!context.mounted) return;
                    if (await runAction(context, () => Api.instance.post('/invoices/$id/pay', {}), success: 'تم تسجيل التحصيل')) reload();
                  },
                ),
              ],
            ]);
          },
        ),
      );
}

class _TotalRow extends StatelessWidget {
  const _TotalRow(this.label, this.value, {this.bold = false});
  final String label;
  final String value;
  final bool bold;
  @override
  Widget build(BuildContext context) {
    final s = TextStyle(fontWeight: bold ? FontWeight.bold : FontWeight.normal, fontSize: bold ? 17 : 14);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(children: [Expanded(child: Text(label, style: s)), Text(value, style: s)]),
    );
  }
}

double _remaining(Json inv) => (inv.numOf('total') - inv.numOf('paidAmount')).clamp(0, double.infinity).toDouble();

/// حالة الفاتورة، مع "مدفوعة جزئياً" لو اتدفع منها جزء
Widget invoiceStatusChip(Json inv) {
  final partial = inv['status'] == 'UNPAID' && inv.numOf('paidAmount') > 0;
  return partial
      ? const StatusChip('مدفوعة جزئياً', Brand.primary)
      : StatusChip(invoiceStatusLabel[inv['status']] ?? '', invoiceStatusColor[inv['status']] ?? Colors.grey);
}
