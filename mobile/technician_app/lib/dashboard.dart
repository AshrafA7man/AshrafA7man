import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'location_reporter.dart';
import 'main.dart';
import 'ticket_detail.dart';
import 'tickets.dart';
import 'workshop.dart';

/// الصفحة الرئيسية للفني: أرقامه، وبلاغاته الحالية، وحالة مشاركة الموقع
class TechDashboard extends StatelessWidget {
  const TechDashboard({super.key, required this.onOpenTab});

  /// للانتقال لتبويب (1 البلاغات، 2 العهدة، 3 النقدية)
  final ValueChanged<int> onOpenTab;

  Future<Json> _load() async {
    final results = await Future.wait([
      Api.instance.getCached('/tickets', {'scope': 'open', 'pageSize': 100}),
      Api.instance.getCached('/tickets', {'scope': 'closed', 'pageSize': 100}),
      Api.instance.getCached('/cash/me', {'pageSize': 1}),
      Api.instance.getCached('/custody/me'),
      Api.instance.getCached('/notifications', {'pageSize': 1}),
      Api.instance.getCached('/workshop', {'scope': 'open', 'pageSize': 100}).catchError((_) => <String, dynamic>{'items': []}),
    ]);
    final open = (results[0] as Json).list('items');
    final closed = (results[1] as Json).list('items');
    final monthStart = DateTime(DateTime.now().year, DateTime.now().month);
    final custody = asList(results[3]);
    return {
      'current': open.where((t) => t['status'] != 'DONE').toList(),
      'waiting': open.where((t) => t['status'] == 'DONE').length,
      'closedThisMonth': closed.where((t) => t['status'] == 'CLOSED' && (parseDate(t['closedAt'])?.isAfter(monthStart) ?? false)).length,
      'cash': (results[2] as Json)['balance'],
      'custodyItems': custody.fold<int>(0, (s, b) => s + b.intOf('qty')),
      'unread': (results[4] as Json)['unread'] ?? 0,
      'workshop': (results[5] as Json).list('items').where((o) => o['status'] != 'READY' && o['status'] != 'ACCEPTED').length,
      'workshopAll': (results[5] as Json).list('items').length,
    };
  }

