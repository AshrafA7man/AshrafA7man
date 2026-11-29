import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

/// رفع ورقة التست مع قراءة العداد
class ReadingScreen extends StatefulWidget {
  const ReadingScreen({super.key, required this.machineId, this.ticketId});
  final int machineId;
  final int? ticketId;
  @override
  State<ReadingScreen> createState() => _ReadingScreenState();
}

class _ReadingScreenState extends State<ReadingScreen> {
  final _counter = TextEditingController();
  final _notes = TextEditingController();
  String? _image;
  bool _busy = false;

  Future<void> _save() async {
    final n = int.tryParse(_counter.text.trim());
    if (n == null) return showMsg(context, 'اكتب رقم العداد', error: true);
    setState(() => _busy = true);
    final ok = await runAction(context, () => Api.instance.post('/machines/${widget.machineId}/readings', {
          'counter': n,
          'imageUrl': ?_image,
          if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
          'ticketId': ?widget.ticketId,
        }), success: 'تم رفع ورقة التست');
    if (mounted) setState(() => _busy = false);
    if (ok && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('ورقة التست')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          ImagePickField(label: 'صورة ورقة التست', value: _image, onChanged: (v) => setState(() => _image = v)),
          const SizedBox(height: 16),
          TextField(controller: _counter, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'رقم العداد *')),
          const SizedBox(height: 12),
          TextField(controller: _notes, decoration: const InputDecoration(labelText: 'ملاحظات')),
          const SizedBox(height: 20),
          FilledButton(onPressed: _busy ? null : _save, child: const Text('حفظ')),
        ]),
      );
}
