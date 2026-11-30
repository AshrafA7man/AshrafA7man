import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'request_detail.dart';

class RequestsScreen extends StatelessWidget {
  const RequestsScreen({super.key});

  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: 2,
        child: Scaffold(
          appBar: AppBar(
            title: const Text('طلباتي'),
            bottom: const TabBar(
              labelColor: Colors.white,
              unselectedLabelColor: Colors.white70,
              indicatorColor: Colors.white,
              tabs: [Tab(text: 'الحالية'), Tab(text: 'المنتهية')],
            ),
          ),
          body: const TabBarView(children: [
            _List(scope: 'open', empty: 'مفيش طلبات حالية.\nتقدر تطلب صيانة أو حبر من صفحة الماكينة.'),
            _List(scope: 'closed', empty: 'مفيش طلبات منتهية'),
          ]),
        ),
      );
}

class _List extends StatelessWidget {
  const _List({required this.scope, required this.empty});
  final String scope;
  final String empty;

  @override
  Widget build(BuildContext context) => AsyncView<List<Json>>(
        load: () async => (await Api.instance.get('/tickets', {'scope': scope, 'pageSize': 100}) as Json).list('items'),
        builder: (context, items, reload) {
          if (items.isEmpty) return EmptyView(empty, icon: Icons.task_alt);
          return ListView.separated(
            padding: const EdgeInsets.all(12),
            itemCount: items.length,
            separatorBuilder: (_, _) => const SizedBox(height: 8),
            itemBuilder: (context, i) {
              final t = items[i];
              final m = t.obj('machine') ?? {};
              final needsAction = t['status'] == 'DONE';
              return Card(
                color: needsAction ? Colors.orange.shade50 : null,
                child: ListTile(
                  contentPadding: const EdgeInsets.all(12),
                  leading: Icon(t['type'] == 'INK' ? Icons.water_drop : Icons.build, color: Theme.of(context).colorScheme.primary),
                  title: Text('${ticketTypeLabel[t['type']]} #${t['id']}', style: const TextStyle(fontWeight: FontWeight.bold)),
                  subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('${m.str('model')} · ${dateFmt(t['createdAt'])}'),
                    if (t.obj('technician') != null) Text('الفني: ${t.obj('technician')!.str('name')}'),
                    if (needsAction) const Text('الفني بعت الفاتورة، اضغط إتمام وموافقة', style: TextStyle(color: Colors.orange, fontWeight: FontWeight.bold)),
                  ]),
                  trailing: StatusChip(ticketStatusLabel[t['status']] ?? '', ticketStatusColor[t['status']] ?? Colors.grey),
                  onTap: () async {
                    await Navigator.push(context, MaterialPageRoute(builder: (_) => RequestDetailScreen(id: t.intOf('id'))));
                    reload();
                  },
                ),
              );
            },
          );
        },
      );
}
