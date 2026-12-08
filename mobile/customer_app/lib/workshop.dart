import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

const _closed = ['DELIVERED', 'REJECTED', 'CANCELLED'];
const _steps = ['REQUESTED', 'ACCEPTED', 'RECEIVED', 'IN_REPAIR', 'READY', 'DELIVERED'];

/// كارت الطلب في قايمة "طلباتي"
class WorkshopTile extends StatelessWidget {
  const WorkshopTile(this.o, {super.key, this.onTap, this.showMachine = true});
  final Json o;
  final VoidCallback? onTap;
  final bool showMachine;
  @override
  Widget build(BuildContext context) {
    final m = o.obj('machine') ?? {};
    final s = o.str('status');
    final waiting = o.list('deposits').where((d) => d['status'] == 'PENDING').length;
    return Card(
      color: s == 'READY' ? Colors.green.shade50 : null,
      child: ListTile(
        contentPadding: const EdgeInsets.all(12),
        leading: Icon(Icons.storefront, color: Theme.of(context).colorScheme.primary),
        title: Text('صيانة داخلية #${o['id']}', style: const TextStyle(fontWeight: FontWeight.bold)),
        subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(showMachine ? '${m.str('model')} · ${dateFmt(o['createdAt'])}' : dateFmt(o['createdAt'])),
          Text(o.obj('location')?.str('name') ?? ''),
          if (s == 'ACCEPTED') const Text('سلّم الماكينة في المكان', style: TextStyle(color: Colors.orange, fontWeight: FontWeight.bold)),
          if (s == 'READY') const Text('الماكينة جاهزة، تقدر تستلمها', style: TextStyle(color: Colors.green, fontWeight: FontWeight.bold)),
          if (waiting > 0) Text('عربون في انتظار المراجعة', style: TextStyle(color: Colors.orange.shade800)),
        ]),
        trailing: StatusChip(workshopStatusLabel[s] ?? '', workshopStatusColor[s] ?? Colors.grey),
        onTap: onTap,
      ),
    );
  }
}

