import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'common.dart';

/// المخزن الرئيسي لمدير الفنيين: يشوف الأرصدة، ويضيف كميات أو أصناف جديدة.
/// الخصم والتعديل للإدارة بس.
class WarehouseScreen extends StatefulWidget {
  const WarehouseScreen({super.key});
  @override
  State<WarehouseScreen> createState() => _WarehouseScreenState();
}

class _WarehouseScreenState extends State<WarehouseScreen> {
  final _key = GlobalKey<AsyncViewState<List<Json>>>();
  String _search = '';

  Future<void> _add(Json item) async {
    final r = await showDialog<({int qty, String note})>(context: context, builder: (_) => _AddQtyDialog(item: item));
    if (r == null || !mounted) return;
    if (await runAction(context, () => Api.instance.post('/items/${item['id']}/stock', {'delta': r.qty, if (r.note.isNotEmpty) 'note': r.note}),
        success: 'اتضاف ${r.qty} ${item.str('unit')} للمخزن')) {
      _key.currentState?.reload();
    }
  }

  Future<void> _newItem() async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => const NewWarehouseItemScreen()));
    if (ok == true) _key.currentState?.reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('المخزن')),
        floatingActionButton: FloatingActionButton.extended(onPressed: _newItem, icon: const Icon(Icons.add), label: const Text('صنف جديد')),
        body: AsyncView<List<Json>>(
          key: _key,
          load: () async => asList(await Api.instance.get('/items')),
          builder: (context, all, reload) {
            final q = _search.trim().toLowerCase();
            final items = q.isEmpty ? all : all.where((i) => i.str('name').toLowerCase().contains(q) || i.str('sku').toLowerCase().contains(q)).toList();
            return RefreshIndicator(
              onRefresh: () async => reload(),
              child: ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 90), children: [
                TextField(
                  decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'دوّر على صنف'),
                  onChanged: (v) => setState(() => _search = v),
                ),
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 8),
                  child: Text('دوس على الصنف عشان تزوّد الكمية. الخصم من الإدارة بس.', style: TextStyle(fontSize: 12, color: Brand.inkMute)),
                ),
                if (items.isEmpty) const Padding(padding: EdgeInsets.all(32), child: Text('مفيش أصناف', textAlign: TextAlign.center)),
                for (final i in items)
                  Card(
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      onTap: () => _add(i),
                      leading: Icon(Icons.inventory_2_outlined, color: Theme.of(context).colorScheme.primary),
                      title: Text(i.str('name')),
                      subtitle: Text([
                        num.tryParse('${i['price']}') == 0 ? 'سعر البيع حر' : 'سعر البيع ${money(i['price'])}',
                        if (i.intOf('inCustodyQty') > 0) 'مع الفنيين ${i['inCustodyQty']}',
                      ].join(' · ')),
                      trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                        Text('${i['warehouseQty']} ${i.str('unit')}',
                            style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: i.intOf('warehouseQty') > 0 ? null : Colors.red)),
                        const Text('في المخزن', style: TextStyle(fontSize: 11, color: Brand.inkMute)),
                      ]),
                    ),
                  ),
              ]),
            );
          },
        ),
      );
}

class _AddQtyDialog extends StatefulWidget {
  const _AddQtyDialog({required this.item});
  final Json item;
  @override
  State<_AddQtyDialog> createState() => _AddQtyDialogState();
}

class _AddQtyDialogState extends State<_AddQtyDialog> {
  final _qty = TextEditingController(text: '1');
  final _note = TextEditingController();

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: Text('إضافة للمخزن: ${widget.item.str('name')}'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('الرصيد دلوقتي: ${widget.item['warehouseQty']} ${widget.item.str('unit')}', style: const TextStyle(color: Brand.inkMute)),
          const SizedBox(height: 12),
          TextField(controller: _qty, autofocus: true, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: 'الكمية المضافة', suffixText: widget.item.str('unit'))),
          const SizedBox(height: 10),
          TextField(controller: _note, decoration: const InputDecoration(labelText: 'ملاحظة (اختياري)', hintText: 'مثلاً: توريد من المورد')),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('إلغاء')),
          FilledButton(
            onPressed: () {
              final q = int.tryParse(_qty.text.trim()) ?? 0;
              if (q < 1) return showMsg(context, 'اكتب كمية 1 أو أكتر', error: true);
              Navigator.pop(context, (qty: q, note: _note.text.trim()));
            },
            child: const Text('إضافة'),
          ),
        ],
      );
}

/// صنف جديد في المخزن من مدير الفنيين (الإدارة بيوصلها إشعار)
class NewWarehouseItemScreen extends StatefulWidget {
  const NewWarehouseItemScreen({super.key});
  @override
  State<NewWarehouseItemScreen> createState() => _NewWarehouseItemScreenState();
}

class _NewWarehouseItemScreenState extends State<NewWarehouseItemScreen> {
  final _name = TextEditingController();
  final _unit = TextEditingController(text: 'قطعة');
  final _price = TextEditingController();
  final _qty = TextEditingController(text: '1');
  bool _busy = false;

  Future<void> _save() async {
    if (_name.text.trim().length < 2) return showMsg(context, 'اكتب اسم الصنف', error: true);
    final qty = int.tryParse(_qty.text.trim()) ?? -1;
    if (qty < 0) return showMsg(context, 'الكمية لازم تكون صفر أو أكتر', error: true);
    final price = parseAmount(_price.text);
    setState(() => _busy = true);
    final ok = await runAction(
      context,
      () => Api.instance.post('/items', {
        'name': _name.text.trim(),
        'unit': _unit.text.trim().isEmpty ? 'قطعة' : _unit.text.trim(),
        'kind': 'PART',
        'price': ?price,
        'warehouseQty': qty,
      }),
      success: 'الصنف اتضاف للمخزن',
    );
    if (mounted) setState(() => _busy = false);
    if (ok && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('صنف جديد في المخزن')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          TextField(controller: _name, decoration: const InputDecoration(labelText: 'اسم الصنف *', hintText: 'مثلاً: درام ريكو 2014')),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(
              child: TextField(
                controller: _price,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(labelText: 'سعر البيع (اختياري)', suffixText: 'ج.م', helperText: 'لو اتحدد الفني ميبيعش بأقل منه', helperMaxLines: 2),
              ),
            ),
            const SizedBox(width: 10),
            SizedBox(width: 100, child: TextField(controller: _unit, decoration: const InputDecoration(labelText: 'الوحدة'))),
          ]),
          const SizedBox(height: 10),
          TextField(controller: _qty, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'الكمية في المخزن')),
          const Padding(
            padding: EdgeInsets.only(top: 6),
            child: Text('الإدارة هيوصلها إشعار بالصنف الجديد', style: TextStyle(fontSize: 12, color: Brand.inkMute)),
          ),
          const SizedBox(height: 20),
          FilledButton(onPressed: _busy ? null : _save, child: const Text('إضافة')),
        ]),
      );
}
