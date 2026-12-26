import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

/// النقدية اللي مع الفني: اللي حصّله من العملاء + العهدة النقدية − اللي سلّمه − مصروفاته
class CashScreen extends StatefulWidget {
  const CashScreen({super.key});
  @override
  State<CashScreen> createState() => _CashScreenState();
}

class _CashScreenState extends State<CashScreen> {
  final _view = GlobalKey<AsyncViewState<Json>>();
  num _balance = 0;

  Future<void> _addExpense() async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => ExpenseScreen(balance: _balance)));
    if (ok == true) _view.currentState?.reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('النقدية معي')),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: _addExpense,
          icon: const Icon(Icons.receipt_long),
          label: const Text('تسجيل مصروف'),
        ),
        body: AsyncView<Json>(
          key: _view,
          load: () async => await Api.instance.getCached('/cash/me', {'pageSize': 100}) as Json,
          builder: (context, data, reload) {
            final items = data.list('items');
            _balance = num.tryParse('${data['balance']}') ?? 0;
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 90), children: [
                Card(
                  color: Theme.of(context).colorScheme.primary,
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(children: [
                      const Text('المبلغ اللي معاك', style: TextStyle(color: Colors.white70)),
                      const SizedBox(height: 6),
                      Text(money(data['balance']), style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold)),
                      const SizedBox(height: 4),
                      const Text('سجّل أي مصروف من الفلوس دي بوصفه، والباقي سلّمه للإدارة أو لمدير الفنيين', textAlign: TextAlign.center, style: TextStyle(color: Colors.white70, fontSize: 12)),
                    ]),
                  ),
                ),
                const SizedBox(height: 12),
                if (items.isEmpty) const Padding(padding: EdgeInsets.all(32), child: Text('لا توجد حركات', textAlign: TextAlign.center)),
                for (final c in items) CashMovementTile(c),
              ]),
            );
          },
        ),
      );
}

class CashMovementTile extends StatelessWidget {
  const CashMovementTile(this.c, {super.key});
  final Json c;

  @override
  Widget build(BuildContext context) {
    final plus = cashIn(c['type']);
    final color = plus ? Colors.green : Colors.red;
    final inv = c.obj('invoice');
    final ticket = c.obj('ticket');
    final icon = switch (c['type']) {
      'EXPENSE' => Icons.receipt_long,
      'ADVANCE' => Icons.account_balance_wallet_outlined,
      'HANDOVER' => Icons.arrow_upward,
      _ => plus ? Icons.arrow_downward : Icons.undo,
    };
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        leading: Icon(icon, color: color),
        title: Text(cashMoveLabel(c)),
        subtitle: Text([
          if (c.str('note').isNotEmpty && inv == null) c.str('note'),
          if (inv != null) 'فاتورة #${inv['number'] ?? inv['id']} - ${customerDisplayName(inv.obj('customer'))}',
          if (ticket != null) 'بلاغ #${ticket['id']}${ticket.obj('customer') != null ? ' - ${customerDisplayName(ticket.obj('customer'))}' : ''}',
          dateTimeFmt(c['createdAt']),
        ].join('\n')),
        isThreeLine: true,
        trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text('${plus ? '+' : '−'}${money(c['amount'])}', style: TextStyle(fontWeight: FontWeight.bold, color: color)),
          if (c.str('receiptUrl').isNotEmpty) const Icon(Icons.image_outlined, size: 16, color: Brand.inkMute),
        ]),
        onTap: c.str('receiptUrl').isEmpty
            ? null
            : () => showDialog<void>(
                  context: context,
                  builder: (_) => Dialog(child: InteractiveViewer(child: Image.network(Api.instance.fileUrl(c.str('receiptUrl'))))),
                ),
      ),
    );
  }
}

/// تسجيل مصروف من النقدية اللي مع الفني (الوصف إجباري، والبلاغ والإيصال اختياريين)
class ExpenseScreen extends StatefulWidget {
  const ExpenseScreen({super.key, required this.balance});
  final num balance;
  @override
  State<ExpenseScreen> createState() => _ExpenseScreenState();
}

class _ExpenseScreenState extends State<ExpenseScreen> {
  final _amount = TextEditingController();
  final _note = TextEditingController();
  int? _ticketId;
  String? _receipt;
  bool _busy = false;
  List<Json> _tickets = [];

  @override
  void initState() {
    super.initState();
    Api.instance.getCached('/tickets', {'scope': 'open', 'pageSize': 100}).then((r) {
      if (mounted) setState(() => _tickets = (r as Json).list('items'));
    }).catchError((_) {});
  }

  Future<void> _save() async {
    const ar = '٠١٢٣٤٥٦٧٨٩';
    final raw = _amount.text.trim().split('').map((ch) => ar.contains(ch) ? '${ar.indexOf(ch)}' : ch).join().replaceAll('٫', '.');
    final amount = double.tryParse(raw);
    if (amount == null || amount <= 0) return showMsg(context, 'اكتب المبلغ', error: true);
    if (amount > widget.balance) return showMsg(context, 'المصروف أكبر من النقدية اللي معاك (${money(widget.balance)})', error: true);
    if (_note.text.trim().length < 3) return showMsg(context, 'اكتب وصف المصروف (مثلاً: مواصلات رايح جاي)', error: true);
    setState(() => _busy = true);
    final ok = await runAction(context, () => Api.instance.post('/cash/expense', {
          'amount': amount,
          'note': _note.text.trim(),
          if (_ticketId != null) 'ticketId': _ticketId,
          if (_receipt != null) 'receiptUrl': _receipt,
        }), success: 'تم تسجيل المصروف');
    if (mounted) setState(() => _busy = false);
    if (ok && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('تسجيل مصروف')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          Text('النقدية اللي معاك: ${money(widget.balance)}', style: const TextStyle(color: Brand.inkMute)),
          const SizedBox(height: 14),
          TextField(
            controller: _amount,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(labelText: 'المبلغ *', suffixText: 'ج.م'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _note,
            maxLines: 2,
            maxLength: 500,
            decoration: const InputDecoration(labelText: 'الوصف *', hintText: 'مثلاً: مواصلات رايح جاي للعميل، أكل، ركنة'),
          ),
          const SizedBox(height: 4),
          DropdownButtonFormField<int?>(
            initialValue: _ticketId,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'البلاغ (اختياري)'),
            items: [
              const DropdownMenuItem<int?>(value: null, child: Text('من غير بلاغ')),
              for (final t in _tickets)
                DropdownMenuItem<int?>(value: t.intOf('id'), child: Text('#${t['id']} · ${customerDisplayName(t.obj('customer'))}', overflow: TextOverflow.ellipsis)),
            ],
            onChanged: (v) => setState(() => _ticketId = v),
          ),
          const SizedBox(height: 16),
          const Text('صورة الإيصال (اختياري)', style: TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          ImagePickField(label: 'صوّر الإيصال', value: _receipt, onChanged: (v) => setState(() => _receipt = v)),
          const SizedBox(height: 24),
          FilledButton(onPressed: _busy ? null : _save, child: const Text('تسجيل المصروف')),
        ]),
      );
}
