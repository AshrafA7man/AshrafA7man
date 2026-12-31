import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'offline.dart';

class _Line {
  _Line({this.itemId, required this.description, required this.price, this.covered = false, this.available, this.minPrice = 0});
  final int? itemId;
  String description;
  double price;
  /// سعر البيع المتسجل للصنف: الفني يقدر يزوّد عليه بس
  final double minPrice;
  int qty = 1;
  bool covered;
  final int? available; // المتاح في العهدة (لبنود الأصناف)
  double get total => covered ? 0 : price * qty;
}

/// فاتورة الفني: الأصناف بتتخصم من عهدته تلقائياً
class NewInvoiceScreen extends StatefulWidget {
  const NewInvoiceScreen({super.key, required this.ticket, this.completeAfter = false});
  final Json ticket;

  /// بعد حفظ الفاتورة: إنهاء العمل وإرسالها للعميل
  final bool completeAfter;
  @override
  State<NewInvoiceScreen> createState() => _NewInvoiceScreenState();
}

class _NewInvoiceScreenState extends State<NewInvoiceScreen> {
  final _lines = <_Line>[];
  final _discount = TextEditingController(text: '0');
  final _notes = TextEditingController();
  final _counter = TextEditingController();
  String? _testSheet;
  bool _busy = false;
  late final bool _covered;
  late final bool _hasMeter;
  late final bool _hasTest;
  late Future<List<Json>> _custody;

  @override
  void initState() {
    super.initState();
    _covered = widget.ticket['underWarranty'] == true;
    _hasMeter = (widget.ticket['meterReadings'] as List?)?.isNotEmpty ?? false;
    _hasTest = widget.ticket.str('testSheetUrl').isNotEmpty;
    // العهدة المحفوظة (لو مفيش نت) ناقص الأصناف اللي في فواتير لسه متبعتتش
    _custody = Api.instance.getCached('/custody/me').then((v) {
      final reserved = Outbox.instance.reservedQty();
      return asList(v)
          .map((b) => {...b, 'qty': b.intOf('qty') - (reserved[b.intOf('itemId')] ?? 0)})
          .where((b) => b.intOf('qty') > 0)
          .toList();
    });
  }

  double get _subtotal => _lines.fold(0, (s, l) => s + l.total);
  double get _total => (_subtotal - (double.tryParse(_discount.text) ?? 0)).clamp(0, double.infinity);

