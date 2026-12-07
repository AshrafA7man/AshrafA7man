import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

/// النقدية اللي مع الفني ولسه مسلّمهاش للإدارة
class CashScreen extends StatelessWidget {
  const CashScreen({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('النقدية معي')),
        body: AsyncView<Json>(
          load: () async => await Api.instance.getCached('/cash/me', {'pageSize': 100}) as Json,
          builder: (context, data, reload) {
            final items = data.list('items');
            return ListView(padding: const EdgeInsets.all(12), children: [
              Card(
                color: Theme.of(context).colorScheme.primary,
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(children: [
                    const Text('المبلغ اللي معاك', style: TextStyle(color: Colors.white70)),
                    const SizedBox(height: 6),
                    Text(money(data['balance']), style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 4),
                    const Text('سلّمه للإدارة، وهي هتسجّل الاستلام', style: TextStyle(color: Colors.white70, fontSize: 12)),
                  ]),
                ),
              ),
              const SizedBox(height: 12),
              if (items.isEmpty) const Padding(padding: EdgeInsets.all(32), child: Text('لا توجد حركات', textAlign: TextAlign.center)),
              for (final c in items)
                Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    leading: Icon(c['type'] == 'COLLECT' ? Icons.arrow_downward : Icons.arrow_upward, color: c['type'] == 'COLLECT' ? Colors.green : Colors.red),
                    title: Text(cashTypeLabel[c['type']] ?? ''),
                    subtitle: Text([
                      dateTimeFmt(c['createdAt']),
                      if (c.obj('invoice') != null) 'فاتورة #${c.obj('invoice')!['number'] ?? c.obj('invoice')!['id']} - ${c.obj('invoice')!.obj('customer')?.str('name') ?? ''}',
                    ].join('\n')),
                    trailing: Text('${c['type'] == 'COLLECT' ? '+' : '−'}${money(c['amount'])}', style: TextStyle(fontWeight: FontWeight.bold, color: c['type'] == 'COLLECT' ? Colors.green : Colors.red)),
                  ),
                ),
            ]);
          },
        ),
      );
}
