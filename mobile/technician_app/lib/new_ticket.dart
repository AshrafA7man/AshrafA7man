import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

/// الفني يفتح بلاغ بنفسه على ماكينة برقم الشاسيه (بيتعيّن له تلقائياً)
class NewTicketScreen extends StatefulWidget {
  const NewTicketScreen({super.key});
  @override
  State<NewTicketScreen> createState() => _NewTicketScreenState();
}

class _NewTicketScreenState extends State<NewTicketScreen> {
  final _serial = TextEditingController();
  final _desc = TextEditingController();
  Json? _machine;
  String _type = 'MAINTENANCE';
  String? _image;
  bool _busy = false;

  Future<void> _lookup() async {
    if (_serial.text.trim().isEmpty) return;
    setState(() => _busy = true);
    try {
      final m = await Api.instance.get('/machines/by-serial/${Uri.encodeComponent(_serial.text.trim())}') as Json;
      setState(() => _machine = m);
    } catch (e) {
      setState(() => _machine = null);
      if (mounted) showMsg(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _create() async {
    if (_desc.text.trim().length < 2) return showMsg(context, 'اكتب وصف المشكلة', error: true);
    setState(() => _busy = true);
    try {
      final t = await Api.instance.post('/tickets', {
        'machineId': _machine!['id'],
        'type': _type,
        'description': _desc.text.trim(),
        if (_image != null) 'images': [_image],
      }) as Json;
      if (mounted) {
        showMsg(context, 'تم فتح البلاغ');
        Navigator.pop(context, t.intOf('id'));
      }
    } catch (e) {
      if (mounted) showMsg(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final m = _machine;
    return Scaffold(
      appBar: AppBar(title: const Text('بلاغ جديد')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Row(children: [
          Expanded(
            child: TextField(
              controller: _serial,
              textDirection: TextDirection.ltr,
              textCapitalization: TextCapitalization.characters,
              onSubmitted: (_) => _lookup(),
              decoration: const InputDecoration(labelText: 'رقم الشاسيه'),
            ),
          ),
          const SizedBox(width: 8),
          FilledButton(onPressed: _busy ? null : _lookup, child: const Text('بحث')),
        ]),
        if (m != null) ...[
          const SizedBox(height: 12),
          SectionCard(children: [
            InfoRow('الماكينة', '${m.str('brand')} ${m.str('model')}'),
            InfoRow('العميل', m.obj('customer')?.str('name') ?? ''),
            InfoRow('العنوان', m.obj('customer')?.str('address') ?? '—'),
            InfoRow('النوع', ownershipLabel[m['ownership']] ?? ''),
            InfoRow('الحالة', machineStatusLabel[m['status']] ?? ''),
          ]),
          const SizedBox(height: 16),
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'MAINTENANCE', label: Text('صيانة'), icon: Icon(Icons.build)),
              ButtonSegment(value: 'INK', label: Text('حبر'), icon: Icon(Icons.water_drop)),
            ],
            selected: {_type},
            onSelectionChanged: (s) => setState(() => _type = s.first),
          ),
          const SizedBox(height: 12),
          TextField(controller: _desc, maxLines: 3, decoration: const InputDecoration(labelText: 'الوصف')),
          const SizedBox(height: 12),
          ImagePickField(label: 'صورة', value: _image, onChanged: (v) => setState(() => _image = v)),
          const SizedBox(height: 20),
          FilledButton(onPressed: _busy ? null : _create, child: const Text('فتح البلاغ')),
        ],
      ]),
    );
  }
}