  Future<void> _addItem(List<Json> custody) async {
    final available = custody.where((b) => !_lines.any((l) => l.itemId == b.intOf('itemId'))).toList();
    if (available.isEmpty) return showMsg(context, 'مفيش أصناف تانية في عهدتك', error: true);
    final b = await showModalBottomSheet<Json>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => ListView(shrinkWrap: true, children: [
        const Padding(padding: EdgeInsets.all(12), child: Text('اختار صنف من عهدتك', style: TextStyle(fontWeight: FontWeight.bold))),
        for (final b in available)
          ListTile(
            title: Text(b.obj('item')!.str('name')),
            subtitle: Text('متاح ${b['qty']} ${b.obj('item')!.str('unit')} · ${money(b.obj('item')!['price'])}'),
            onTap: () => Navigator.pop(ctx, b),
          ),
      ]),
    );
    if (b == null) return;
    final item = b.obj('item')!;
    final min = item.numOf('price').toDouble();
    var price = min;
    // صنف ملوش سعر بيع متسجل: الفني يكتب السعر
    if (min <= 0) {
      final p = await _askPrice(item.str('name'), 0);
      if (p == null) return;
      price = p;
    }
    setState(() => _lines.add(_Line(
          itemId: item.intOf('id'), description: item.str('name'), price: price, minPrice: min, covered: _covered, available: b.intOf('qty'))));
  }

  /// سعر البند. مينفعش يقل عن سعر البيع المتسجل للصنف
  Future<double?> _askPrice(String name, double min, {double? current}) async {
    final c = TextEditingController(text: current == null || current == 0 ? '' : current.toStringAsFixed(current % 1 == 0 ? 0 : 2));
    final p = await showDialog<double>(
      context: context,
      builder: (ctx) {
        String? error;
        return StatefulBuilder(
          builder: (ctx, setD) => AlertDialog(
            title: Text('سعر $name'),
            content: TextField(
              controller: c,
              autofocus: true,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: InputDecoration(
                labelText: 'السعر للعميل',
                helperText: min > 0 ? 'أقل سعر ${money(min)}' : 'الصنف ده ملوش سعر بيع متسجل',
                errorText: error,
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('رجوع')),
              FilledButton(
                onPressed: () {
                  final v = double.tryParse(c.text.trim());
                  if (v == null || v < 0) return setD(() => error = 'اكتب السعر');
                  if (v < min) return setD(() => error = 'مينفعش أقل من ${money(min)}');
                  Navigator.pop(ctx, v);
                },
                child: const Text('تمام'),
              ),
            ],
          ),
        );
      },
    );
    return p;
  }

  Future<void> _editPrice(_Line l) async {
    final p = await _askPrice(l.description, l.itemId == null ? 0 : l.minPrice, current: l.price);
    if (p != null) setState(() => l.price = p);
  }

  Future<void> _addService() async {
    final desc = TextEditingController();
    final price = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('بند مش في العهدة'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          const Text('مصنعية أو زيارة، أو قطعة جبتها من برة ومش متسجلة في المخزن', style: TextStyle(color: Colors.grey, fontSize: 13)),
          const SizedBox(height: 8),
          TextField(controller: desc, autofocus: true, decoration: const InputDecoration(labelText: 'الوصف', hintText: 'مثلاً: مصنعية، أو رول سخان علوي')),
          const SizedBox(height: 10),
          TextField(controller: price, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'السعر')),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('رجوع')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('إضافة')),
        ],
      ),
    );
    final p = double.tryParse(price.text);
    if (ok != true || desc.text.trim().isEmpty || p == null) return;
    setState(() => _lines.add(_Line(description: desc.text.trim(), price: p, covered: _covered)));
  }

  Future<void> _save() async {
    if (_lines.isEmpty) return showMsg(context, 'ضيف بند واحد على الأقل', error: true);
    if (!_hasMeter && _counter.text.trim().isEmpty) return showMsg(context, 'اكتب رقم العداد عشان تعمل الفاتورة', error: true);
    if (!_hasTest && _testSheet == null) return showMsg(context, 'صوّر ورقة التست عشان تعمل الفاتورة', error: true);
    final send = widget.completeAfter;
    if (!await confirmDialog(
      context,
      send ? 'إنهاء العمل وإرسال الفاتورة' : 'حفظ الفاتورة',
      'الإجمالي ${money(_total)}.\nالأصناف هتتخصم من عهدتك.${send ? '\nالفاتورة هتتبعت للعميل عشان يوافق عليها.' : ''}',
    )) {
      return;
    }
    if (!mounted) return;
    setState(() => _busy = true);
    final ref = Outbox.newRef();
    final at = DateTime.now();
    final body = <String, dynamic>{
      'ticketId': widget.ticket['id'],
      'clientRef': ref,
      'lines': [
        for (final l in _lines)
          {
            if (l.itemId != null) 'itemId': l.itemId,
            'description': l.description,
            'qty': l.qty,
            'unitPrice': l.price,
            'covered': l.covered,
          },
      ],
      'discount': double.tryParse(_discount.text) ?? 0,
      if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
      if (_counter.text.trim().isNotEmpty) 'counter': int.tryParse(_counter.text.trim()),
      if (_testSheet != null) 'testSheetUrl': _testSheet,
    };
    var invoiceSent = false;
    try {
      await Api.instance.post('/invoices/service', body);
      invoiceSent = true;
      if (send) await Api.instance.post('/tickets/${widget.ticket['id']}/complete', {});
      if (!mounted) return;
      showMsg(context, send ? 'تم إرسال الفاتورة للعميل' : 'تم حفظ الفاتورة');
      Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (!mounted) return;
      final offline = e.status == 0 || e.status >= 500;
      if (!offline) {
        setState(() => _busy = false);
        return showMsg(context, invoiceSent ? 'الفاتورة اتحفظت، بس إنهاء العمل اترفض: ${e.message}' : e.message, error: true);
      }
      // مفيش نت: الفاتورة تتحفظ على الموبايل وتتبعت لوحدها أول ما النت يرجع
      final customer = customerDisplayName(widget.ticket.obj('customer'));
      if (invoiceSent) {
        await Outbox.instance.addComplete(widget.ticket.intOf('id'), customer);
      } else {
        final entry = OutboxEntry(
          ref: ref,
          kind: 'invoice',
          ticketId: widget.ticket.intOf('id'),
          createdAt: at,
          body: {...body, 'offlineCreatedAt': at.toUtc().toIso8601String()},
          customer: customer,
          lines: [for (final l in _lines) {'description': l.description, 'qty': l.qty, 'price': l.price, 'covered': l.covered}],
          discount: double.tryParse(_discount.text) ?? 0,
          total: _total,
          complete: send,
        );
        await Outbox.instance.add(entry);
        if (!mounted) return;
        await showOfflineInvoice(context, entry);
      }
      if (!mounted) return;
      showMsg(context, 'مفيش نت: اتحفظت على الموبايل وهتتبعت لوحدها أول ما النت يرجع');
      Navigator.pop(context, true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('فاتورة على بلاغ #${widget.ticket['id']}')),
      body: FutureBuilder<List<Json>>(
        future: _custody,
        builder: (context, snap) {
          if (!snap.hasData) {
            return snap.hasError ? Center(child: Text(snap.error.toString())) : const Center(child: CircularProgressIndicator());
          }
          return ListView(padding: const EdgeInsets.all(12), children: [
            if (_covered)
              Card(
                color: Colors.blue.shade50,
                child: const ListTile(leading: Icon(Icons.verified, color: Colors.blue), title: Text('الماكينة مشمولة: البنود بدون مقابل افتراضياً')),
              ),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: OutlinedButton.icon(onPressed: () => _addItem(snap.data!), icon: const Icon(Icons.inventory_2), label: const Text('صنف من العهدة'))),
              const SizedBox(width: 8),
              Expanded(child: OutlinedButton.icon(onPressed: _addService, icon: const Icon(Icons.handyman), label: const Text('بند مش في العهدة'))),
            ]),
            const SizedBox(height: 12),
            for (final (i, l) in _lines.indexed) ...[
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(10),
                  child: Column(children: [
                    Row(children: [
                      Icon(l.itemId != null ? Icons.inventory_2 : Icons.handyman, size: 18, color: Colors.grey),
                      const SizedBox(width: 6),
                      Expanded(child: Text(l.description, style: const TextStyle(fontWeight: FontWeight.w600))),
                      IconButton(icon: const Icon(Icons.delete_outline, color: Colors.red), onPressed: () => setState(() => _lines.removeAt(i))),
                    ]),
                    Row(children: [
                      IconButton.outlined(icon: const Icon(Icons.remove), onPressed: l.qty > 1 ? () => setState(() => l.qty--) : null),
                      Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Text('${l.qty}', style: const TextStyle(fontSize: 18))),
                      IconButton.outlined(icon: const Icon(Icons.add), onPressed: l.available == null || l.qty < l.available! ? () => setState(() => l.qty++) : null),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Align(
                          alignment: AlignmentDirectional.centerStart,
                          child: TextButton.icon(
                            onPressed: () => _editPrice(l),
                            icon: const Icon(Icons.edit, size: 14),
                            label: Text('× ${money(l.price)}'),
                          ),
                        ),
                      ),
                      Text(money(l.total), style: const TextStyle(fontWeight: FontWeight.bold)),
                    ]),
                    if (_covered)
                      CheckboxListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        value: l.covered,
                        onChanged: (v) => setState(() => l.covered = v ?? false),
                        title: const Text('مشمول (بدون مقابل)'),
                      ),
                  ]),
                ),
              ),
              const SizedBox(height: 8),
            ],
            const SizedBox(height: 8),
            TextField(
              controller: _counter,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(
                labelText: _hasMeter ? 'رقم العداد (قراءة جديدة - اختياري)' : 'رقم العداد *',
                helperText: _hasMeter ? 'متسجّل قبل كده على البلاغ' : 'إجباري لعمل الفاتورة',
              ),
            ),
            const SizedBox(height: 10),
            ImagePickField(
              label: _hasTest ? 'صورة التست (موجودة على البلاغ)' : 'صورة التست *',
              value: _testSheet,
              onChanged: (v) => setState(() => _testSheet = v),
            ),
            const SizedBox(height: 10),
            TextField(controller: _discount, keyboardType: TextInputType.number, onChanged: (_) => setState(() {}), decoration: const InputDecoration(labelText: 'خصم')),
            const SizedBox(height: 10),
            TextField(controller: _notes, decoration: const InputDecoration(labelText: 'ملاحظات')),
            const SizedBox(height: 10),
            Text('التحصيل الكاش بيتسجل بعد ما العميل يوافق على الفاتورة من تطبيقه.', style: TextStyle(color: Colors.grey.shade600, fontSize: 12)),
            const SizedBox(height: 8),
            Card(
              color: Theme.of(context).colorScheme.primaryContainer,
              child: ListTile(title: const Text('الإجمالي'), trailing: Text(money(_total), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold))),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: _busy || _lines.isEmpty ? null : _save,
              child: Text(widget.completeAfter ? 'حفظ وإرسال للعميل' : 'حفظ الفاتورة'),
            ),
            const SizedBox(height: 24),
          ]);
        },
      ),
    );
  }
}
