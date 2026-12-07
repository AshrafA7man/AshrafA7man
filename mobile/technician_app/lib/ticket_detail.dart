import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'new_invoice.dart';
import 'offline.dart';
import 'reading_screen.dart';

class TicketDetailScreen extends StatefulWidget {
  const TicketDetailScreen({super.key, required this.id});
  final int id;
  @override
  State<TicketDetailScreen> createState() => _TicketDetailScreenState();
}

class _TicketDetailScreenState extends State<TicketDetailScreen> {
  final _key = GlobalKey<AsyncViewState<Json>>();

  Future<void> _act(String action, {String? note, String? success, String customer = ''}) async {
    // إنهاء العمل والفاتورة لسه على الموبايل: يتبعت بعدها أول ما النت يرجع
    if (action == 'complete' && Outbox.instance.hasInvoiceFor(widget.id)) {
      await Outbox.instance.addComplete(widget.id, customer);
      if (mounted) showMsg(context, 'هيتبعت للعميل مع الفاتورة أول ما النت يرجع');
      return;
    }
    try {
      await Api.instance.post('/tickets/${widget.id}/$action', {'note': ?note});
      if (mounted && success != null) showMsg(context, success);
      _key.currentState?.reload();
    } on ApiException catch (e) {
      if (!mounted) return;
      if (action == 'complete' && (e.status == 0 || e.status >= 500)) {
        await Outbox.instance.addComplete(widget.id, customer);
        if (mounted) showMsg(context, 'مفيش نت: إنهاء العمل اتحفظ وهيتبعت أول ما النت يرجع');
        return;
      }
      showMsg(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('بلاغ #${widget.id}')),
      body: AsyncView<Json>(
        key: _key,
        load: () async => await Api.instance.getCached('/tickets/${widget.id}') as Json,
        builder: (context, t, reload) {
          final status = t.str('status');
          final open = ['ASSIGNED', 'IN_PROGRESS', 'DONE'].contains(status);
          final m = t.obj('machine') ?? {};
          final c = t.obj('customer') ?? {};
          final contract = m.obj('contract');
          final images = (t['images'] as List?)?.cast<String>() ?? [];
          final invoices = t.list('invoices');
          final covered = t['underWarranty'] == true || m['ownership'] == 'RENTAL';

          return ListView(padding: const EdgeInsets.all(12), children: [
            SectionCard(
              title: 'طلب ${ticketTypeLabel[t['type']]}',
              trailing: StatusChip(ticketStatusLabel[status] ?? '', ticketStatusColor[status] ?? Colors.grey),
              children: [
                Text(t.str('description'), style: const TextStyle(height: 1.6)),
                if (images.isNotEmpty || t.str('testSheetUrl').isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    if (t.str('testSheetUrl').isNotEmpty) NetImage(t.str('testSheetUrl')),
                    for (final img in images) NetImage(img),
                  ]),
                ],
                if (t.str('closeReason').isNotEmpty) InfoRow('سبب الإغلاق', t.str('closeReason')),
              ],
            ),
            const SizedBox(height: 10),
            if (open) _Actions(status: status, onAction: _act, ticket: t, reload: reload),
            const SizedBox(height: 10),
            SectionCard(title: 'العميل', children: [
              InfoRow('الاسم', c.str('name')),
              if (c.str('companyName').isNotEmpty) InfoRow('الشركة', c.str('companyName')),
              if (c.str('address').isNotEmpty) InfoRow('العنوان', c.str('address')),
              const SizedBox(height: 6),
              OutlinedButton.icon(onPressed: () => callPhone(c.str('phone')), icon: const Icon(Icons.call), label: Text('اتصال ${c.str('phone')}')),
            ]),
            const SizedBox(height: 10),
            MachineLocationCard(
              machine: m,
              emptyHint: 'العميل محددش المكان على الخريطة. لو انت عنده دلوقتي، اضغط "حدد على الخريطة" عشان المرة الجاية.',
              onEdit: open
                  ? () async {
                      if (await editMachineLocation(context, m.intOf('id'), initial: latLngOf(m))) reload();
                    }
                  : null,
            ),            const SizedBox(height: 10),
            SectionCard(title: 'الماكينة', children: [
              InfoRow('الموديل', '${m.str('brand')} ${m.str('model')}'),
              if (m.str('serialNumber').isNotEmpty) InfoRow('رقم الشاسيه', m.str('serialNumber'), ltr: true),
              InfoRow('النوع', ownershipLabel[m['ownership']] ?? ''),
              if (m['ownership'] == 'WARRANTY') InfoRow('الضمان', t['underWarranty'] == true ? 'ساري حتى ${dateFmt(m['warrantyEnd'])}' : 'منتهي'),
              if (contract != null) InfoRow('العقد', '${money(contract['baseFee'])} / ${numFmt(contract['baseCopies'])} نسخة'),
              if (covered)
                Container(
                  margin: const EdgeInsets.only(top: 8),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(color: Colors.blue.shade50, borderRadius: BorderRadius.circular(8)),
                  child: const Text('الماكينة مشمولة (ضمان ساري أو إيجار): البنود هتطلع بدون مقابل تلقائياً.', style: TextStyle(color: Colors.blue)),
                ),
            ]),
            ListenableBuilder(
              listenable: Outbox.instance,
              builder: (context, _) {
                final pending = Outbox.instance.forTicket(widget.id);
                if (pending.isEmpty) return const SizedBox.shrink();
                return Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: SectionCard(title: 'على الموبايل (مستنية النت)', children: [
                    for (final e in pending)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: Icon(e.error != null ? Icons.error_outline : Icons.cloud_off, color: e.error != null ? Colors.red : Colors.orange),
                        title: Text(e.isInvoice ? 'فاتورة مبدئية${e.complete ? ' + إنهاء العمل' : ''}' : 'إنهاء العمل'),
                        subtitle: Text(e.error ?? dateTimeFmt(e.createdAt.toIso8601String())),
                        trailing: e.isInvoice ? Text(money(e.total), style: const TextStyle(fontWeight: FontWeight.bold)) : null,
                        onTap: () => e.isInvoice ? showOfflineInvoice(context, e) : Navigator.push(context, MaterialPageRoute(builder: (_) => const OutboxScreen())),
                      ),
                  ]),
                );
              },
            ),
            if (invoices.isNotEmpty) ...[
              const SizedBox(height: 10),
              SectionCard(title: 'الفواتير', children: [
                for (final inv in invoices)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text('فاتورة #${inv['number'] ?? inv['id']}'),
                    subtitle: Text(dateTimeFmt(inv['createdAt'])),
                    trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                      Text(money(inv['total']), style: const TextStyle(fontWeight: FontWeight.bold)),
                      StatusChip(invoiceStatusLabel[inv['status']] ?? '', invoiceStatusColor[inv['status']] ?? Colors.grey),
                    ]),
                    onTap: () async {
                      await Navigator.push(context, MaterialPageRoute(builder: (_) => InvoiceDetailScreen(id: inv.intOf('id'), canCollect: true)));
                      reload();
                    },
                  ),
              ]),
            ],
            const SizedBox(height: 10),
            SectionCard(title: 'سجل البلاغ', children: [TicketTimeline(t.list('events'))]),
            const SizedBox(height: 24),
          ]);
        },
      ),
    );
  }
}

