import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

/// بيانات عميل جديد + ماكينته (البلاغ السريع واستلام ماكينة في الورشة).
/// الموديل بيتختار من قايمة الموديلات، ولو مش موجود يتكتب باليد.
class NewCustomerForm {
  final name = TextEditingController();
  final phone = TextEditingController();
  final address = TextEditingController();
  final brand = TextEditingController();
  final model = TextEditingController();
  final serial = TextEditingController();
  Json? catalog;
  String? kind;
  bool manual = false;

  void dispose() {
    for (final c in [name, phone, address, brand, model, serial]) {
      c.dispose();
    }
  }

  /// بيرجع رسالة خطأ لو فيه بيانات ناقصة
  String? validate({bool requireAddress = false}) {
    if (name.text.trim().length < 2) return 'اكتب اسم العميل';
    if (phone.text.trim().length < 11) return 'اكتب تليفون العميل (11 رقم)';
    if (requireAddress && address.text.trim().length < 2) return 'اكتب عنوان العميل';
    if (catalog == null && model.text.trim().isEmpty) return 'اختار موديل الماكينة أو اكتبه';
    return null;
  }

  Json customerJson() => {
        'name': name.text.trim(),
        'phone': phone.text.trim(),
        if (address.text.trim().isNotEmpty) 'address': address.text.trim(),
      };

  Json machineJson() => {
        if (catalog != null) ...{'catalogId': catalog!['id'], 'brand': catalog!.str('brand'), 'model': catalog!.str('model')}
        else ...{if (brand.text.trim().isNotEmpty) 'brand': brand.text.trim(), 'model': model.text.trim()},
        if ((catalog?['kind'] ?? kind) != null) 'kind': catalog?['kind'] ?? kind,
        if (serial.text.trim().isNotEmpty) 'serialNumber': serial.text.trim(),
      };
}

/// بيعرض بيانات العميل الجديد بس لو newCustomer، وبيانات الماكينة دايماً
class NewCustomerFields extends StatefulWidget {
  const NewCustomerFields({super.key, required this.form, this.newCustomer = true, this.requireAddress = false});
  final NewCustomerForm form;
  final bool newCustomer;
  final bool requireAddress;
  @override
  State<NewCustomerFields> createState() => _NewCustomerFieldsState();
}

class _NewCustomerFieldsState extends State<NewCustomerFields> {
  NewCustomerForm get f => widget.form;

  Future<void> _pick() async {
    final m = await pickMachineModel(context);
    if (m == null || !mounted) return;
    setState(() {
      f.catalog = m;
      f.manual = false;
      f.kind = m['kind'] as String?;
    });
  }

  Widget _model() {
    final c = f.catalog;
    if (c != null) {
      return Card(
        margin: EdgeInsets.zero,
        child: ListTile(
          contentPadding: const EdgeInsets.all(10),
          leading: ModelThumb(url: c['imageUrl'] as String?, kind: c['kind'] as String?, size: 52),
          title: Text('${c.str('brand')} ${c.str('model')}', textDirection: TextDirection.ltr, textAlign: TextAlign.right, style: const TextStyle(fontWeight: FontWeight.bold)),
          subtitle: Text(machineKindLabel[c['kind']] ?? ''),
          trailing: TextButton(onPressed: _pick, child: const Text('تغيير')),
        ),
      );
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      OutlinedButton.icon(
        style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
        icon: const Icon(Icons.search),
        label: const Text('اختار الموديل من القايمة *'),
        onPressed: _pick,
      ),
      if (!f.manual)
        TextButton(onPressed: () => setState(() => f.manual = true), child: const Text('الموديل مش في القايمة؟ اكتبه بإيدك'))
      else ...[
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: TextField(controller: f.brand, textDirection: TextDirection.ltr, decoration: const InputDecoration(labelText: 'الماركة'))),
          const SizedBox(width: 8),
          Expanded(flex: 2, child: TextField(controller: f.model, textDirection: TextDirection.ltr, decoration: const InputDecoration(labelText: 'الموديل *'))),
        ]),
        const SizedBox(height: 10),
        MachineKindPicker(value: f.kind, onChanged: (k) => setState(() => f.kind = k)),
      ],
    ]);
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (widget.newCustomer) ...[
          TextField(controller: f.name, decoration: const InputDecoration(labelText: 'اسم العميل *')),
          const SizedBox(height: 10),
          TextField(controller: f.phone, keyboardType: TextInputType.phone, textDirection: TextDirection.ltr, decoration: const InputDecoration(labelText: 'تليفون العميل *', hintText: '01xxxxxxxxx')),
          const SizedBox(height: 10),
          TextField(controller: f.address, decoration: InputDecoration(labelText: widget.requireAddress ? 'العنوان *' : 'العنوان (اختياري)')),
          const SizedBox(height: 16),
        ],
        const Text('الماكينة', style: TextStyle(fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        _model(),
        const SizedBox(height: 10),
        TextField(controller: f.serial, textDirection: TextDirection.ltr, decoration: const InputDecoration(labelText: 'رقم الشاسيه (اختياري)')),
      ]);
}

/// بعد تسجيل عميل جديد: بيانات دخوله لتطبيق العملاء
Future<void> showNewCustomerLogin(BuildContext context, Json? login) async {
  if (login == null || login['password'] == null) return;
  await showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('تم تسجيل العميل'),
      content: Text('العميل يقدر يدخل تطبيق العملاء:\nالتليفون: ${login['phone']}\nكلمة السر المؤقتة: ${login['password']}\n\nابعتهاله، وهيغيّرها أول ما يدخل.'),
      actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('تمام'))],
    ),
  );
}
