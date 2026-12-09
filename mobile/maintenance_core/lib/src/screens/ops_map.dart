import 'package:flutter_map/flutter_map.dart';
import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import 'location_picker.dart';

/// علامة على خريطة المتابعة (بلاغ أو فني)
class OpsMarker {
  const OpsMarker({required this.point, required this.icon, required this.color, this.label, this.onTap, this.faded = false});
  final LatLng point;
  final IconData icon;
  final Color color;
  final String? label;
  final VoidCallback? onTap;
  /// آخر موقع قديم (الفني مش باعت موقعه دلوقتي)
  final bool faded;
}

/// خريطة بتعرض علامات، وبتظبط الزوم عشان كلها تبان، وزرار "موقعي"
class OpsMap extends StatefulWidget {
  const OpsMap({super.key, required this.markers, this.trail = const [], this.controller});
  final List<OpsMarker> markers;
  /// مسار فني (خط على الخريطة)
  final List<LatLng> trail;
  final MapController? controller;
  @override
  State<OpsMap> createState() => _OpsMapState();
}

class _OpsMapState extends State<OpsMap> {
  late final MapController _map = widget.controller ?? MapController();
  LatLng? _me;
  bool _locating = false;

  static const _egypt = LatLng(26.8, 30.8);

  CameraFit? get _fit {
    final pts = [...widget.markers.map((m) => m.point), ...widget.trail];
    if (pts.isEmpty) return null;
    if (pts.length == 1) return null;
    return CameraFit.coordinates(coordinates: pts, padding: const EdgeInsets.all(56), maxZoom: 16);
  }

  Future<void> _myLocation() async {
    setState(() => _locating = true);
    final p = await currentPosition(context);
    if (!mounted) return;
    setState(() {
      _locating = false;
      _me = p ?? _me;
    });
    if (p != null) _map.move(p, 15);
  }

  @override
  Widget build(BuildContext context) {
    final first = widget.markers.isNotEmpty ? widget.markers.first.point : null;
    return Stack(children: [
      FlutterMap(
        mapController: _map,
        options: MapOptions(
          initialCenter: first ?? _egypt,
          initialZoom: first == null ? 5.5 : 14,
          initialCameraFit: _fit,
        ),
        children: [
          TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'com.wecan.maintenance'),
          if (widget.trail.length > 1)
            PolylineLayer(polylines: [Polyline(points: widget.trail, strokeWidth: 4, color: Brand.primary.withValues(alpha: .7))]),
          MarkerLayer(markers: [
            if (_me != null)
              Marker(
                point: _me!,
                width: 22,
                height: 22,
                child: Container(
                  decoration: BoxDecoration(
                    color: Brand.brand,
                    shape: BoxShape.circle,
                    border: Border.all(color: Colors.white, width: 3),
                    boxShadow: const [BoxShadow(blurRadius: 6, color: Colors.black26)],
                  ),
                ),
              ),
            for (final m in widget.markers)
              Marker(
                point: m.point,
                width: 140,
                height: m.label == null ? 44 : 68,
                alignment: Alignment.topCenter,
                child: GestureDetector(
                  onTap: m.onTap,
                  child: Opacity(
                    opacity: m.faded ? .55 : 1,
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      if (m.label != null)
                        Container(
                          constraints: const BoxConstraints(maxWidth: 140),
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          margin: const EdgeInsets.only(bottom: 2),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(6),
                            border: Border.all(color: m.color.withValues(alpha: .5)),
                            boxShadow: const [BoxShadow(blurRadius: 4, color: Colors.black12)],
                          ),
                          child: Text(m.label!, maxLines: 1, overflow: TextOverflow.ellipsis,
                              style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: m.color)),
                        ),
                      Container(
                        width: 36,
                        height: 36,
                        decoration: BoxDecoration(
                          color: m.color,
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white, width: 2.5),
                          boxShadow: const [BoxShadow(blurRadius: 6, color: Colors.black26)],
                        ),
                        child: Icon(m.icon, color: Colors.white, size: 19),
                      ),
                    ]),
                  ),
                ),
              ),
          ]),
          const SimpleAttributionWidget(source: Text('OpenStreetMap')), // ignore: deprecated_member_use
        ],
      ),
      PositionedDirectional(
        bottom: 28,
        end: 12,
        child: FloatingActionButton.small(
          heroTag: null,
          onPressed: _locating ? null : _myLocation,
          backgroundColor: Colors.white,
          foregroundColor: Brand.primary,
          child: _locating ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.my_location),
        ),
      ),
    ]);
  }
}

/// "من 5 دقايق" لآخر ظهور فني
String agoText(DateTime? d) {
  if (d == null) return 'مفيش موقع لسه';
  final m = DateTime.now().difference(d).inMinutes;
  if (m < 1) return 'دلوقتي';
  if (m < 60) return 'من $m دقيقة';
  final h = m ~/ 60;
  if (h < 24) return 'من $h ساعة';
  return 'من ${h ~/ 24} يوم';
}