  @override
  Widget build(BuildContext context) {
    final user = Session.instance.user ?? {};
    return Scaffold(
      body: AsyncView<Json>(
        load: _load,
        builder: (context, d, reload) {
          final current = (d['current'] as List).cast<Json>();
          return ListView(padding: EdgeInsets.zero, children: [
            // الهيدر بتدرّج الهوية
            Container(
              decoration: const BoxDecoration(gradient: Brand.band),
              padding: EdgeInsets.fromLTRB(16, MediaQuery.of(context).padding.top + 12, 16, 28),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(10)),
                    child: const BrandLogo(height: 24),
                  ),
                  const Spacer(),
                  IconButton(
                    onPressed: () async {
                      await Navigator.push(context, MaterialPageRoute(builder: (_) => NotificationsScreen(onOpen: (c, data) => openFromNotification(c, data))));
                      reload();
                    },
                    icon: Badge(
                      isLabelVisible: (d['unread'] as int) > 0,
                      label: Text('${d['unread']}'),
                      child: const Icon(Icons.notifications_none, color: Colors.white),
                    ),
                  ),
                ]),
                const SizedBox(height: 16),
                Text('أهلاً ${user.str('name')}', style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text(current.isEmpty ? 'مفيش بلاغات حالية، يومك هادي' : 'عندك ${current.length} بلاغ محتاجين شغل',
                    style: const TextStyle(color: Colors.white70)),
              ]),
            ),
            Transform.translate(
              offset: const Offset(0, -16),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: Column(children: [
                  _LocationBanner(),
                  GridView.count(
                    crossAxisCount: 2,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    mainAxisSpacing: 10,
                    crossAxisSpacing: 10,
                    childAspectRatio: 1.7,
                    children: [
                      _Stat('بلاغات حالية', '${current.length}', Brand.primary, Icons.build_outlined, () => onOpenTab(1)),
                      _Stat('بانتظار العميل', '${d['waiting']}', Brand.warning, Icons.hourglass_top, () => onOpenTab(1)),
                      _Stat('أنجزت هذا الشهر', '${d['closedThisMonth']}', Brand.success, Icons.task_alt, null),
                      _Stat('النقدية معي', money(d['cash']), Brand.progress, Icons.payments_outlined, () => onOpenTab(3)),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.storefront_outlined, color: Brand.primary),
                      title: const Text('الصيانة الداخلية'),
                      subtitle: Text((d['workshopAll'] as int) == 0
                          ? 'مفيش ماكينات متعيّنة عليك في المعرض أو مركز الخدمة'
                          : '${d['workshop']} ماكينة محتاجة شغل من ${d['workshopAll']}'),
                      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                        if ((d['workshop'] as int) > 0) Badge(label: Text('${d['workshop']}')),
                        const Icon(Icons.chevron_left),
                      ]),
                      onTap: () async {
                        await Navigator.push(context, MaterialPageRoute(builder: (_) => const WorkshopListScreen()));
                        reload();
                      },
                    ),
                  ),
                  const SizedBox(height: 10),
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.inventory_2_outlined, color: Brand.primary),
                      title: const Text('العهدة'),
                      subtitle: Text('${d['custodyItems']} قطعة في عهدتك'),
                      trailing: const Icon(Icons.chevron_left),
                      onTap: () => onOpenTab(2),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(children: [
                    const Expanded(child: Text('بلاغاتي الحالية', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16))),
                    TextButton(onPressed: () => onOpenTab(1), child: const Text('الكل')),
                  ]),
                  if (current.isEmpty)
                    const Padding(padding: EdgeInsets.all(24), child: Text('مفيش بلاغات حالية', style: TextStyle(color: Brand.inkMute))),
                  for (final t in current.take(5)) ...[
                    TicketCard(t, onTap: () async {
                      await Navigator.push(context, MaterialPageRoute(builder: (_) => TicketDetailScreen(id: t.intOf('id'))));
                      reload();
                    }),
                    const SizedBox(height: 8),
                  ],
                ]),
              ),
            ),
          ]);
        },
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat(this.label, this.value, this.color, this.icon, this.onTap);
  final String label;
  final String value;
  final Color color;
  final IconData icon;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onTap,
          child: Ink(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: Brand.hairline), boxShadow: Brand.level1),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              Row(children: [
                Container(padding: const EdgeInsets.all(6), decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(8)), child: Icon(icon, size: 18, color: color)),
                const SizedBox(width: 8),
                Expanded(child: Text(label, style: const TextStyle(fontSize: 12, color: Brand.inkMute), overflow: TextOverflow.ellipsis)),
              ]),
              Text(value, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600, fontFeatures: [FontFeature.tabularFigures()])),
            ]),
          ),
        ),
      );
}

/// تنبيه واضح للفني إن الإدارة بتشوف موقعه
class _LocationBanner extends StatelessWidget {
  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: Session.instance,
        builder: (context, _) {
          if (Session.instance.user?['trackLocation'] != true) return const SizedBox.shrink();
          return ValueListenableBuilder<String?>(
            valueListenable: LocationReporter.instance.status,
            builder: (context, status, _) => Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: Brand.ice, borderRadius: BorderRadius.circular(12), border: Border.all(color: Brand.mist)),
              child: Row(children: [
                const Icon(Icons.my_location, color: Brand.primary),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Text('مشاركة الموقع مفعّلة', style: TextStyle(fontWeight: FontWeight.w600)),
                    Text(status ?? 'الإدارة بتشوف موقعك طول ما التطبيق مفتوح', style: const TextStyle(fontSize: 12, color: Brand.inkSecondary)),
                  ]),
                ),
              ]),
            ),
          );
        },
      );
}