class WorkshopDetailScreen extends StatelessWidget {
  const WorkshopDetailScreen({super.key, required this.id});
  final int id;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text('صيانة داخلية #$id')),
        body: AsyncView<Json>(
          load: () async => await Api.instance.get('/workshop/$id') as Json,
          builder: (context, o, reload) {
            final s = o.str('status');
            final m = o.obj('machine') ?? {};
            final loc = o.obj('location') ?? {};
            final locPos = latLngOf(loc);
            final deposits = o.list('deposits');
            final invoices = o.list('invoices').where((i) => i['status'] != 'CANCELLED').toList();
            final closed = _closed.contains(s);
            final confirmed = deposits.where((d) => d['status'] == 'APPROVED').fold<double>(0, (a, d) => a + d.numOf('amount'));
            final due = invoices.where((i) => i['status'] == 'UNPAID').fold<double>(0, (a, i) => a + i.numOf('total') - i.numOf('paidAmount'));

            return RefreshIndicator(
              onRefresh: () async => reload(),
              child: ListView(padding: const EdgeInsets.all(12), children: [
                SectionCard(
                  title: '${m.str('brand')} ${m.str('model')}',
                  trailing: StatusChip(workshopStatusLabel[s] ?? '', workshopStatusColor[s] ?? Colors.grey),
                  children: [
                    if (m.str('serialNumber').isNotEmpty) InfoRow('رقم الشاسيه', m.str('serialNumber'), ltr: true),
                    InfoRow('المشكلة', o.str('description')),
                    if (o['estimatedCost'] != null) InfoRow('التكلفة المتوقعة', money(o['estimatedCost'])),
                    if (o['dropOffAt'] != null && s == 'ACCEPTED') InfoRow('معاد التسليم', dateFmt(o['dropOffAt'])),
                    if (o.str('accessories').isNotEmpty) InfoRow('اتسلم معاها', o.str('accessories')),
                    if (o.str('rejectReason').isNotEmpty) InfoRow('سبب الرفض', o.str('rejectReason')),
                  ],
                ),
                if (!closed || s == 'DELIVERED') ...[
                  const SizedBox(height: 10),
                  _Steps(status: s),
                ],
                const SizedBox(height: 10),
                _Hint(status: s),
                const SizedBox(height: 10),
                SectionCard(title: 'مكان الصيانة', children: [
                  Text(loc.str('name'), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                  if (loc.str('address').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(loc.str('address'))),
                  const SizedBox(height: 8),
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    if (loc.str('phone').isNotEmpty)
                      OutlinedButton.icon(onPressed: () => callPhone(loc.str('phone')), icon: const Icon(Icons.call), label: const Text('اتصال')),
                    if (locPos != null)
                      OutlinedButton.icon(onPressed: () => openDirections(locPos), icon: const Icon(Icons.directions), label: const Text('الاتجاهات')),
                  ]),
                ]),
                const SizedBox(height: 10),
                SectionCard(
                  title: 'العربون',
                  trailing: closed
                      ? null
                      : TextButton.icon(
                          icon: const Icon(Icons.add_card, size: 18),
                          label: const Text('دفع عربون'),
                          onPressed: () async {
                            final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => DepositScreen(order: o)));
                            if (ok == true) reload();
                          },
                        ),
                  children: [
                    if (deposits.isEmpty)
                      Text(closed ? 'مفيش عربون' : 'تقدر تدفع عربون (تحويل أو كاش) ويتخصم من الفاتورة.', style: const TextStyle(color: Colors.grey)),
                    for (final d in deposits)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: d.str('receiptUrl').isNotEmpty ? NetImage(d.str('receiptUrl'), size: 44) : const Icon(Icons.payments_outlined),
                        title: Text(money(d['amount']), style: const TextStyle(fontWeight: FontWeight.bold)),
                        subtitle: Text([
                          paymentMethodLabel[d['method']] ?? '',
                          dateFmt(d['createdAt']),
                          if (d.str('rejectReason').isNotEmpty) 'السبب: ${d.str('rejectReason')}',
                        ].join(' · ')),
                        trailing: StatusChip(depositStatusLabel[d['status']] ?? '', depositStatusColor[d['status']] ?? Colors.grey),
                      ),
                    if (confirmed > 0) Padding(padding: const EdgeInsets.only(top: 4), child: Text('العربون المؤكَّد: ${money(confirmed)} (بيتخصم من الفاتورة)', style: const TextStyle(color: Colors.green))),
                  ],
                ),
                if (invoices.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  SectionCard(title: 'الفاتورة', children: [
                    for (final inv in invoices)
                      InvoiceTile(inv, onTap: () async {
                        await Navigator.push(context, MaterialPageRoute(builder: (_) => InvoiceDetailScreen(id: inv.intOf('id'))));
                        reload();
                      }),
                    if (due > 0) Padding(padding: const EdgeInsets.only(top: 6), child: Text('الباقي عليك: ${money(due)}', style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.orange))),
                  ]),
                ],
                const SizedBox(height: 10),
                SectionCard(title: 'سجل الطلب', children: [_Timeline(o.list('events'))]),
                if (s == 'REQUESTED' || s == 'ACCEPTED') ...[
                  const SizedBox(height: 16),
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(foregroundColor: Colors.red),
                    icon: const Icon(Icons.cancel_outlined),
                    label: const Text('إلغاء الطلب'),
                    onPressed: () async {
                      final reason = await askText(context, title: 'إلغاء الطلب', label: 'السبب', confirm: 'إلغاء الطلب');
                      if (reason == null || !context.mounted) return;
                      if (await runAction(context, () => Api.instance.post('/workshop/$id/cancel', {'reason': reason}), success: 'تم إلغاء الطلب')) reload();
                    },
                  ),
                  if (confirmed > 0) const Padding(padding: EdgeInsets.only(top: 6), child: Text('لو ألغيت، الإدارة هتتواصل معاك عشان ترد العربون.', style: TextStyle(color: Colors.grey, fontSize: 12))),
                ],
              ]),
            );
          },
        ),
      );
}

/// مراحل الطلب من الطلب لحد التسليم
class _Steps extends StatelessWidget {
  const _Steps({required this.status});
  final String status;
  @override
  Widget build(BuildContext context) {
    final at = _steps.indexOf(status);
    final scheme = Theme.of(context).colorScheme;
    const labels = ['الطلب', 'الموافقة', 'الاستلام', 'الإصلاح', 'جاهزة', 'اتسلمت'];
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 8),
        child: Row(children: [
          for (final (i, l) in labels.indexed)
            Expanded(
              child: Column(children: [
                CircleAvatar(
                  radius: 12,
                  backgroundColor: i <= at ? scheme.primary : Colors.grey.shade300,
                  child: i < at || (i == at && status == 'DELIVERED')
                      ? const Icon(Icons.check, size: 14, color: Colors.white)
                      : Text('${i + 1}', style: TextStyle(fontSize: 11, color: i <= at ? Colors.white : Colors.grey.shade700)),
                ),
                const SizedBox(height: 4),
                Text(l, style: TextStyle(fontSize: 11, fontWeight: i == at ? FontWeight.bold : FontWeight.normal, color: i <= at ? null : Colors.grey)),
              ]),
            ),
        ]),
      ),
    );
  }
}

