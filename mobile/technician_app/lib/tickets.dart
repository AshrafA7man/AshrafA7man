import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'map.dart';

import 'new_ticket.dart';
import 'ticket_detail.dart';

class TicketsScreen extends StatelessWidget {
  const TicketsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('بلاغاتي'),
          actions: [
            IconButton(
              tooltip: 'الخريطة',
              icon: const Icon(Icons.map_outlined),
              onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const TechMapScreen())),
            ),
          ],
          bottom: const TabBar(
            labelColor: Colors.white,
            unselectedLabelColor: Colors.white70,
            indicatorColor: Colors.white,
            tabs: [Tab(text: 'الحالية'), Tab(text: 'بانتظار العميل'), Tab(text: 'المنتهية')],
          ),
        ),
        floatingActionButton: Builder(
          builder: (context) => FloatingActionButton.extended(
            icon: const Icon(Icons.add),
            label: const Text('بلاغ جديد'),
            onPressed: () async {
              final id = await Navigator.push<int>(context, MaterialPageRoute(builder: (_) => const NewTicketScreen()));
              if (id != null && context.mounted) {
                Navigator.push(context, MaterialPageRoute(builder: (_) => TicketDetailScreen(id: id)));
              }
            },
          ),
        ),
        body: TabBarView(children: [
          _TicketList(query: const {'scope': 'open'}, exclude: 'DONE', empty: 'مفيش بلاغات حالية'),
          _TicketList(query: const {'status': 'DONE'}, empty: 'مفيش بلاغات بانتظار تأكيد العميل'),
          _TicketList(query: const {'scope': 'closed'}, empty: 'مفيش بلاغات منتهية'),
        ]),
      ),
    );
  }
}

class _TicketList extends StatelessWidget {
  const _TicketList({required this.query, required this.empty, this.exclude});
  final Map<String, dynamic> query;
  final String empty;
  final String? exclude;

  @override
  Widget build(BuildContext context) {
    return AsyncView<List<Json>>(
      load: () async {
        final res = await Api.instance.getCached('/tickets', {...query, 'pageSize': 100}) as Json;
        return res.list('items').where((t) => t['status'] != exclude).toList();
      },
      builder: (context, items, reload) {
        if (items.isEmpty) return EmptyView(empty, icon: Icons.task_alt);
        return ListView.separated(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 90),
          itemCount: items.length,
          separatorBuilder: (_, _) => const SizedBox(height: 8),
          itemBuilder: (context, i) => TicketCard(items[i], onTap: () async {
            await Navigator.push(context, MaterialPageRoute(builder: (_) => TicketDetailScreen(id: items[i].intOf('id'))));
            reload();
          }),
        );
      },
    );
  }
}

class TicketCard extends StatelessWidget {
  const TicketCard(this.t, {super.key, this.onTap, this.showTechnician = false});
  final Json t;
  final VoidCallback? onTap;
  final bool showTechnician;

  @override
  Widget build(BuildContext context) {
    final m = t.obj('machine') ?? {};
    final c = t.obj('customer') ?? {};
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Icon(Icons.build, size: 18, color: Theme.of(context).colorScheme.primary),
              const SizedBox(width: 6),
              Expanded(child: Text('صيانة #${t['id']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16))),
              StatusChip(ticketStatusLabel[t['status']] ?? '', ticketStatusColor[t['status']] ?? Colors.grey),
            ]),
            const SizedBox(height: 8),
            Text(customerDisplayName(c), style: const TextStyle(fontWeight: FontWeight.w600)),
            if (c.str('address').isNotEmpty) Text(c.str('address'), style: TextStyle(color: Colors.grey.shade700)),
            Text(['${m.str('brand')} ${m.str('model')}'.trim(), if (m.str('serialNumber').isNotEmpty) m.str('serialNumber'), ownershipLabel[m['ownership']] ?? ''].join(' · '), style: TextStyle(color: Colors.grey.shade700, fontSize: 13)),
            const SizedBox(height: 6),
            Text(t.str('description'), maxLines: 2, overflow: TextOverflow.ellipsis),
            if (showTechnician) ...[
              const SizedBox(height: 6),
              Row(children: [
                Icon(Icons.engineering, size: 16, color: t.obj('technician') == null ? Colors.orange : Brand.inkMute),
                const SizedBox(width: 4),
                Text(t.obj('technician')?.str('name') ?? 'محتاج فني', style: TextStyle(fontSize: 13, color: t.obj('technician') == null ? Colors.orange.shade800 : Brand.inkMute, fontWeight: t.obj('technician') == null ? FontWeight.bold : null)),
              ]),
            ],
          ]),
        ),
      ),
    );
  }
}
