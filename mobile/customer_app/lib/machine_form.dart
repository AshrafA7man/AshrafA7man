import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

/// نموذج إضافة ماكينة (أثناء التسجيل أو بعده). بيرجع بيانات الماكينة.
class MachineFormScreen extends StatefulWidget {
  const MachineFormScreen({super.key, this.submitLabel = 'إضافة'});
  final String submitLabel;
  @override
  State<MachineFormScreen> createState() => _MachineFormScreenState();
}

class _MachineFormScreenState extends State<MachineFormScreen> {
  final _brand = TextEditingController();
  final _model = TextEditingController();
  final _serial = TextEditingController();
  final _location = TextEditingController();
  final _counter = TextEditingController();
  String _ownership = 'OWNED';
  String? _kind;
  bool _kindErr = false;
  Json? _catalog; // الموديل المختار من القايمة
  String? _testSheet;
  LatLng? _pos;

  static const _hints = {
    'OWNED': 'ماكينتك الخاصة (اشتريتها من مكان تاني). الصيانة بمقابل.',
    'WARRANTY': 'اشتريتها مننا ولسه في الضمان. الإدارة هتراجع البيانات وتفعّلها.',
  };

  void _submit() {
    final serial = _serial.text.trim();
    if (_kind == null) {
      setState(() => _kindErr = true);
      return showMsg(context, 'اختار نوع الجهاز: ماكينة تصوير ولا طابعة ولا مالتي', error: true);
    }
    if (_model.text.trim().isEmpty) return showMsg(context, 'اكتب الموديل', error: true);
    if (_ownership != 'OWNED' && serial.length < 3) {
      return showMsg(context, 'رقم الشاسيه مطلوب لماكينات الضمان', error: true);
    }
    if (serial.isNotEmpty && serial.length < 3) return showMsg(context, 'رقم الشاسيه قصير', error: true);
    if (_ownership != 'OWNED' && _testSheet == null) {
      return showMsg(context, 'صوّر ورقة التست عشان الإدارة تراجع الماكينة', error: true);
    }
    final counter = int.tryParse(_counter.text.trim());
    Navigator.pop<Json>(context, {
      if (_brand.text.trim().isNotEmpty) 'brand': _brand.text.trim(),
      'kind': _kind,
      'model': _model.text.trim(),
      if (_catalog != null) 'catalogId': _catalog!['id'],
      if (serial.isNotEmpty) 'serialNumber': serial,
      'ownership': _ownership,
      if (_location.text.trim().isNotEmpty) 'location': _location.text.trim(),
      if (_pos != null) ...{'lat': _pos!.latitude, 'lng': _pos!.longitude},
      'testSheetUrl': ?_testSheet,
      'counter': ?counter,
    });
  }

  /// لو كتب الماركة أو الموديل بإيده يبقى مش الموديل اللي في القايمة
  void _unlink() {
    if (_catalog != null) setState(() => _catalog = null);
  }

  Future<void> _pickModel() async {
    final m = await pickMachineModel(context);
    if (m == null || !mounted) return;
    setState(() {
      _catalog = m;
      _brand.text = m.str('brand');
      _model.text = m.str('model');
      _kind = m['kind'] as String?;
      _kindErr = false;
    });
  }

  Widget _modelCard() {
    final c = _catalog;
    if (c == null) {
      return OutlinedButton.icon(
        style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
        icon: const Icon(Icons.search),
        label: const Text('دوّر على الموديل (كيوسيرا، كانون، HP...)'),
        onPressed: _pickModel,
      );
    }
    return Card(
      margin: EdgeInsets.zero,
      child: ListTile(
        contentPadding: const EdgeInsets.all(10),
        leading: ModelThumb(url: c['imageUrl'] as String?, kind: c['kind'] as String?, size: 60),
        title: Text('${c.str('brand')} ${c.str('model')}', textDirection: TextDirection.ltr, textAlign: TextAlign.right, style: const TextStyle(fontWeight: FontWeight.bold)),
        subtitle: Text(machineKindLabel[c['kind']] ?? ''),
        trailing: TextButton(onPressed: _pickModel, child: const Text('تغيير')),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('إضافة ماكينة / طابعة')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          const Text('اختار ماكينتك من القايمة', style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          _modelCard(),
          const SizedBox(height: 20),
          MachineKindPicker(value: _kind, error: _kindErr, onChanged: (k) => setState(() { _kind = k; _kindErr = false; })),
          const SizedBox(height: 20),
          const Text('الماكينة ملكك ولا ضمان؟', style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'OWNED', label: Text('ملكي')),
              ButtonSegment(value: 'WARRANTY', label: Text('ضمان')),
            ],
            selected: {_ownership},
            onSelectionChanged: (s) => setState(() => _ownership = s.first),
          ),
          const SizedBox(height: 6),
          Text(_hints[_ownership]!, style: TextStyle(color: Colors.grey.shade700, fontSize: 13)),
          const SizedBox(height: 16),
          TextField(
            controller: _brand,
            onChanged: (_) => _unlink(),
            decoration: const InputDecoration(labelText: 'الماركة (Canon, Kyocera, HP...)'),
          ),
          const SizedBox(height: 12),
          TextField(controller: _model, onChanged: (_) => _unlink(), decoration: const InputDecoration(labelText: 'الموديل *')),
          const SizedBox(height: 12),
          TextField(
            controller: _serial,
            textDirection: TextDirection.ltr,
            textCapitalization: TextCapitalization.characters,
            decoration: InputDecoration(labelText: _ownership == 'OWNED' ? 'رقم الشاسيه (Serial) - اختياري' : 'رقم الشاسيه (Serial) *'),
          ),
          const SizedBox(height: 12),
          TextField(controller: _location, decoration: const InputDecoration(labelText: 'وصف المكان (الفرع، الدور، علامة مميزة)')),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: () async {
              final p = await pickLocation(context, initial: _pos);
              if (p != null) setState(() => _pos = p);
            },
            icon: Icon(_pos == null ? Icons.add_location_alt : Icons.check_circle, color: _pos == null ? null : Colors.green),
            label: Text(_pos == null ? 'حدد مكان الماكينة على الخريطة' : 'المكان متحدد ✓ (اضغط للتعديل)'),
          ),
          const SizedBox(height: 16),
          Text('ورقة التست ${_ownership == 'OWNED' ? '(اختياري)' : '*'}', style: const TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          ImagePickField(label: 'تصوير ورقة التست', value: _testSheet, onChanged: (v) => setState(() => _testSheet = v)),
          const SizedBox(height: 12),
          TextField(controller: _counter, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'رقم العداد من ورقة التست')),
          const SizedBox(height: 24),
          FilledButton(onPressed: _submit, child: Text(widget.submitLabel)),
        ]),
      );
}
