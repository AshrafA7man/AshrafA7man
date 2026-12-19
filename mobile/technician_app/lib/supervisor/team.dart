import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import '../cash.dart';
import 'common.dart';
import 'wallet.dart';
import 'map.dart';
import 'notify.dart';

/// فريق مدير الفنيين: النقدية والقطع اللي مع كل فني
class TeamScreen extends StatelessWidget {
  const TeamScreen({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('فريقي'),
      actions: [
        IconButton(
          tooltip: 'إشعار للفريق',
          icon: const Icon(Icons.campaign_outlined),
          onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SendTeamNotificationScreen())),
        ),
        IconButton(
          tooltip: 'الخريطة',
          icon: const Icon(Icons.map_outlined),
          onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SupMapScreen())),
        ),
      ],
    ),
    body: AsyncView<List<Json>>(
      load: () async {
        final res = await Future.wait([Api.instance.get('/cash/team'), Api.instance.get('/custody/team')]);
        final parts = {for (final p in asList(res[1])) p.intOf('id'): p};
        return [
          for (final t in asList(res[0])) {...t, 'parts': parts[t.intOf('id')]},
        ];
      },
      builder: (context, team, reload) => RefreshIndicator(
        onRefresh: () async => reload(),
        child: team.isEmpty
            ? ListView(
                children: const [
                  SizedBox(height: 80),
                  EmptyView('مفيش فنيين في فريقك لسه.\nالإدارة هي اللي بتحددهم.', icon: Icons.groups_outlined),
                ],
              )
            : ListView.separated(
                padding: const EdgeInsets.all(12),
                itemCount: team.length,
                separatorBuilder: (_, _) => const SizedBox(height: 8),
                itemBuilder: (context, i) {
                  final t = team[i];
                  final parts = t.obj('parts');
                  return Card(
                    margin: EdgeInsets.zero,
                    child: ListTile(
                      contentPadding: const EdgeInsets.all(12),
                      leading: CircleAvatar(child: Text(t.str('name').characters.first)),
                      title: Text(t.str('name'), style: const TextStyle(fontWeight: FontWeight.bold)),
                      subtitle: Text('نقدية: ${money(t['balance'])} · قطع: ${parts?['totalQty'] ?? 0}${t['active'] == false ? ' · موقوف' : ''}'),
                      trailing: const Icon(Icons.chevron_left),
                      onTap: () async {
                        await Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => TeamMemberScreen(id: t.intOf('id'), name: t.str('name')),
                          ),
                        );
                        reload();
                      },
                    ),
                  );
                },
              ),
      ),
    ),
  );
}

/// فني في الفريق: استلام النقدية منه، صرف عهدة نقدية له، صرف واسترجاع قطع غيار
class TeamMemberScreen extends StatefulWidget {
  const TeamMemberScreen({super.key, required this.id, required this.name});
  final int id;
  final String name;
  @override
  State<TeamMemberScreen> createState() => _TeamMemberScreenState();
}

class _TeamMemberScreenState extends State<TeamMemberScreen> {
  final _key = GlobalKey<AsyncViewState<Json>>();
  void _reload() => _key.currentState?.reload();

  Future<num> _myBalance() async => num.tryParse('${(await Api.instance.get('/cash/me', {'pageSize': 1}) as Json)['balance']}') ?? 0;

  Future<void> _receive(num balance) async {
    final r = await askAmount(context, title: 'استلام نقدية من ${widget.name}', confirm: 'استلام', max: balance, maxHint: 'معاه ${money(balance)}');
    if (r == null || !mounted) return;
    if (await runAction(
      context,
      () => Api.instance.post('/cash/receive', {'technicianId': widget.id, 'amount': r.amount, if (r.note.isNotEmpty) 'note': r.note}),
      success: 'تم الاستلام، والمبلغ اتضاف للنقدية اللي معاك',
    )) {
      _reload();
    }
  }

  Future<void> _advance() async {
    final mine = await _myBalance();
    if (!mounted) return;
    final r = await askAmount(
      context,
      title: 'صرف عهدة نقدية لـ ${widget.name}',
      confirm: 'صرف',
      max: mine,
      maxHint: 'النقدية اللي معاك: ${money(mine)}',
      noteRequired: true,
      noteHint: 'مثلاً: مواصلات بلاغ في إسنا',
    );
    if (r == null || !mounted) return;
    if (await runAction(context, () => Api.instance.post('/cash/advance', {'technicianId': widget.id, 'amount': r.amount, 'note': r.note}), success: 'تم صرف العهدة وإبلاغ الفني')) {
      _reload();
    }
  }

