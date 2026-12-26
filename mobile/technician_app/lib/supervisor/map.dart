import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import '../map.dart';
import 'notify.dart';
import 'team.dart';
import 'tickets.dart';

/// خريطة مدير الفنيين: أماكن الفنيين في فريقه والبلاغات المفتوحة
class SupMapScreen extends StatefulWidget {
  const SupMapScreen({super.key});
  @override
  State<SupMapScreen> createState() => _SupMapScreenState();
}

enum _Show { all, techs, tickets }

class _SupMapScreenState extends State<SupMapScreen> {
  _Show _show = _Show.all;
  final _key = GlobalKey<AsyncViewState<Json>>();
  List<LatLng> _trail = const [];
  int? _trailOf;

  Future<Json> _load() async {
    final res = await Future.wait([Api.instance.get('/location/technicians'), Api.instance.get('/location/sites')]);
    return {'techs': res[0], ...Map<String, dynamic>.from(res[1] as Map)};
  }

  void _reload() => _key.currentState?.reload();

  Future<void> _showTrail(Json t) async {
    try {
      final pts = asList(await Api.instance.get('/location/technicians/${t['id']}/trail', {'hours': '12'}));
      if (!mounted) return;
      if (pts.length < 2) return showMsg(context, 'مفيش مسار لـ ${t.str('name')} في آخر 12 ساعة');
      setState(() {
        _trail = [for (final p in pts) LatLng((p['lat'] as num).toDouble(), (p['lng'] as num).toDouble())];
        _trailOf = t.intOf('id');
      });
    } on ApiException catch (e) {
      if (mounted) showMsg(context, e.message, error: true);
    }
  }

  Future<void> _setTracking(Json t, bool on) async {
    final ok = await runAction(
      context,
      () => Api.instance.post('/location/technicians/${t['id']}/tracking', {'enabled': on}),
      success: on ? 'اتفعّل التتبع. هيظهر موقعه أول ما يفتح التطبيق' : 'اتقفل التتبع',
    );
    if (ok) _reload();
  }

