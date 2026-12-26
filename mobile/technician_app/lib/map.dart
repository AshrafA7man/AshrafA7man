import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'ticket_detail.dart';

/// ورقة تفاصيل بلاغ على الخريطة: العميل والعنوان والاتجاهات
Future<void> showSiteSheet(BuildContext context, Json t, {required VoidCallback onOpen}) {
  final c = t.obj('customer') ?? {};
  final m = t.obj('machine') ?? {};
  final p = latLngOf(m);
  final tech = t.obj('technician');
  return showModalBottomSheet(
    context: context,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Text('${ticketTypeLabel[t['type']] ?? 'بلاغ'} #${t['id']}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold))),
            StatusChip(ticketStatusLabel[t['status']] ?? t.str('status'), statusColor(t.str('status'))),
          ]),
          const SizedBox(height: 8),
          Text(c.str('name'), style: const TextStyle(fontWeight: FontWeight.w600)),
          if (c.str('address').isNotEmpty) Text(c.str('address'), style: const TextStyle(color: Brand.inkMute)),
          Text([m.str('brand'), m.str('model'), m.str('serialNumber')].where((e) => e.isNotEmpty).join(' · '), style: const TextStyle(color: Brand.inkMute)),
          if (m.str('location').isNotEmpty) Text('مكان الماكينة: ${m.str('location')}', style: const TextStyle(color: Brand.inkMute)),
          if (t.str('description').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(t.str('description'))),
          if (tech != null || t['status'] == 'NEW')
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(tech == null ? 'محتاج فني' : 'الفني: ${tech.str('name')}',
                  style: TextStyle(color: tech == null ? Brand.warning : Brand.inkSecondary, fontWeight: FontWeight.w600)),
            ),
          const SizedBox(height: 14),
          Row(children: [
            if (p != null)
              Expanded(
                child: FilledButton.icon(onPressed: () => openDirections(p), icon: const Icon(Icons.directions), label: const Text('الاتجاهات')),
              ),
            if (p != null) const SizedBox(width: 8),
            if (c.str('phone').isNotEmpty) ...[
              IconButton.outlined(onPressed: () => callPhone(c.str('phone')), icon: const Icon(Icons.call)),
              const SizedBox(width: 8),
            ],
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () {
                  Navigator.pop(ctx);
                  onOpen();
                },
                icon: const Icon(Icons.open_in_new),
                label: const Text('فتح البلاغ'),
              ),
            ),
          ]),
        ]),
      ),
    ),
  );
}

Color statusColor(String s) => ticketStatusColor[s] ?? Brand.primary;

/// خريطة بلاغات الفني: أماكن البلاغات المفتوحة عليه
class TechMapScreen extends StatelessWidget {
  const TechMapScreen({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('خريطة بلاغاتي')),
        body: AsyncView<Json>(
          load: () async => Map<String, dynamic>.from(await Api.instance.get('/location/sites') as Map),
          builder: (context, data, reload) {
            final items = data.list('items');
            final missing = data.intOf('missing');
            return Stack(children: [
              OpsMap(markers: [
                for (final t in items)
                  if (latLngOf(t.obj('machine')) case final p?)
                    OpsMarker(
                      point: p,
                      icon: Icons.print,
                      color: statusColor(t.str('status')),
                      label: customerDisplayName(t.obj('customer')),
                      onTap: () => showSiteSheet(context, t, onOpen: () async {
                        await Navigator.push(context, MaterialPageRoute(builder: (_) => TicketDetailScreen(id: t.intOf('id'))));
                        reload();
                      }),
                    ),
              ]),
              if (items.isEmpty || missing > 0)
                PositionedDirectional(
                  top: 12,
                  start: 12,
                  end: 12,
                  child: Card(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Text(
                        items.isEmpty && missing == 0
                            ? 'مفيش بلاغات مفتوحة عليك دلوقتي'
                            : '$missing بلاغ مكانه مش متحدد على الخريطة. افتح البلاغ وحدد مكان الماكينة وانت عندها.',
                        style: const TextStyle(fontSize: 13),
                      ),
                    ),
                  ),
                ),
            ]);
          },
        ),
      );
}
