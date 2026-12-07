import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

/// عملية اتعملت والفني من غير نت، ومستنية تتبعت للسيرفر
class OutboxEntry {
  OutboxEntry({
    required this.ref,
    required this.kind,
    required this.ticketId,
    required this.createdAt,
    this.body = const {},
    this.customer = '',
    this.lines = const [],
    this.discount = 0,
    this.total = 0,
    this.complete = false,
    this.invoiceSent = false,
    this.error,
  });

  /// كود فريد بيتبعت مع الفاتورة عشان لو اتبعتت مرتين متتكررش
  final String ref;

  /// invoice: فاتورة جديدة، complete: إنهاء العمل بس
  final String kind;
  final int ticketId;
  final DateTime createdAt;
  final Json body;
  final String customer;

  /// للعرض على الموبايل: [{description, qty, price, covered}]
  final List<Json> lines;
  final double discount;
  final double total;

  /// إنهاء العمل وإرسال الفاتورة للعميل بعد ما تتبعت
  bool complete;
  bool invoiceSent;

  /// سبب رفض السيرفر (لو اترفضت)
  String? error;

  bool get isInvoice => kind == 'invoice';

  Json toJson() => {
        'ref': ref, 'kind': kind, 'ticketId': ticketId, 'createdAt': createdAt.toIso8601String(), 'body': body,
        'customer': customer, 'lines': lines, 'discount': discount, 'total': total, 'complete': complete,
        'invoiceSent': invoiceSent, 'error': error,
      };

  factory OutboxEntry.fromJson(Json j) => OutboxEntry(
        ref: j.str('ref'),
        kind: j.str('kind'),
        ticketId: j.intOf('ticketId'),
        createdAt: DateTime.tryParse(j.str('createdAt')) ?? DateTime.now(),
        body: j.obj('body') ?? {},
        customer: j.str('customer'),
        lines: j.list('lines'),
        discount: j.numOf('discount'),
        total: j.numOf('total'),
        complete: j['complete'] == true,
        invoiceSent: j['invoiceSent'] == true,
        error: j['error'] as String?,
      );
}

/// طابور العمليات اللي اتعملت من غير نت. بيتحفظ على الموبايل وبيتبعت لوحده أول ما النت يرجع.
class Outbox extends ChangeNotifier {
  Outbox._();
  static final Outbox instance = Outbox._();

  List<OutboxEntry> entries = [];
  bool syncing = false;
  Timer? _timer;
  int? _userId;

  String get _key => 'outbox:$_userId';

  /// بيتنادى بعد الدخول. الطابور مربوط بحساب الفني، فلو خرج ودخل تاني الفواتير بتفضل موجودة.
  void start() {
    final id = (Session.instance.user?['id'] as num?)?.toInt();
    if (id != _userId) {
      _userId = id;
      _load();
    }
    _timer?.cancel();
    var tick = 0;
    _timer = Timer.periodic(const Duration(seconds: 45), (_) {
      sync();
      if (++tick % 10 == 0) prefetch();
    });
    sync().then((_) => prefetch());
  }

  /// بيحفظ البلاغات المفتوحة وتفاصيلها والعهدة على الموبايل وقت ما النت موجود،
  /// عشان الفني يقدر يفتحها ويعمل فاتورة لو النت قطع عند العميل
  Future<void> prefetch() async {
    try {
      final res = await Api.instance.getCached('/tickets', {'scope': 'open', 'pageSize': 100}) as Json;
      await Api.instance.getCached('/custody/me');
      for (final t in res.list('items')) {
        await Api.instance.getCached('/tickets/${t['id']}');
      }
    } catch (_) {}
  }

  void stop() {
    _timer?.cancel();
    _timer = null;
  }

  void _load() {
    final raw = Api.instance.readLocal(_key);
    try {
      entries = raw == null ? [] : asList(jsonDecode(raw)).map(OutboxEntry.fromJson).toList();
    } catch (_) {
      entries = [];
    }
    notifyListeners();
  }

  Future<void> _save() async {
    await Api.instance.writeLocal(_key, entries.isEmpty ? null : jsonEncode([for (final e in entries) e.toJson()]));
    notifyListeners();
  }

