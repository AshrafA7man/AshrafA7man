import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

/// الفني يفتح بلاغ بنفسه على ماكينة (بحث برقم الشاسيه أو تليفون/اسم العميل)، وبيتعيّن له تلقائياً
class NewTicketScreen extends StatefulWidget {
  const NewTicketScreen({super.key});
  @override
  State<NewTicketScreen> createState() => _NewTicketScreenState();
}

class _NewTicketScreenState extends State<NewTicketScreen> {
  final _serial = TextEditingController();
  final _desc = TextEditingController();
  Json? _machine;
  List<Json>? _results;
  String _type = 'MAINTENANCE';
  String? _image;
  bool _busy = false;

  Future<void> _lookup() async {
    final q = _serial.text.trim();
    if (q.length < 2) return;
    setState(() { _busy = true; _machine = null; _results = null; });
    try {
      final r = await Api.instance.get('/machines', {'search': q, 'status': 'ACTIVE', 'pageSize': '20'}) as Json;
      final items = (r['items'] as List).cast<Json>();
      setState(() {
        _results = items;
        if (items.length == 1) _machine = items.first;
      });
      if (items.isEmpty && mounted) showMsg(context, 'مفيش ماكينة مفعّلة بالبيانات دي', error: true);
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
              decoration: const InputDecoration(labelText: 'رقم الشاسيه أو تليفون / اسم العميل'),
            ),
          ),
          const SizedBox(width: 8),
          FilledButton(onPressed: _busy ? null : _lookup, child: const Text('بحث')),
        ]),
        if (m == null && (_results?.length ?? 0) > 1) ...[
          const SizedBox(height: 12),
          const Text('اختار الماكينة:', style: TextStyle(fontWeight: FontWeight.bold)),
          for (final r in _results!)
            Card(
              child: ListTile(
                leading: const Icon(Icons.print_outlined),
                title: Text('${r.str('brand')} ${r.str('model')}'.trim()),
                subtitle: Text([r.obj('customer')?.str('name') ?? '', if (r.str('serialNumber').isNotEmpty) r.str('serialNumber')].join(' · ')),
                onTap: () => setState(() => _machine = r),
              ),
            ),
        ],
        if (m != null) ...[
          const SizedBox(height: 12),
          SectionCard(children: [
            InfoRow('الماكينة', '${m.str('brand')} ${m.str('model')}'),
            if (m.str('serialNumber').isNotEmpty) InfoRow('رقم الشاسيه', m.str('serialNumber')),
            if ((_results?.length ?? 0) > 1) TextButton(onPressed: () => setState(() => _machine = null), child: const Text('اختار ماكينة تانية')),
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
