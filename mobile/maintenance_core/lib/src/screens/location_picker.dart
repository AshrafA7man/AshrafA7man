import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../widgets.dart';

export 'package:latlong2/latlong.dart' show LatLng;

const _cairo = LatLng(30.0444, 31.2357);
const _tiles = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const _ua = 'com.wecan.maintenance';

LatLng? latLngOf(Json? m) {
  final lat = (m?['lat'] as num?)?.toDouble();
  final lng = (m?['lng'] as num?)?.toDouble();
  return lat == null || lng == null ? null : LatLng(lat, lng);
}

/// يفتح خرائط جوجل على الموقع مع الاتجاهات (للفني وهو رايح للعميل)
Future<void> openDirections(LatLng p) => launchUrl(
      Uri.parse('https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}'),
      mode: LaunchMode.externalApplication,
    );

/// موقع الجهاز الحالي. بيرجع null ويعرض رسالة لو الإذن اترفض أو الـ GPS مقفول.
Future<LatLng?> currentPosition(BuildContext context) async {
  try {
    if (!await Geolocator.isLocationServiceEnabled()) {
      if (context.mounted) showMsg(context, 'شغّل الـ GPS (الموقع) في الموبايل الأول', error: true);
      return null;
    }
    var perm = await Geolocator.checkPermission();
    if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
    if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
      if (context.mounted) {
        showMsg(context, 'محتاجين إذن الموقع. تقدر تحرّك الخريطة وتحدد المكان بإيدك.', error: true);
      }
      return null;
    }
    final p = await Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 20)),
    );
    return LatLng(p.latitude, p.longitude);
  } catch (_) {
    if (context.mounted) showMsg(context, 'مقدرناش نجيب موقعك، حرّك الخريطة وحدد المكان بإيدك', error: true);
    return null;
  }
}

/// شاشة اختيار المكان: الدبوس ثابت في النص والخريطة بتتحرك تحته
Future<LatLng?> pickLocation(BuildContext context, {LatLng? initial, String title = 'حدد مكان الماكينة'}) =>
    Navigator.push<LatLng>(context, MaterialPageRoute(builder: (_) => LocationPickerScreen(initial: initial, title: title)));

/// يختار المكان ويحفظه على الماكينة. بيرجع true لو اتحفظ.
Future<bool> editMachineLocation(BuildContext context, int machineId, {LatLng? initial}) async {
  final p = await pickLocation(context, initial: initial);
  if (p == null || !context.mounted) return false;
  return runAction(
    context,
    () => Api.instance.put('/machines/$machineId/location', {'lat': p.latitude, 'lng': p.longitude}),
    success: 'تم حفظ الموقع',
  );
}

class LocationPickerScreen extends StatefulWidget {
  const LocationPickerScreen({super.key, this.initial, this.title = 'حدد مكان الماكينة'});
  final LatLng? initial;
  final String title;
  @override
  State<LocationPickerScreen> createState() => _LocationPickerScreenState();
}

class _LocationPickerScreenState extends State<LocationPickerScreen> {
  final _map = MapController();
  late LatLng _center = widget.initial ?? _cairo;
  bool _locating = false;

  @override
  void initState() {
    super.initState();
    // أول مرة: نروح لمكان العميل على طول (أغلب الناس بيحددوا وهم جنب الماكينة)
    if (widget.initial == null) WidgetsBinding.instance.addPostFrameCallback((_) => _myLocation());
  }

  Future<void> _myLocation() async {
    setState(() => _locating = true);
    final p = await currentPosition(context);
    if (!mounted) return;
    setState(() => _locating = false);
    if (p != null) {
      _map.move(p, 17);
      setState(() => _center = p);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: Stack(children: [
        FlutterMap(
          mapController: _map,
          options: MapOptions(
            initialCenter: _center,
            initialZoom: widget.initial == null ? 12 : 17,
            onPositionChanged: (camera, _) => _center = camera.center,
            onTap: (_, p) {
              _map.move(p, _map.camera.zoom);
              _center = p;
            },
          ),
          children: [
            TileLayer(urlTemplate: _tiles, userAgentPackageName: _ua),
            const SimpleAttributionWidget(source: Text('OpenStreetMap')),
          ],
        ),
        // الدبوس: طرفه بالظبط في نص الخريطة
        IgnorePointer(
          child: Center(
            child: Padding(
              padding: const EdgeInsets.only(bottom: 44),
              child: Icon(Icons.location_on, size: 48, color: scheme.error, shadows: const [Shadow(blurRadius: 6, color: Colors.black38)]),
            ),
          ),
        ),
        PositionedDirectional(
          top: 12,
          start: 12,
          end: 12,
          child: Card(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              child: Row(children: [
                Icon(Icons.info_outline, size: 18, color: scheme.primary),
                const SizedBox(width: 8),
                const Expanded(child: Text('حرّك الخريطة لحد ما الدبوس الأحمر ييجي على مكان الماكينة بالظبط', style: TextStyle(fontSize: 13))),
              ]),
            ),
          ),
        ),
      ]),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
          child: Row(children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: _locating ? null : _myLocation,
                icon: _locating
                    ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.my_location),
                label: const Text('موقعي الحالي'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: FilledButton.icon(
                onPressed: () => Navigator.pop(context, _center),
                icon: const Icon(Icons.check),
                label: const Text('تأكيد الموقع'),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}

/// كارت "مكان الماكينة": خريطة صغيرة + فتح الاتجاهات + تعديل
class MachineLocationCard extends StatelessWidget {
  const MachineLocationCard({super.key, required this.machine, this.onEdit, this.emptyHint});
  final Json machine;

  /// لو null مفيش زرار تعديل
  final Future<void> Function()? onEdit;
  final String? emptyHint;

  @override
  Widget build(BuildContext context) {
    final p = latLngOf(machine);
    final desc = machine.str('location');
    return SectionCard(
      title: 'مكان الماكينة',
      trailing: onEdit == null
          ? null
          : TextButton.icon(
              onPressed: onEdit,
              icon: Icon(p == null ? Icons.add_location_alt : Icons.edit_location_alt, size: 18),
              label: Text(p == null ? 'حدد على الخريطة' : 'تعديل'),
            ),
      children: [
        if (desc.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(desc)),
        if (p == null)
          Text(emptyHint ?? 'المكان مش متحدد على الخريطة لسه', style: const TextStyle(color: Colors.grey))
        else ...[
          ClipRRect(
            borderRadius: BorderRadius.circular(10),
            child: SizedBox(
              height: 170,
              child: FlutterMap(
                options: MapOptions(
                  initialCenter: p,
                  initialZoom: 16,
                  interactionOptions: const InteractionOptions(flags: InteractiveFlag.none),
                  onTap: (_, _) => openDirections(p),
                ),
                children: [
                  TileLayer(urlTemplate: _tiles, userAgentPackageName: _ua),
                  MarkerLayer(markers: [
                    Marker(
                      point: p,
                      width: 40,
                      height: 40,
                      alignment: Alignment.topCenter,
                      child: Icon(Icons.location_on, size: 40, color: Theme.of(context).colorScheme.error),
                    ),
                  ]),
                ],
              ),
            ),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: () => openDirections(p),
            icon: const Icon(Icons.directions),
            label: const Text('الاتجاهات في خرائط جوجل'),
          ),
        ],
      ],
    );
  }
}
