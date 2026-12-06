import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

class RequestDetailScreen extends StatefulWidget {
  const RequestDetailScreen({super.key, required this.id});
  final int id;
  @override
  State<RequestDetailScreen> createState() => _RequestDetailScreenState();
}

class _RequestDetailScreenState extends State<RequestDetailScreen> {
  final _key = GlobalKey<AsyncViewState<Json>>();

  Future<void> _post(String action, Map<String, dynamic> body, String success) async {
    if (await runAction(context, () => Api.instance.post('/tickets/${widget.id}/$action', body), success: success)) {
      _key.currentState?.reload();
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text('طلب #${widget.id}')),
        body: AsyncView<Json>(
          key: _key,
          load: () async => await Api.instance.get('/tickets/${widget.id}') as Json,
          builder: (context, t, reload) {
            final status = t.str('status');
            final m = t.obj('machine') ?? {};
            final tech = t.obj('technician');
            final invoices = t.list('invoices');
            return ListView(padding: const EdgeInsets.all(12), children: [
              SectionCard(
                title: 'طلب ${ticketTypeLabel[t['type']]}',
                trailing: StatusChip(ticketStatusLabel[status] ?? '', ticketStatusColor[status] ?? Colors.grey),
                children: [
                  InfoRow('الماكينة', '${m.str('brand')} ${m.str('model')}'),
                  if (m.str('serialNumber').isNotEmpty) InfoRow('رقم الشاسيه', m.str('serialNumber'), ltr: true),
                  InfoRow('التاريخ', dateTimeFmt(t['createdAt'])),
                  if (tech != null) InfoRow('الفني', tech.str('name')),
                  const SizedBox(height: 6),
                  Text(t.str('description')),
                  if (t.str('closeReason').isNotEmpty) InfoRow('ملاحظة الإغلاق', t.str('closeReason')),
                ],
              ),
              if (tech != null && tech.str('phone').isNotEmpty && ['ASSIGNED', 'IN_PROGRESS'].contains(status)) ...[
                const SizedBox(height: 8),
                OutlinedButton.icon(onPressed: () => callPhone(tech.str('phone')), icon: const Icon(Icons.call), label: Text('اتصال بالفني ${tech.str('name')}')),
              ],
              if (status == 'DONE') ...[
                const SizedBox(height: 10),
                _ApprovalCard(
                  invoices: invoices.where((i) => i['status'] != 'CANCELLED').toList(),
                  onApprove: () async {
                    if (await confirmDialog(context, 'إتمام وموافقة', 'بتأكد إن الشغل خلص وإنك موافق على الفاتورة. الطلب هيتقفل.', confirm: 'موافق')) {
                      await _post('confirm', {}, 'شكراً لك، تم إغلاق الطلب');
                    }
                  },
                  onObject: () async {
                    final reason = await askText(context, title: 'عندك اعتراض؟', label: 'اكتب المشكلة (في الشغل أو في الفاتورة)', confirm: 'إرسال');
                    if (reason != null) await _post('reopen', {'reason': reason}, 'تم إبلاغ الفني والإدارة');
                  },
                ),
              ],
              if (status == 'NEW') ...[
                const SizedBox(height: 8),
                TextButton.icon(
                  icon: const Icon(Icons.cancel_outlined, color: Colors.red),
                  label: const Text('إلغاء الطلب', style: TextStyle(color: Colors.red)),
                  onPressed: () async {
                    final reason = await askText(context, title: 'إلغاء الطلب', confirm: 'إلغاء الطلب');
                    if (reason != null) await _post('cancel', {'reason': reason}, 'تم إلغاء الطلب');
                  },
                ),
              ],
              if (invoices.isNotEmpty && status != 'DONE') ...[
                const SizedBox(height: 10),
                for (final inv in invoices) ...[
                  InvoiceTile(inv, onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => InvoiceDetailScreen(id: inv.intOf('id'))))),
                  const SizedBox(height: 6),
                ],
              ],
              const SizedBox(height: 10),
              SectionCard(title: 'متابعة الطلب', children: [TicketTimeline(t.list('events'))]),
            ]);
          },
        ),
      );
}

/// الفاتورة اللي الفني بعتها مع زرار "إتمام وموافقة"
class _ApprovalCard extends StatelessWidget {
  const _ApprovalCard({required this.invoices, required this.onApprove, required this.onObject});
  final List<Json> invoices;
  final VoidCallback onApprove;
  final VoidCallback onObject;

  @override
  Widget build(BuildContext context) {
    final total = invoices.fold<double>(0, (s, i) => s + i.numOf('total'));
    return Card(
      color: Colors.orange.shade50,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('الفني خلّص الشغل وبعتلك الفاتورة', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 10),
          for (final inv in invoices) ...[
            for (final l in inv.list('lines'))
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 3),
                child: Row(children: [
                  Expanded(child: Text('${l.str('description')} × ${numFmt(l['qty'])}${l['covered'] == true ? ' (مشمول)' : ''}')),
                  Text(money(l['total'])),
                ]),
              ),
            if (inv.numOf('discount') > 0)
              Row(children: [const Expanded(child: Text('خصم')), Text('- ${money(inv['discount'])}')]),
          ],
          const Divider(),
          Row(children: [
            const Expanded(child: Text('الإجمالي', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 17))),
            Text(money(total), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 17)),
          ]),
          if (total > 0)
            const Padding(
              padding: EdgeInsets.only(top: 4),
              child: Text('الدفع كاش للفني', style: TextStyle(color: Colors.grey, fontSize: 12)),
            ),
          const SizedBox(height: 14),
          FilledButton.icon(
            style: FilledButton.styleFrom(backgroundColor: Colors.green.shade700),
            icon: const Icon(Icons.check_circle),
            label: const Text('إتمام وموافقة'),
            onPressed: onApprove,
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            icon: const Icon(Icons.report_problem, color: Colors.red),
            label: const Text('عندي اعتراض'),
            onPressed: onObject,
          ),
        ]),
      ),
    );
  }
}
