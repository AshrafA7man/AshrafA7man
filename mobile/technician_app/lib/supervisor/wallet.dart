import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import '../cash.dart';
import 'common.dart';
import 'warehouse.dart';

/// عهدة مدير الفنيين: النقدية اللي معاه وقطع الغيار
class SupWalletScreen extends StatefulWidget {
  const SupWalletScreen({super.key});
  @override
  State<SupWalletScreen> createState() => _SupWalletScreenState();
}

class _SupWalletScreenState extends State<SupWalletScreen> with SingleTickerProviderStateMixin {
  late final _tabs = TabController(length: 2, vsync: this)..addListener(() => setState(() {}));
  final _cash = GlobalKey<AsyncViewState<Json>>();
  final _parts = GlobalKey<AsyncViewState<List<Json>>>();
  num _balance = 0;

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _fab() async {
    if (_tabs.index == 0) {
      final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => ExpenseScreen(balance: _balance)));
      if (ok == true) _cash.currentState?.reload();
    } else {
      final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => PurchaseScreen(balance: _balance)));
      if (ok == true) {
        _parts.currentState?.reload();
        _cash.currentState?.reload();
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('عهدتي'),
          actions: [
            TextButton.icon(
              style: TextButton.styleFrom(foregroundColor: Colors.white),
              onPressed: () async {
                await Navigator.push(context, MaterialPageRoute(builder: (_) => const WarehouseScreen()));
                _parts.currentState?.reload();
              },
              icon: const Icon(Icons.warehouse_outlined),
              label: const Text('المخزن'),
            ),
          ],
          bottom: TabBar(
            controller: _tabs,
            labelColor: Colors.white,
            unselectedLabelColor: Colors.white70,
            indicatorColor: Colors.white,
            tabs: const [Tab(text: 'النقدية'), Tab(text: 'قطع الغيار')],
          ),
        ),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: _fab,
          icon: Icon(_tabs.index == 0 ? Icons.receipt_long : Icons.add_shopping_cart),
          label: Text(_tabs.index == 0 ? 'تسجيل مصروف' : 'إضافة قطعة'),
        ),
        body: TabBarView(controller: _tabs, children: [
          AsyncView<Json>(
            key: _cash,
            load: () async => await Api.instance.getCached('/cash/me', {'pageSize': 100}) as Json,
            builder: (context, data, reload) {
              _balance = num.tryParse('${data['balance']}') ?? 0;
              final items = data.list('items');
              return RefreshIndicator(
                onRefresh: () async => reload(),
                child: ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 90), children: [
                  Card(
                    color: Theme.of(context).colorScheme.primary,
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: Column(children: [
                        const Text('النقدية اللي معاك', style: TextStyle(color: Colors.white70)),
                        const SizedBox(height: 6),
                        Text(money(data['balance']), style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold)),
                        const SizedBox(height: 4),
                        const Text('اللي استلمته من الفنيين + عهدة الإدارة − العهد اللي صرفتها − المصروفات', textAlign: TextAlign.center, style: TextStyle(color: Colors.white70, fontSize: 12)),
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
          AsyncView<List<Json>>(
            key: _parts,
            load: () async => asList(await Api.instance.getCached('/custody/me')),
            builder: (context, items, reload) => RefreshIndicator(
              onRefresh: () async => reload(),
              child: items.isEmpty
                  ? ListView(children: const [SizedBox(height: 80), EmptyView('عهدتك فاضية.\nالإدارة بتصرف لك من المخزن، أو ضيف قطعة اشتريتها', icon: Icons.inventory_2_outlined)])
                  : ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 90), children: [
                      for (final b in items)
                        Card(
                          margin: const EdgeInsets.only(bottom: 8),
                          child: ListTile(
                            leading: Icon(Icons.settings, color: Theme.of(context).colorScheme.primary),
                            title: Text(b.obj('item')!.str('name')),
                            subtitle: Text('سعر البيع ${money(b.obj('item')!['price'])}'),
                            trailing: Text('${b['qty']} ${b.obj('item')!.str('unit')}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                          ),
                        ),
                    ]),
            ),
          ),
        ]),
      );
}

/// مدير الفنيين اشترى قطعة: من القايمة أو قطعة جديدة مش متسجلة
class PurchaseScreen extends StatefulWidget {
  const PurchaseScreen({super.key, required this.balance, this.technicianId, this.technicianName});
  final num balance;
  /// لو متحدد: القطعة بتتضاف لعهدة الفني ده على طول
  final int? technicianId;
  final String? technicianName;
  @override
  State<PurchaseScreen> createState() => _PurchaseScreenState();
}

class _PurchaseScreenState extends State<PurchaseScreen> {
  final _name = TextEditingController();
  final _unit = TextEditingController(text: 'قطعة');
  final _price = TextEditingController();
  final _cost = TextEditingController();
  final _note = TextEditingController();
  int _qty = 1;
  bool _isNew = false;
  Json? _item;
  bool _fromCash = false;
  bool _busy = false;
  List<Json> _catalog = [];

  @override
  void initState() {
    super.initState();
    Api.instance.get('/custody/catalog').then((r) {
      if (mounted) setState(() { _catalog = asList(r); _isNew = _catalog.isEmpty; });
    }).catchError((_) {});
  }

  Future<void> _save() async {
    final cost = parseAmount(_cost.text);
    if (!_isNew && _item == null) return showMsg(context, 'اختار القطعة', error: true);
    if (_isNew && _name.text.trim().length < 2) return showMsg(context, 'اكتب اسم القطعة', error: true);
    final price = parseAmount(_price.text);
    if (_fromCash && cost == null) return showMsg(context, 'اكتب سعر الشراء عشان يتخصم من النقدية', error: true);
    if (_fromCash && cost! * _qty > widget.balance) return showMsg(context, 'النقدية اللي معاك (${money(widget.balance)}) أقل من التمن', error: true);
    setState(() => _busy = true);
    final ok = await runAction(
      context,
      () => Api.instance.post('/custody/purchase', {
        if (_isNew) ...{'name': _name.text.trim(), 'unit': _unit.text.trim(), 'price': ?price} else 'itemId': _item!['id'],
        'cost': ?cost,
        'qty': _qty,
        'paidFromCash': _fromCash,
        if (_note.text.trim().isNotEmpty) 'note': _note.text.trim(),
        'technicianId': ?widget.technicianId,
      }),
      success: widget.technicianId == null ? 'القطعة اتضافت لعهدتك' : 'القطعة اتضافت لعهدة ${widget.technicianName} واتبعت له إشعار',
    );
    if (mounted) setState(() => _busy = false);
    if (ok && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.technicianId == null ? 'إضافة قطعة لعهدتي' : 'قطعة من برّه لـ ${widget.technicianName}')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          SegmentedButton<bool>(
            segments: const [
              ButtonSegment(value: false, label: Text('من القايمة'), icon: Icon(Icons.list)),
              ButtonSegment(value: true, label: Text('قطعة مش متسجلة'), icon: Icon(Icons.add_box_outlined)),
            ],
            selected: {_isNew},
            onSelectionChanged: (v) => setState(() => _isNew = v.first),
          ),
          if (widget.technicianId != null)
            const Padding(
              padding: EdgeInsets.only(top: 10),
              child: Text('القطعة هتتضاف لعهدة الفني على طول، من غير ما تتخصم من المخزن ولا من عهدتك', style: TextStyle(fontSize: 12, color: Brand.inkMute)),
            ),
          const SizedBox(height: 16),
          if (_isNew) ...[
            TextField(controller: _name, decoration: const InputDecoration(labelText: 'اسم القطعة *', hintText: 'مثلاً: سير درفيل ريكو 2014')),
            const SizedBox(height: 10),
            Row(children: [
              Expanded(child: TextField(controller: _price, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'سعر البيع (اختياري)', suffixText: 'ج.م', helperText: 'لو اتحدد الفني ميبيعش بأقل منه', helperMaxLines: 2))),
              const SizedBox(width: 10),
              SizedBox(width: 100, child: TextField(controller: _unit, decoration: const InputDecoration(labelText: 'الوحدة'))),
            ]),
            const Padding(
              padding: EdgeInsets.only(top: 6),
              child: Text('القطعة هتتسجل في قايمة الأصناف، والإدارة هيوصلها إشعار تراجعها', style: TextStyle(fontSize: 12, color: Brand.inkMute)),
            ),
          ] else
            DropdownButtonFormField<int>(
              initialValue: _item?.intOf('id'),
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'القطعة *'),
              items: [for (final i in _catalog) DropdownMenuItem(value: i.intOf('id'), child: Text(num.tryParse('${i['price']}') == 0 ? i.str('name') : '${i.str('name')} · ${money(i['price'])}', overflow: TextOverflow.ellipsis))],
              onChanged: (v) => setState(() => _item = _catalog.firstWhere((i) => i.intOf('id') == v)),
            ),
          const SizedBox(height: 14),
          Row(children: [
            Expanded(child: TextField(controller: _cost, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: _fromCash ? 'سعر الشراء للقطعة *' : 'سعر الشراء (اختياري)', suffixText: 'ج.م'))),
            const SizedBox(width: 10),
            IconButton(onPressed: _qty > 1 ? () => setState(() => _qty--) : null, icon: const Icon(Icons.remove_circle_outline)),
            Text('$_qty', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            IconButton(onPressed: () => setState(() => _qty++), icon: const Icon(Icons.add_circle_outline)),
          ]),
          const SizedBox(height: 6),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _fromCash,
            onChanged: (v) => setState(() => _fromCash = v),
            title: const Text('دفعت تمنها من النقدية اللي معايا'),
            subtitle: Text('هتتسجل مصروف · معاك ${money(widget.balance)}'),
          ),
          TextField(controller: _note, decoration: const InputDecoration(labelText: 'ملاحظة (اختياري)', hintText: 'اشتريتها منين / لبلاغ إيه')),
          const SizedBox(height: 20),
          FilledButton(onPressed: _busy ? null : _save, child: Text(widget.technicianId == null ? 'إضافة للعهدة' : 'إضافة لعهدة الفني')),
        ]),
      );
}