  void _techSheet(Json t) {
    final at = parseDate(t['lastLocationAt']);
    final tickets = t.list('technicianTickets');
    showModalBottomSheet(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(t.str('name'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            Text('آخر موقع: ${agoText(at)}', style: const TextStyle(color: Brand.inkMute)),
            Text(tickets.isEmpty ? 'مفيش بلاغات مفتوحة عليه' : '${tickets.length} بلاغ مفتوح عليه', style: const TextStyle(color: Brand.inkMute)),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('تتبع الموقع'),
              subtitle: const Text('بيبعت موقعه كل دقيقة طول ما التطبيق مفتوح'),
              value: t['trackLocation'] == true,
              onChanged: (v) {
                Navigator.pop(ctx);
                _setTracking(t, v);
              },
            ),
            const SizedBox(height: 8),
            Wrap(spacing: 8, runSpacing: 8, children: [
              if (t.str('phone').isNotEmpty)
                OutlinedButton.icon(onPressed: () => callPhone(t.str('phone')), icon: const Icon(Icons.call), label: const Text('اتصال')),
              OutlinedButton.icon(
                onPressed: () {
                  Navigator.pop(ctx);
                  _showTrail(t);
                },
                icon: const Icon(Icons.timeline),
                label: const Text('مساره النهارده'),
              ),
              OutlinedButton.icon(
                onPressed: () {
                  Navigator.pop(ctx);
                  Navigator.push(context, MaterialPageRoute(builder: (_) => SendTeamNotificationScreen(to: t)));
                },
                icon: const Icon(Icons.notifications_active_outlined),
                label: const Text('إشعار'),
              ),
              FilledButton.icon(
                onPressed: () async {
                  Navigator.pop(ctx);
                  await Navigator.push(context, MaterialPageRoute(builder: (_) => TeamMemberScreen(id: t.intOf('id'), name: t.str('name'))));
                  _reload();
                },
                icon: const Icon(Icons.person),
                label: const Text('صفحته'),
              ),
            ]),
          ]),
        ),
      ),
    );
  }

  void _techList(List<Json> techs) {
    showModalBottomSheet(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: .6,
        builder: (ctx, scroll) => ListView(controller: scroll, children: [
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Text('الفريق والتتبع', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          ),
          if (techs.isEmpty) const EmptyView('مفيش فنيين في فريقك لسه', icon: Icons.groups_outlined),
          for (final t in techs)
            SwitchListTile(
              secondary: CircleAvatar(child: Text(t.str('name').characters.first)),
              title: Text(t.str('name')),
              subtitle: Text(t['trackLocation'] == true ? 'آخر موقع: ${agoText(parseDate(t['lastLocationAt']))}' : 'التتبع مقفول'),
              value: t['trackLocation'] == true,
              onChanged: (v) {
                Navigator.pop(ctx);
                _setTracking(t, v);
              },
            ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('الخريطة'),
        actions: [
          IconButton(
            tooltip: 'إشعار للفريق',
            icon: const Icon(Icons.campaign_outlined),
            onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SendTeamNotificationScreen())),
          ),
          IconButton(tooltip: 'تحديث', icon: const Icon(Icons.refresh), onPressed: _reload),
        ],
      ),
      body: AsyncView<Json>(
        key: _key,
        load: _load,
        builder: (context, data, reload) {
          final techs = asList(data['techs']);
          final sites = data.list('items');
          final missing = data.intOf('missing');
          final located = techs.where((t) => t['lastLat'] != null && t['lastLng'] != null).toList();
          final markers = <OpsMarker>[
            if (_show != _Show.techs)
              for (final s in sites)
                if (latLngOf(s.obj('machine')) case final p?)
                  OpsMarker(
                    point: p,
                    icon: Icons.print,
                    color: statusColor(s.str('status')),
                    label: s['technician'] == null ? 'محتاج فني' : customerDisplayName(s.obj('customer')),
                    onTap: () => showSiteSheet(context, s, onOpen: () async {
                      await Navigator.push(context, MaterialPageRoute(builder: (_) => SupTicketScreen(id: s.intOf('id'))));
                      reload();
                    }),
                  ),
            if (_show != _Show.tickets)
              for (final t in located)
                OpsMarker(
                  point: LatLng((t['lastLat'] as num).toDouble(), (t['lastLng'] as num).toDouble()),
                  icon: Icons.engineering,
                  color: Brand.success,
                  label: t.str('name'),
                  // آخر موقع أقدم من ربع ساعة: الفني قفل التطبيق أو التتبع
                  faded: DateTime.now().difference(parseDate(t['lastLocationAt']) ?? DateTime(2000)).inMinutes > 15 || t['trackLocation'] != true,
                  onTap: () => _techSheet(t),
                ),
          ];
          final trail = _trailOf != null && _show != _Show.tickets ? _trail : const <LatLng>[];
          return Column(children: [
            Container(
              color: Colors.white,
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
              child: Row(children: [
                Expanded(
                  child: SegmentedButton<_Show>(
                    showSelectedIcon: false,
                    segments: [
                      const ButtonSegment(value: _Show.all, label: Text('الكل')),
                      ButtonSegment(value: _Show.techs, label: Text('الفنيين (${located.length})')),
                      ButtonSegment(value: _Show.tickets, label: Text('البلاغات (${sites.length})')),
                    ],
                    selected: {_show},
                    onSelectionChanged: (v) => setState(() => _show = v.first),
                  ),
                ),
              ]),
            ),
            Expanded(
              child: Stack(children: [
                OpsMap(key: ValueKey('$_show-${markers.length}-$_trailOf'), markers: markers, trail: trail),
                PositionedDirectional(
                  top: 10,
                  start: 10,
                  end: 10,
                  child: Wrap(spacing: 8, runSpacing: 8, children: [
                    ActionChip(
                      avatar: const Icon(Icons.groups_outlined, size: 18),
                      label: Text('الفريق والتتبع (${techs.where((t) => t['trackLocation'] == true).length}/${techs.length})'),
                      onPressed: () => _techList(techs),
                    ),
                    if (missing > 0 && _show != _Show.techs)
                      Chip(avatar: const Icon(Icons.location_off_outlined, size: 18), label: Text('$missing بلاغ من غير موقع')),
                    if (_trailOf != null)
                      InputChip(
                        avatar: const Icon(Icons.timeline, size: 18),
                        label: Text('مسار ${techs.firstWhere((t) => t.intOf('id') == _trailOf, orElse: () => {}).str('name')}'),
                        onDeleted: () => setState(() => _trailOf = null),
                      ),
                  ]),
                ),
              ]),
            ),
          ]);
        },
      ),
    );
  }
}
