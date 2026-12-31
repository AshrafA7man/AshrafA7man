import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'request_detail.dart';
import 'workshop.dart';

/// طلب صيانة على ماكينة مفعّلة: يا الفني يروح للعميل، يا العميل يسلّم الماكينة في مكان صيانة
class NewRequestScreen extends StatefulWidget {
  const NewRequestScreen({super.key, required this.machine});
  final Json machine;
  @override
  State<NewRequestScreen> createState() => _NewRequestScreenState();
}

class _NewRequestScreenState extends State<NewRequestScreen> {
  /// ONSITE: فني يجيلي، WORKSHOP: هسلّمها في مكان الصيانة
  String _mode = 'ONSITE';
  List<Json>? _locations;
  int? _locationId;
  DateTime? _dropOff;
  final _desc = TextEditingController();
  final _address = TextEditingController(text: Session.instance.user?.str('address') ?? '');
  final _counter = TextEditingController();
  String? _testSheet;
  String? _image;
  bool _busy = false;
  late LatLng? _pos = latLngOf(widget.machine);

  @override
  void initState() {
    super.initState();
    _loadLocations();
  }

  Future<void> _loadLocations() async {
    try {
      final l = (await Api.instance.get('/service-locations') as List).cast<Json>();
      if (mounted) setState(() { _locations = l; if (l.length == 1) _locationId = l.first.intOf('id'); });
    } catch (_) {
      if (mounted) setState(() => _locations = const []);
    }
  }

