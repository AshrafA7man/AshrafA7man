import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'request_detail.dart';
import 'workshop.dart';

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
            _List(scope: 'open', empty: 'مفيش طلبات حالية.\nتقدر تطلب صيانة من صفحة الماكينة.'),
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
        load: () async {
          // البلاغات (فني بيروح للعميل) + الصيانة الداخلية، مترتبين بالأحدث
          final res = await Future.wait([
            Api.instance.get('/tickets', {'scope': scope, 'pageSize': 100}),
            Api.instance.get('/workshop', {'scope': scope == 'open' ? 'open' : 'all', 'pageSize': 100}),
          ]);
          final tickets = (res[0] as Json).list('items');
          var orders = (res[1] as Json).list('items');
          if (scope != 'open') orders = orders.where((o) => const ['DELIVERED', 'REJECTED', 'CANCELLED'].contains(o['status'])).toList();
          final all = [...tickets, for (final o in orders) {...o, '_workshop': true}];
          all.sort((a, b) => b.str('createdAt').compareTo(a.str('createdAt')));
          return all;
        },
        builder: (context, items, reload) {
          if (items.isEmpty) return EmptyView(empty, icon: Icons.task_alt);
          return ListView.separated(
            padding: const EdgeInsets.all(12),
            itemCount: items.length,
            separatorBuilder: (_, _) => const SizedBox(height: 8),
            itemBuilder: (context, i) {
              final t = items[i];
              if (t['_workshop'] == true) {
                return WorkshopTile(t, onTap: () async {
                  await Navigator.push(context, MaterialPageRoute(builder: (_) => WorkshopDetailScreen(id: t.intOf('id'))));
                  reload();
                });
              }
              return TicketTile(t, onTap: () async {
                await Navigator.push(context, MaterialPageRoute(builder: (_) => RequestDetailScreen(id: t.intOf('id'))));
                reload();
              });
            },
          );
        },
      );
}

/// كارت بلاغ صيانة عند العميل (بيتستخدم في "طلباتي" وفي سجل صيانة الماكينة).
class TicketTile extends StatelessWidget {
  const TicketTile(this.t, {super.key, this.onTap, this.showMachine = true});
  final Json t;
  final VoidCallback? onTap;
  final bool showMachine;

  @override
  Widget build(BuildContext context) {
    final m = t.obj('machine') ?? {};
    final needsAction = t['status'] == 'DONE';
    final desc = t.str('description');
    return Card(
      color: needsAction ? Colors.orange.shade50 : null,
      child: ListTile(
        contentPadding: const EdgeInsets.all(12),
        leading: Icon(Icons.directions_car, color: Theme.of(context).colorScheme.primary),
        title: Text('صيانة عند العميل #${t['id']}', style: const TextStyle(fontWeight: FontWeight.bold)),
        subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(showMachine ? '${m.str('model')} · ${dateFmt(t['createdAt'])}' : dateFmt(t['createdAt'])),
          if (!showMachine && desc.isNotEmpty) Text(desc, maxLines: 2, overflow: TextOverflow.ellipsis),
          if (t.obj('technician') != null) Text('الفني: ${t.obj('technician')!.str('name')}'),
          if (needsAction) const Text('الفني بعت الفاتورة، اضغط إتمام وموافقة', style: TextStyle(color: Colors.orange, fontWeight: FontWeight.bold)),
        ]),
        trailing: StatusChip(ticketStatusLabel[t['status']] ?? '', ticketStatusColor[t['status']] ?? Colors.grey),
        onTap: onTap,
      ),
    );
  }
}