class _Actions extends StatelessWidget {
  const _Actions({required this.status, required this.onAction, required this.ticket, required this.reload});
  final String status;
  final Future<void> Function(String action, {String? note, String? success, String customer}) onAction;
  final Json ticket;
  final Future<void> Function() reload;

  @override
  Widget build(BuildContext context) {
    final id = ticket.intOf('id');
    return SectionCard(children: [
      if (status == 'ASSIGNED')
        FilledButton.icon(
          icon: const Icon(Icons.play_arrow),
          label: const Text('بدء العمل'),
          onPressed: () => onAction('start', success: 'تم بدء العمل وإبلاغ العميل'),
        ),
      if (status == 'IN_PROGRESS' || status == 'ASSIGNED') ...[
        const SizedBox(height: 8),
        FilledButton.icon(
          style: FilledButton.styleFrom(backgroundColor: Colors.green.shade700),
          icon: const Icon(Icons.send),
          label: const Text('إنهاء العمل وإرسال الفاتورة'),
          onPressed: () async {
            final hasInvoice = ticket.list('invoices').any((i) => i['status'] != 'CANCELLED') || Outbox.instance.hasInvoiceFor(id);
            if (!hasInvoice) {
              // مفيش فاتورة: نعملها الأول، وبعد الحفظ البلاغ بيخلص تلقائياً
              final done = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => NewInvoiceScreen(ticket: ticket, completeAfter: true)));
              if (done == true) reload();
              return;
            }
            if (!context.mounted) return;
            if (!await confirmDialog(context, 'إنهاء العمل', 'الفاتورة هتتبعت للعميل، والطلب هيتقفل لما يضغط "إتمام وموافقة".')) return;
            await onAction('complete', success: 'تم إرسال الفاتورة للعميل', customer: ticket.obj('customer')?.str('name') ?? '');
          },
        ),
      ],
      if (status == 'DONE')
        const Padding(
          padding: EdgeInsets.only(bottom: 8),
          child: Text('الفاتورة اتبعتت للعميل وفي انتظار ضغطه على "إتمام وموافقة". لو اعترض، البلاغ هيرجعلك.', style: TextStyle(color: Colors.orange)),
        ),
      const SizedBox(height: 8),
      Row(children: [
        Expanded(
          child: OutlinedButton.icon(
            icon: const Icon(Icons.receipt_long),
            label: const Text('فاتورة'),
            onPressed: () async {
              final created = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => NewInvoiceScreen(ticket: ticket)));
              if (created == true) reload();
            },
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: OutlinedButton.icon(
            icon: const Icon(Icons.document_scanner),
            label: const Text('ورقة تست'),
            onPressed: () async {
              final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => ReadingScreen(machineId: ticket.obj('machine')!.intOf('id'), ticketId: id)));
              if (ok == true) reload();
            },
          ),
        ),
      ]),
      const SizedBox(height: 8),
      TextButton.icon(
        icon: const Icon(Icons.note_add),
        label: const Text('إضافة ملاحظة'),
        onPressed: () async {
          final note = await askText(context, title: 'إضافة ملاحظة', label: 'الملاحظة', confirm: 'حفظ');
          if (note == null || !context.mounted) return;
          if (await runAction(context, () => Api.instance.post('/tickets/$id/notes', {'reason': note}), success: 'تم الحفظ')) reload();
        },
      ),
    ]);
  }
}