  Future<void> _submit() async {
    if (_desc.text.trim().length < 2) return showMsg(context, 'اكتب وصف المشكلة', error: true);
    if (_mode == 'ONSITE' && _address.text.trim().length < 2) return showMsg(context, 'اكتب العنوان عشان الفني يوصلك', error: true);
    if (_mode == 'WORKSHOP' && _locationId == null) return showMsg(context, 'اختار المكان اللي هتسلّم فيه الماكينة', error: true);
    setState(() => _busy = true);
    try {
      final Widget next;
      if (_mode == 'WORKSHOP') {
        final o = await Api.instance.post('/workshop', {
          'machineId': widget.machine['id'],
          'locationId': _locationId,
          'description': _desc.text.trim(),
          if (_image != null) 'images': [_image],
          if (_dropOff != null) 'dropOffAt': _dropOff!.toIso8601String().substring(0, 10),
        }) as Json;
        next = WorkshopDetailScreen(id: o.intOf('id'));
        if (mounted) showMsg(context, 'تم إرسال الطلب، هيوصلك إشعار أول ما الإدارة توافق');
      } else {
        final counter = int.tryParse(_counter.text.trim());
        final t = await Api.instance.post('/tickets', {
          'machineId': widget.machine['id'],
          'type': 'MAINTENANCE',
          'description': _desc.text.trim(),
          'address': _address.text.trim(),
          if (_image != null) 'images': [_image],
          'testSheetUrl': ?_testSheet,
          'counter': ?counter,
        }) as Json;
        next = RequestDetailScreen(id: t.intOf('id'));
        if (mounted) showMsg(context, 'تم إرسال الطلب، هيوصلك إشعار لما يتحدد فني');
      }
      if (mounted) Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => next));
    } catch (e) {
      if (mounted) showMsg(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final m = widget.machine;
    return Scaffold(
      appBar: AppBar(title: const Text('طلب صيانة')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Card(
          child: ListTile(
            leading: MachineKindIcon(m['kind'] as String?, size: 28),
            title: Text('${m.str('brand')} ${m.str('model')}'),
            subtitle: Text(m.str('serialNumber'), textDirection: TextDirection.ltr, textAlign: TextAlign.end),
          ),
        ),
        const SizedBox(height: 16),
        const Text('الصيانة هتكون فين؟', style: TextStyle(fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        SegmentedButton<String>(
          segments: const [
            ButtonSegment(value: 'ONSITE', label: Text('فني يجيلي'), icon: Icon(Icons.directions_car)),
            ButtonSegment(value: 'WORKSHOP', label: Text('هسلّمها عندكم'), icon: Icon(Icons.storefront)),
          ],
          selected: {_mode},
          onSelectionChanged: (s) => setState(() => _mode = s.first),
        ),
        if (_mode == 'ONSITE') ...[
          const SizedBox(height: 12),
          Card(
            color: _pos == null ? Colors.orange.shade50 : null,
            child: ListTile(
              leading: Icon(_pos == null ? Icons.location_off : Icons.location_on, color: _pos == null ? Colors.orange : Colors.green),
              title: Text(_pos == null ? 'مكان الماكينة مش متحدد' : 'مكان الماكينة متحدد على الخريطة'),
              subtitle: Text(_pos == null ? 'حدده عشان الفني يوصلك بالظبط' : 'لو الماكينة اتنقلت، عدّل المكان'),
              trailing: TextButton(
                onPressed: () async {
                  final id = widget.machine.intOf('id');
                  if (await editMachineLocation(context, id, initial: _pos)) {
                    final m = await Api.instance.get('/machines/$id') as Json;
                    if (mounted) setState(() => _pos = latLngOf(m));
                  }
                },
                child: Text(_pos == null ? 'حدد' : 'تعديل'),
              ),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _address,
            decoration: const InputDecoration(labelText: 'العنوان *', hintText: 'العنوان اللي الفني هيروحله', border: OutlineInputBorder()),
          ),
        ] else ...[
          const SizedBox(height: 12),
          if (_locations == null)
            const Center(child: Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator()))
          else if (_locations!.isEmpty)
            const Card(child: ListTile(leading: Icon(Icons.info_outline), title: Text('مفيش أماكن صيانة متاحة دلوقتي، اطلب فني يجيلك.')))
          else
            RadioGroup<int>(
              groupValue: _locationId,
              onChanged: (v) => setState(() => _locationId = v),
              child: Column(children: [
                for (final l in _locations!)
                  Card(
                    child: RadioListTile<int>(
                      value: l.intOf('id'),
                      title: Text(l.str('name'), style: const TextStyle(fontWeight: FontWeight.bold)),
                      subtitle: l.str('address').isEmpty && l.str('phone').isEmpty ? null : Text([l.str('address'), l.str('phone')].where((x) => x.isNotEmpty).join(' · ')),
                    ),
                  ),
              ]),
            ),
          const SizedBox(height: 8),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.event),
            title: Text(_dropOff == null ? 'هتسلّمها إمتى؟ (اختياري)' : 'هسلّمها يوم ${dateFmt(_dropOff!.toIso8601String())}'),
            trailing: TextButton(
              onPressed: () async {
                final now = DateTime.now();
                final d = await showDatePicker(context: context, firstDate: now, lastDate: now.add(const Duration(days: 60)), initialDate: _dropOff ?? now);
                if (d != null) setState(() => _dropOff = d);
              },
              child: Text(_dropOff == null ? 'اختار' : 'تغيير'),
            ),
          ),
        ],
        const SizedBox(height: 16),
        TextField(
          controller: _desc,
          maxLines: 4,
          decoration: const InputDecoration(labelText: 'وصف المشكلة'),
        ),
        if (_mode == 'ONSITE') ...[
          const SizedBox(height: 16),
          const Text('ورقة التست', style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          ImagePickField(label: 'تصوير ورقة التست', value: _testSheet, onChanged: (v) => setState(() => _testSheet = v)),
          const SizedBox(height: 12),
          TextField(controller: _counter, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'رقم العداد (اختياري)')),
        ],
        const SizedBox(height: 16),
        const Text('صورة للمشكلة (اختياري)', style: TextStyle(fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        ImagePickField(label: 'صورة', value: _image, onChanged: (v) => setState(() => _image = v)),
        const SizedBox(height: 24),
        FilledButton(onPressed: _busy ? null : _submit, child: const Text('إرسال الطلب')),
      ]),
    );
  }
}