  static String newRef() {
    final r = Random.secure();
    return 'off_${List.generate(12, (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0')).join()}';
  }

  int get pendingCount => entries.where((e) => e.error == null).length;
  int get failedCount => entries.where((e) => e.error != null).length;
  List<OutboxEntry> forTicket(int ticketId) => entries.where((e) => e.ticketId == ticketId).toList();
  bool hasInvoiceFor(int ticketId) => entries.any((e) => e.ticketId == ticketId && e.isInvoice);

  /// الكميات المحجوزة من العهدة في فواتير لسه متبعتتش (عشان الفني ميبعش نفس الصنف مرتين وهو أوفلاين)
  Map<int, int> reservedQty() {
    final m = <int, int>{};
    for (final e in entries.where((e) => e.isInvoice && !e.invoiceSent)) {
      for (final l in ((e.body['lines'] as List?) ?? const [])) {
        final id = (l['itemId'] as num?)?.toInt();
        if (id != null) m[id] = (m[id] ?? 0) + ((l['qty'] as num?)?.toInt() ?? 0);
      }
    }
    return m;
  }

  Future<void> add(OutboxEntry e) async {
    entries.add(e);
    await _save();
  }

  /// إنهاء العمل من غير نت: لو في فاتورة مستنية على نفس البلاغ بيتبعت بعدها
  Future<void> addComplete(int ticketId, String customer) async {
    final inv = entries.where((e) => e.ticketId == ticketId && e.isInvoice).firstOrNull;
    if (inv != null) {
      inv.complete = true;
      await _save();
    } else {
      await add(OutboxEntry(ref: newRef(), kind: 'complete', ticketId: ticketId, createdAt: DateTime.now(), customer: customer));
    }
  }

  Future<void> discard(OutboxEntry e) async {
    entries.remove(e);
    await _save();
  }

  /// بيبعت اللي في الطابور بالترتيب. لو النت لسه مقطوع بيقف ويحاول تاني بعدين.
  /// بيرجع عدد العمليات اللي اتبعتت.
  Future<int> sync({bool retryFailed = false}) async {
    if (syncing || entries.isEmpty || Api.instance.token == null) return 0;
    syncing = true;
    notifyListeners();
    var sent = 0;
    try {
      for (final e in entries.toList()) {
        if (e.error != null && !retryFailed) continue;
        try {
          if (e.isInvoice && !e.invoiceSent) {
            await Api.instance.post('/invoices/service', e.body);
            e.invoiceSent = true;
            await _save();
          }
          if (!e.isInvoice || e.complete) {
            await Api.instance.post('/tickets/${e.ticketId}/complete', {});
          }
          entries.remove(e);
          sent++;
          await _save();
        } on ApiException catch (x) {
          // مفيش نت أو السيرفر واقع: نحاول تاني بعدين
          if (x.status == 0 || x.status == 401 || x.status >= 500) break;
          e.error = e.invoiceSent ? 'الفاتورة اتبعتت، بس إنهاء العمل اترفض: ${x.message}' : x.message;
          await _save();
        }
      }
      // تحديث العهدة المحفوظة بعد ما الأصناف اتخصمت على السيرفر
      if (sent > 0) await Api.instance.getCached('/custody/me').catchError((_) => null);
    } finally {
      syncing = false;
      notifyListeners();
    }
    return sent;
  }
}

/// شريط تحت الشاشة بيظهر طول ما في فواتير على الموبايل مستنية النت
class OutboxBanner extends StatelessWidget {
  const OutboxBanner({super.key});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: Outbox.instance,
      builder: (context, _) {
        final o = Outbox.instance;
        if (o.entries.isEmpty) return const SizedBox.shrink();
        final failed = o.failedCount;
        final color = failed > 0 ? Colors.red.shade700 : Colors.orange.shade800;
        return Material(
          color: (failed > 0 ? Colors.red : Colors.orange).shade50,
          child: InkWell(
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const OutboxScreen())),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
              child: Row(children: [
                Icon(failed > 0 ? Icons.error_outline : Icons.cloud_off, color: color, size: 20),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    [
                      if (o.pendingCount > 0) '${o.pendingCount} عملية على الموبايل مستنية النت',
                      if (failed > 0) '$failed اترفضت، اضغط للتفاصيل',
                    ].join(' · '),
                    style: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: 13),
                  ),
                ),
                if (o.syncing)
                  const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                else
                  TextButton(onPressed: () => _syncNow(context), child: const Text('إرسال الآن')),
              ]),
            ),
          ),
        );
      },
    );
  }
}

Future<void> _syncNow(BuildContext context, {bool retryFailed = false}) async {
  final o = Outbox.instance;
  final before = o.entries.length;
  final sent = await o.sync(retryFailed: retryFailed);
  if (!context.mounted) return;
  if (sent > 0) {
    showMsg(context, 'تم إرسال $sent عملية للسيرفر');
  } else if (o.entries.length == before) {
    showMsg(context, o.failedCount > 0 && o.pendingCount == 0 ? 'لسه مرفوضة، شوف السبب' : 'لسه مفيش اتصال بالسيرفر', error: true);
  }
}

