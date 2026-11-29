import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

/// طلب صيانة أو حبر على ماكينة مفعّلة
class NewRequestScreen extends StatefulWidget {
  const NewRequestScreen({super.key, required this.machine, required this.type});
  final Json machine;
  final String type;
  @override
  State<NewRequestScreen> createState() => _NewRequestScreenState();
}

class _NewRequestScreenState extends State<NewRequestScreen> {
  late String _type = widget.type;
  final _desc = TextEditingController();
  final _counter = TextEditingController();
  String? _testSheet;
  String? _image;
  bool _busy = false;

  Future<void> _submit() async {
    if (_desc.text.trim().length < 2) {
      return showMsg(context, _type == 'INK' ? 'اكتب نوع الحبر أو الملاحظات' : 'اكتب وصف المشكلة', error: true);
    }
    setState(() => _busy = true);
    try {
      final counter = int.tryParse(_counter.text.trim());
      final t = await Api.instance.post('/tickets', {
        'machineId': widget.machine['id'],
        'type': _type,
        'description': _desc.text.trim(),
        if (_image != null) 'images': [_image],
        'testSheetUrl': ?_testSheet,
        'counter': ?counter,
      }) as Json;
      if (mounted) {
        showMsg(context, 'تم إرسال الطلب، هيوصلك إشعار لما يتحدد فني');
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
    final m = widget.machine;
    return Scaffold(
      appBar: AppBar(title: Text(_type == 'INK' ? 'طلب حبر' : 'طلب صيانة')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Card(
          child: ListTile(
            leading: const Icon(Icons.print),
            title: Text('${m.str('brand')} ${m.str('model')}'),
            subtitle: Text(m.str('serialNumber'), textDirection: TextDirection.ltr, textAlign: TextAlign.end),
          ),
        ),
        const SizedBox(height: 16),
        SegmentedButton<String>(
          segments: const [
            ButtonSegment(value: 'MAINTENANCE', label: Text('صيانة'), icon: Icon(Icons.build)),
            ButtonSegment(value: 'INK', label: Text('حبر'), icon: Icon(Icons.water_drop)),
          ],
          selected: {_type},
          onSelectionChanged: (s) => setState(() => _type = s.first),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _desc,
          maxLines: 4,
          decoration: InputDecoration(labelText: _type == 'INK' ? 'نوع الحبر / الكمية / ملاحظات' : 'وصف المشكلة'),
        ),
        const SizedBox(height: 16),
        const Text('ورقة التست', style: TextStyle(fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        ImagePickField(label: 'تصوير ورقة التست', value: _testSheet, onChanged: (v) => setState(() => _testSheet = v)),
        const SizedBox(height: 12),
        TextField(controller: _counter, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'رقم العداد (اختياري)')),
        if (_type == 'MAINTENANCE') ...[
          const SizedBox(height: 16),
          const Text('صورة للمشكلة (اختياري)', style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          ImagePickField(label: 'صورة', value: _image, onChanged: (v) => setState(() => _image = v)),
        ],
        const SizedBox(height: 24),
        FilledButton(onPressed: _busy ? null : _submit, child: const Text('إرسال الطلب')),
      ]),
    );
  }
}