class _Hint extends StatelessWidget {
  const _Hint({required this.status});
  final String status;
  @override
  Widget build(BuildContext context) {
    final (IconData icon, Color color, String text)? h = switch (status) {
      'REQUESTED' => (Icons.hourglass_top, Colors.orange, 'طلبك وصل للإدارة. هيوصلك إشعار أول ما يتوافق عليه.'),
      'ACCEPTED' => (Icons.store, Colors.orange, 'تمام، اتوافق على الطلب. سلّم الماكينة في المكان اللي تحت.'),
      'RECEIVED' => (Icons.inventory_2, Colors.blue, 'الماكينة وصلت مركز الصيانة وهتدخل الإصلاح قريب.'),
      'IN_REPAIR' => (Icons.build, Colors.blue, 'الماكينة في الإصلاح دلوقتي.'),
      'READY' => (Icons.check_circle, Colors.green, 'الماكينة جاهزة! تقدر تستلمها من المكان اللي تحت.'),
      'DELIVERED' => (Icons.verified, Colors.green, 'استلمت الماكينة. شكراً لتعاملك معانا.'),
      _ => null,
    };
    if (h == null) return const SizedBox.shrink();
    return Card(
      color: h.$2.withValues(alpha: 0.08),
      child: ListTile(leading: Icon(h.$1, color: h.$2), title: Text(h.$3)),
    );
  }
}

class _Timeline extends StatelessWidget {
  const _Timeline(this.events);
  final List<Json> events;
  @override
  Widget build(BuildContext context) => Column(children: [
        for (final (i, e) in events.indexed)
          IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Column(children: [
                Container(width: 12, height: 12, margin: const EdgeInsets.only(top: 4), decoration: BoxDecoration(color: workshopStatusColor[e['toStatus']] ?? Colors.blue, shape: BoxShape.circle)),
                if (i < events.length - 1) Expanded(child: Container(width: 2, color: Colors.grey.shade300)),
              ]),
              const SizedBox(width: 12),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(bottom: 14),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text.rich(TextSpan(children: [
                      TextSpan(text: e.obj('actor')?.str('name') ?? '', style: const TextStyle(fontWeight: FontWeight.bold)),
                      if (e['fromStatus'] != e['toStatus'] && e['toStatus'] != null) TextSpan(text: '  ←  ${workshopStatusLabel[e['toStatus']] ?? ''}'),
                    ])),
                    if (e.str('note').isNotEmpty) Text(e.str('note'), style: TextStyle(color: Colors.grey.shade700)),
                    Text(dateTimeFmt(e['createdAt']), style: const TextStyle(fontSize: 11, color: Colors.grey)),
                  ]),
                ),
              ),
            ]),
          ),
      ]);
}

/// طلب دفع عربون: المبلغ + طريقة الدفع + صورة الإيصال، والإدارة بتراجع
class DepositScreen extends StatefulWidget {
  const DepositScreen({super.key, required this.order});
  final Json order;
  @override
  State<DepositScreen> createState() => _DepositScreenState();
}

class _DepositScreenState extends State<DepositScreen> {
  final _amount = TextEditingController();
  final _note = TextEditingController();
  String _method = 'VODAFONE_CASH';
  String? _receipt;
  bool _busy = false;

  Future<void> _submit() async {
    final amount = double.tryParse(_amount.text.trim());
    if (amount == null || amount < 1) return showMsg(context, 'اكتب المبلغ', error: true);
    if (_method != 'CASH' && _receipt == null) return showMsg(context, 'ارفع صورة إيصال التحويل', error: true);
    setState(() => _busy = true);
    try {
      await Api.instance.post('/workshop/${widget.order['id']}/deposits', {
        'amount': amount,
        'method': _method,
        'receiptUrl': ?_receipt,
        if (_note.text.trim().isNotEmpty) 'note': _note.text.trim(),
      });
      if (mounted) {
        showMsg(context, 'تم إرسال العربون، هيوصلك إشعار بعد المراجعة');
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) showMsg(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final est = widget.order['estimatedCost'];
    return Scaffold(
      appBar: AppBar(title: const Text('دفع عربون')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (est != null)
          Card(child: ListTile(leading: const Icon(Icons.info_outline), title: Text('التكلفة المتوقعة: ${money(est)}'))),
        const SizedBox(height: 8),
        TextField(
          controller: _amount,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: const InputDecoration(labelText: 'المبلغ (ج.م)'),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          initialValue: _method,
          decoration: const InputDecoration(labelText: 'طريقة الدفع'),
          items: [for (final e in paymentMethodLabel.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
          onChanged: (v) => setState(() => _method = v ?? _method),
        ),
        const SizedBox(height: 16),
        Text(_method == 'CASH' ? 'صورة الإيصال (اختياري)' : 'صورة إيصال التحويل', style: const TextStyle(fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        ImagePickField(label: 'تصوير الإيصال', value: _receipt, onChanged: (v) => setState(() => _receipt = v)),
        const SizedBox(height: 12),
        TextField(controller: _note, decoration: const InputDecoration(labelText: 'ملاحظة (اختياري)')),
        const SizedBox(height: 8),
        const Text('الإدارة هتراجع الإيصال وتأكّد العربون، وبعدها بيتخصم من الفاتورة.', style: TextStyle(color: Colors.grey, fontSize: 12)),
        const SizedBox(height: 24),
        FilledButton(onPressed: _busy ? null : _submit, child: const Text('إرسال')),
      ]),
    );
  }
}