  Future<void> _outside() async {
    final mine = await _myBalance();
    if (!mounted) return;
    final ok = await Navigator.push<bool>(
      context,
      MaterialPageRoute(
        builder: (_) => PurchaseScreen(balance: mine, technicianId: widget.id, technicianName: widget.name),
      ),
    );
    if (ok == true) _reload();
  }

  Future<void> _parts(bool give) async {
    final ok = await Navigator.push<bool>(
      context,
      MaterialPageRoute(
        builder: (_) => PartsTransferScreen(technicianId: widget.id, name: widget.name, give: give),
      ),
    );
    if (ok == true) _reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(widget.name),
      actions: [
        IconButton(
          tooltip: 'إشعار',
          icon: const Icon(Icons.notifications_active_outlined),
          onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => SendTeamNotificationScreen(to: {'id': widget.id, 'name': widget.name}))),
        ),
      ],
    ),
    body: AsyncView<Json>(
      key: _key,
      load: () async {
        final res = await Future.wait([
          Api.instance.get('/cash/technicians/${widget.id}', {'pageSize': 30}),
          Api.instance.get('/custody/technicians/${widget.id}'),
        ]);
        return {...(res[0] as Json), 'parts': res[1]};
      },
      builder: (context, d, reload) {
        final balance = num.tryParse('${d['balance']}') ?? 0;
        final parts = asList(d['parts']);
        final moves = d.list('items');
        return RefreshIndicator(
          onRefresh: () async => reload(),
          child: ListView(
            padding: const EdgeInsets.all(12),
            children: [
              Card(
                color: Theme.of(context).colorScheme.primary,
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Column(
                    children: [
                      const Text('النقدية اللي مع الفني', style: TextStyle(color: Colors.white70)),
                      const SizedBox(height: 4),
                      Text(
                        money(balance),
                        style: const TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.bold),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(onPressed: balance > 0 ? () => _receive(balance) : null, icon: const Icon(Icons.call_received), label: const Text('استلام نقدية')),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(onPressed: _advance, icon: const Icon(Icons.account_balance_wallet_outlined), label: const Text('صرف عهدة')),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              SectionCard(
                title: 'قطع الغيار اللي معاه',
                children: [
                  if (parts.isEmpty) const Text('مفيش قطع', style: TextStyle(color: Colors.grey)),
                  for (final b in parts)
                    ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.settings, size: 20),
                      title: Text(b.obj('item')!.str('name')),
                      trailing: Text('${b['qty']} ${b.obj('item')!.str('unit')}', style: const TextStyle(fontWeight: FontWeight.bold)),
                    ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton.tonalIcon(onPressed: () => _parts(true), icon: const Icon(Icons.outbox), label: const Text('صرف قطع')),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton.icon(onPressed: parts.isEmpty ? null : () => _parts(false), icon: const Icon(Icons.move_to_inbox), label: const Text('استرجاع')),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(onPressed: _outside, icon: const Icon(Icons.add_shopping_cart), label: const Text('قطعة من برّه المخزن')),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              const Text('حركات النقدية', style: TextStyle(fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              if (moves.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(24),
                  child: Text('لا توجد حركات', textAlign: TextAlign.center),
                ),
              for (final c in moves) CashMovementTile(c),
            ],
          ),
        );
      },
    ),
  );
}

/// صرف قطع من عهدة مدير الفنيين لفني (give)، أو استرجاعها منه (take)
class PartsTransferScreen extends StatefulWidget {
  const PartsTransferScreen({super.key, required this.technicianId, required this.name, required this.give});
  final int technicianId;
  final String name;
  final bool give;
  @override
  State<PartsTransferScreen> createState() => _PartsTransferScreenState();
}

class _PartsTransferScreenState extends State<PartsTransferScreen> {
  final Map<int, int> _qty = {};
  final _note = TextEditingController();
  bool _busy = false;

  /// الصرف: من عهدة مدير الفنيين أو من المخزن الرئيسي
  bool _fromWarehouse = false;

  Future<List<Json>> _load() async {
    if (widget.give && _fromWarehouse) {
      // نفس شكل أرصدة العهدة: itemId + qty + item
      return [
        for (final i in asList(await Api.instance.get('/items')))
          if (i.intOf('warehouseQty') > 0 && i.str('kind') != 'SERVICE') {'itemId': i['id'], 'qty': i['warehouseQty'], 'item': i},
      ];
    }
    return asList(await Api.instance.get(widget.give ? '/custody/me' : '/custody/technicians/${widget.technicianId}'));
  }

  Future<void> _save() async {
    final lines = [
      for (final e in _qty.entries)
        if (e.value > 0) {'itemId': e.key, 'qty': e.value},
    ];
    if (lines.isEmpty) return showMsg(context, 'حدد الكمية', error: true);
    setState(() => _busy = true);
    final ok = await runAction(
      context,
      () => Api.instance.post(
        !widget.give
            ? '/custody/take'
            : _fromWarehouse
            ? '/custody/issue'
            : '/custody/give',
        {'technicianId': widget.technicianId, 'lines': lines, if (_note.text.trim().isNotEmpty) 'note': _note.text.trim()},
      ),
      success: widget.give ? 'تم صرف القطع${_fromWarehouse ? ' من المخزن' : ''} وإبلاغ الفني' : 'تم الاسترجاع لعهدتك',
    );
    if (mounted) setState(() => _busy = false);
    if (ok && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.give ? 'صرف قطع لـ ${widget.name}' : 'استرجاع قطع من ${widget.name}')),
    body: Column(
      children: [
        if (widget.give)
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
            child: SizedBox(
              width: double.infinity,
              child: SegmentedButton<bool>(
                segments: const [
                  ButtonSegment(value: false, label: Text('من عهدتي'), icon: Icon(Icons.backpack_outlined)),
                  ButtonSegment(value: true, label: Text('من المخزن'), icon: Icon(Icons.warehouse_outlined)),
                ],
                selected: {_fromWarehouse},
                onSelectionChanged: (v) => setState(() {
                  _fromWarehouse = v.first;
                  _qty.clear();
                }),
              ),
            ),
          ),
        Expanded(
          child: AsyncView<List<Json>>(
            key: ValueKey(_fromWarehouse),
            load: _load,
            builder: (context, items, reload) {
              if (items.isEmpty) {
                return EmptyView(
                  !widget.give
                      ? 'الفني معهوش قطع'
                      : _fromWarehouse
                      ? 'مفيش أصناف في المخزن. زوّد المخزن من "عهدتي" ← المخزن'
                      : 'عهدتك فاضية. اصرف من المخزن، أو سجّل قطعة اشتريتها من "عهدتي"',
                  icon: Icons.inventory_2_outlined,
                );
              }
              return ListView(
                padding: const EdgeInsets.all(12),
                children: [
                  Text(
                    !widget.give
                        ? 'من عهدة الفني:'
                        : _fromWarehouse
                        ? 'من المخزن:'
                        : 'من عهدتك:',
                    style: const TextStyle(color: Brand.inkMute),
                  ),
                  const SizedBox(height: 8),
                  for (final b in items)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(b.obj('item')!.str('name'), style: const TextStyle(fontWeight: FontWeight.w600)),
                                  Text('المتاح: ${b['qty']} ${b.obj('item')!.str('unit')}', style: const TextStyle(fontSize: 12, color: Brand.inkMute)),
                                ],
                              ),
                            ),
                            IconButton(
                              onPressed: (_qty[b.intOf('itemId')] ?? 0) > 0 ? () => setState(() => _qty[b.intOf('itemId')] = _qty[b.intOf('itemId')]! - 1) : null,
                              icon: const Icon(Icons.remove_circle_outline),
                            ),
                            SizedBox(
                              width: 28,
                              child: Text(
                                '${_qty[b.intOf('itemId')] ?? 0}',
                                textAlign: TextAlign.center,
                                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                              ),
                            ),
                            IconButton(
                              onPressed: (_qty[b.intOf('itemId')] ?? 0) < b.intOf('qty') ? () => setState(() => _qty[b.intOf('itemId')] = (_qty[b.intOf('itemId')] ?? 0) + 1) : null,
                              icon: const Icon(Icons.add_circle_outline),
                            ),
                          ],
                        ),
                      ),
                    ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _note,
                    decoration: const InputDecoration(labelText: 'ملاحظة (اختياري)'),
                  ),
                  const SizedBox(height: 16),
                  FilledButton(onPressed: _busy ? null : _save, child: Text(widget.give ? 'صرف' : 'استرجاع')),
                ],
              );
            },
          ),
        ),
      ],
    ),
  );
}
