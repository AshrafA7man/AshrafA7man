import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

class CustodyScreen extends StatelessWidget {
  const CustodyScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('عهدتي'),
          bottom: const TabBar(
            labelColor: Colors.white,
            unselectedLabelColor: Colors.white70,
            indicatorColor: Colors.white,
            tabs: [Tab(text: 'الرصيد'), Tab(text: 'الحركات')],
          ),
        ),
        body: TabBarView(children: [
          AsyncView<List<Json>>(
            load: () async => asList(await Api.instance.getCached('/custody/me')),
            builder: (context, items, reload) {
              if (items.isEmpty) return const EmptyView('العهدة فاضية', icon: Icons.inventory_2_outlined);
              final value = items.fold<double>(0, (s, b) => s + b.intOf('qty') * b.obj('item')!.numOf('price'));
              return ListView(padding: const EdgeInsets.all(12), children: [
                Card(
                  color: Theme.of(context).colorScheme.primaryContainer,
                  child: ListTile(title: const Text('قيمة العهدة'), trailing: Text(money(value), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16))),
                ),
                const SizedBox(height: 8),
                for (final b in items)
                  Card(
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      leading: Icon(b.obj('item')!['kind'] == 'INK' ? Icons.water_drop : Icons.settings, color: Theme.of(context).colorScheme.primary),
                      title: Text(b.obj('item')!.str('name')),
                      subtitle: Text(money(b.obj('item')!['price'])),
                      trailing: Text('${b['qty']} ${b.obj('item')!.str('unit')}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                    ),
                  ),
              ]);
            },
          ),
          AsyncView<Json>(
            load: () async => await Api.instance.getCached('/custody/movements', {'pageSize': 100}) as Json,
            builder: (context, data, reload) {
              final items = data.list('items');
              if (items.isEmpty) return const EmptyView('لا توجد حركات');
              return ListView.separated(
                itemCount: items.length,
                separatorBuilder: (_, _) => const Divider(height: 1),
                itemBuilder: (context, i) {
                  final m = items[i];
                  final plus = custodyIn(m['type']);
                  final peer = m.obj('peer')?.str('name') ?? '';
                  return ListTile(
                    leading: CircleAvatar(
                      backgroundColor: (plus ? Colors.green : Colors.orange).withValues(alpha: 0.15),
                      child: Icon(plus ? Icons.add : Icons.remove, color: plus ? Colors.green : Colors.orange),
                    ),
                    title: Text('${custodyTypeLabel[m['type']]}${peer.isEmpty ? '' : (plus ? ' من $peer' : ' لـ $peer')}: ${m.obj('item')!.str('name')}'),
                    subtitle: Text([dateTimeFmt(m['createdAt']), if (m.str('note').isNotEmpty) m.str('note')].join('\n')),
                    trailing: Text('${plus ? '+' : '−'}${m['qty']}', style: TextStyle(fontWeight: FontWeight.bold, color: plus ? Colors.green : Colors.orange)),
                  );
                },
              );
            },
          ),
        ]),
      ),
    );
  }
}