/// قايمة العمليات اللي على الموبايل
class OutboxScreen extends StatelessWidget {
  const OutboxScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('مستني النت')),
      body: ListenableBuilder(
        listenable: Outbox.instance,
        builder: (context, _) {
          final o = Outbox.instance;
          if (o.entries.isEmpty) return const EmptyView('كل حاجة اتبعتت للسيرفر', icon: Icons.cloud_done);
          return ListView(padding: const EdgeInsets.all(12), children: [
            const Text(
              'دي فواتير وعمليات اتعملت والموبايل من غير نت. بتتبعت لوحدها أول ما النت يرجع، والعميل بيستلم الفاتورة على تطبيقه ساعتها.',
              style: TextStyle(color: Colors.grey, height: 1.5),
            ),
            const SizedBox(height: 12),
            for (final e in o.entries)
              Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Icon(e.isInvoice ? Icons.receipt_long : Icons.task_alt, size: 20, color: Theme.of(context).colorScheme.primary),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          e.isInvoice ? 'فاتورة بلاغ #${e.ticketId}${e.complete ? ' + إنهاء العمل' : ''}' : 'إنهاء العمل في بلاغ #${e.ticketId}',
                          style: const TextStyle(fontWeight: FontWeight.bold),
                        ),
                      ),
                      if (e.isInvoice) Text(money(e.total), style: const TextStyle(fontWeight: FontWeight.bold)),
                    ]),
                    const SizedBox(height: 4),
                    Text([if (e.customer.isNotEmpty) e.customer, dateTimeFmt(e.createdAt.toIso8601String())].join(' · '), style: TextStyle(color: Colors.grey.shade700, fontSize: 13)),
                    const SizedBox(height: 6),
                    if (e.error != null)
                      Text('اترفضت: ${e.error}', style: TextStyle(color: Colors.red.shade700, fontWeight: FontWeight.w600))
                    else
                      Text('مستنية النت', style: TextStyle(color: Colors.orange.shade800)),
                    const SizedBox(height: 4),
                    Wrap(spacing: 4, children: [
                      if (e.isInvoice) TextButton.icon(onPressed: () => showOfflineInvoice(context, e), icon: const Icon(Icons.visibility, size: 18), label: const Text('عرض')),
                      if (e.error != null) TextButton.icon(onPressed: () => _syncNow(context, retryFailed: true), icon: const Icon(Icons.refresh, size: 18), label: const Text('حاول تاني')),
                      TextButton.icon(
                        style: TextButton.styleFrom(foregroundColor: Colors.red.shade700),
                        onPressed: () async {
                          if (!await confirmDialog(context, 'حذف من الموبايل',
                              e.isInvoice ? 'الفاتورة دي مش هتتبعت خالص، والأصناف هترجع متاحة في عهدتك على الموبايل.' : 'إنهاء العمل مش هيتبعت.',
                              confirm: 'حذف')) {
                            return;
                          }
                          await o.discard(e);
                        },
                        icon: const Icon(Icons.delete_outline, size: 18),
                        label: const Text('حذف'),
                      ),
                    ]),
                  ]),
                ),
              ),
          ]);
        },
      ),
      bottomNavigationBar: ListenableBuilder(
        listenable: Outbox.instance,
        builder: (context, _) => Outbox.instance.pendingCount == 0
            ? const SizedBox.shrink()
            : SafeArea(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: FilledButton.icon(
                    onPressed: Outbox.instance.syncing ? null : () => _syncNow(context),
                    icon: const Icon(Icons.cloud_upload),
                    label: Text(Outbox.instance.syncing ? 'جاري الإرسال...' : 'إرسال الآن'),
                  ),
                ),
              ),
      ),
    );
  }
}

/// فاتورة مبدئية بتتعرض للعميل على موبايل الفني لحد ما النت يرجع
Future<void> showOfflineInvoice(BuildContext context, OutboxEntry e) {
  return showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('فاتورة مبدئية · بلاغ #${e.ticketId}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(height: 4),
          Text([if (e.customer.isNotEmpty) e.customer, dateTimeFmt(e.createdAt.toIso8601String())].join(' · '), style: TextStyle(color: Colors.grey.shade700)),
          const Divider(height: 24),
          for (final l in e.lines)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(children: [
                Expanded(child: Text('${l.str('description')} × ${l['qty']}')),
                Text(l['covered'] == true ? 'مشمول' : money(l.numOf('price') * l.numOf('qty'))),
              ]),
            ),
          if (e.discount > 0)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(children: [const Expanded(child: Text('خصم')), Text('− ${money(e.discount)}')]),
            ),
          const Divider(height: 20),
          Row(children: [
            const Expanded(child: Text('الإجمالي', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold))),
            Text(money(e.total), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
          ]),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: Colors.orange.shade50, borderRadius: BorderRadius.circular(8)),
            child: Text(
              'الفاتورة محفوظة على موبايل الفني وهتوصل للعميل على تطبيق wecan أول ما النت يرجع، ورقمها الرسمي بيطلع ساعتها.',
              style: TextStyle(color: Colors.orange.shade900, height: 1.5),
            ),
          ),
        ]),
      ),
    ),
  );
}
