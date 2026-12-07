import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'machine_form.dart';

/// تسجيل عميل جديد برقم التليفون مع ماكينة واحدة على الأقل
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});
  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _pw = TextEditingController();
  final _pw2 = TextEditingController();
  final _company = TextEditingController();
  final _address = TextEditingController();
  final _typeOther = TextEditingController();
  String? _type;
  final _machines = <Json>[];

  static const _types = [
    ('INDIVIDUAL', 'فردي', Icons.person_outline),
    ('GOVERNMENT', 'حكومي', Icons.account_balance_outlined),
    ('COMMERCIAL', 'تجاري', Icons.storefront_outlined),
    ('OTHER', 'أخرى', Icons.more_horiz),
  ];
  bool _busy = false;

  Future<void> _addMachine() async {
    final m = await Navigator.push<Json>(context, MaterialPageRoute(builder: (_) => const MachineFormScreen()));
    if (m != null) setState(() => _machines.add(m));
  }

  // أرقام عربي ← إنجليزي، وشيل المسافات والشرط، و+20 ← 0
  String get _cleanPhone {
    const ar = '٠١٢٣٤٥٦٧٨٩';
    var p = _phone.text.trim().split('').map((c) => ar.contains(c) ? '${ar.indexOf(c)}' : c).join();
    p = p.replaceAll(RegExp(r'[\s\-()]'), '');
    return p.replaceFirst(RegExp(r'^(\+|00)20(?=1)'), '0');
  }

  Future<void> _submit() async {
    String? err;
    if (_name.text.trim().length < 2) {
      err = 'اكتب الاسم';
    } else if (!RegExp(r'^01[0125]\d{8}$').hasMatch(_cleanPhone)) {
      err = 'رقم التليفون لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015';
    } else if (_pw.text.length < 6) {
      err = 'كلمة السر لازم تكون 6 حروف على الأقل';
    } else if (_pw.text != _pw2.text) {
      err = 'كلمتين السر مش متطابقين';
    } else if (_type == null) {
      err = 'اختار تصنيفك: فردي أو حكومي أو تجاري أو أخرى';
    } else if (_type == 'OTHER' && _typeOther.text.trim().length < 2) {
      err = 'اكتب التصنيف';
    } else if (_machines.isEmpty) {
      err = 'لازم تضيف ماكينة أو طابعة واحدة على الأقل';
    }
    if (err != null) return showMsg(context, err, error: true);

    setState(() => _busy = true);
    final ok = await runAction(context, () => Session.instance.register({
          'name': _name.text.trim(),
          'phone': _cleanPhone,
          'password': _pw.text,
          'customerType': _type,
          if (_type == 'OTHER') 'customerTypeOther': _typeOther.text.trim(),
          if (_company.text.trim().isNotEmpty) 'companyName': _company.text.trim(),
          if (_address.text.trim().isNotEmpty) 'address': _address.text.trim(),
          'machines': _machines,
        }), success: 'تم إنشاء الحساب');
    if (mounted) setState(() => _busy = false);
    if (ok && mounted) Navigator.of(context).popUntil((r) => r.isFirst);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('إنشاء حساب')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          SectionCard(title: 'نوع العميل', children: [
            GridView.count(
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 8,
              crossAxisSpacing: 8,
              childAspectRatio: 2.8,
              children: [
                for (final (key, label, icon) in _types)
                  InkWell(
                    borderRadius: BorderRadius.circular(12),
                    onTap: () => setState(() => _type = key),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 150),
                      decoration: BoxDecoration(
                        color: _type == key ? Brand.ice : Colors.white,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: _type == key ? Brand.primary : Brand.hairline, width: _type == key ? 1.6 : 1),
                      ),
                      child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                        Icon(icon, size: 20, color: _type == key ? Brand.primary : Brand.inkMute),
                        const SizedBox(width: 8),
                        Text(label, style: TextStyle(fontWeight: _type == key ? FontWeight.w600 : FontWeight.w400, color: _type == key ? Brand.primary : Brand.ink)),
                      ]),
                    ),
                  ),
              ],
            ),
            if (_type == 'OTHER') ...[
              const SizedBox(height: 12),
              TextField(controller: _typeOther, decoration: const InputDecoration(labelText: 'اكتب التصنيف (مثلاً: مستشفى، مدرسة، جمعية)')),
            ],
          ]),
          const SizedBox(height: 12),
          SectionCard(title: 'بياناتك', children: [
            TextField(controller: _name, decoration: const InputDecoration(labelText: 'الاسم *')),
            const SizedBox(height: 12),
            TextField(controller: _phone, keyboardType: TextInputType.phone, maxLength: 14, textDirection: TextDirection.ltr, decoration: const InputDecoration(labelText: 'رقم التليفون *', hintText: '01xxxxxxxxx', counterText: '')),
            const SizedBox(height: 12),
            TextField(controller: _pw, obscureText: true, decoration: const InputDecoration(labelText: 'كلمة السر *')),
            const SizedBox(height: 12),
            TextField(controller: _pw2, obscureText: true, decoration: const InputDecoration(labelText: 'تأكيد كلمة السر *')),
            const SizedBox(height: 12),
            TextField(controller: _company, decoration: InputDecoration(labelText: _type == 'INDIVIDUAL' ? 'اسم الشركة (اختياري)' : 'اسم الشركة / الجهة')),
            const SizedBox(height: 12),
            TextField(controller: _address, decoration: const InputDecoration(labelText: 'العنوان')),
          ]),
          const SizedBox(height: 12),
          SectionCard(title: 'ماكيناتك وطابعاتك', children: [
            if (_machines.isEmpty)
              const Padding(
                padding: EdgeInsets.only(bottom: 8),
                child: Text('ضيف ماكينة أو طابعة واحدة على الأقل', style: TextStyle(color: Colors.orange)),
              ),
            for (final (i, m) in _machines.indexed)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.print),
                title: Text('${m['brand'] ?? ''} ${m['model']}'),
                subtitle: Text([if (m['serialNumber'] != null) m['serialNumber'], ownershipLabel[m['ownership']]].join(' · ')),
                trailing: IconButton(icon: const Icon(Icons.delete_outline, color: Colors.red), onPressed: () => setState(() => _machines.removeAt(i))),
              ),
            OutlinedButton.icon(onPressed: _addMachine, icon: const Icon(Icons.add), label: const Text('إضافة ماكينة')),
          ]),
          const SizedBox(height: 20),
          FilledButton(onPressed: _busy ? null : _submit, child: const Text('إنشاء الحساب')),
          const SizedBox(height: 24),
        ]),
      );
}
