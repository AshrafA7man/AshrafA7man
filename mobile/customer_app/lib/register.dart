import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'machine_form.dart';

/// تسجيل عميل جديد برقم التليفون مع ماكينة واحدة على الأقل
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key, this.googleIdToken, this.google});

  /// تكملة تسجيل بحساب جوجل: من غير كلمة سر، بس رقم التليفون مطلوب
  final String? googleIdToken;
  final Json? google;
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
  final _machines = <Json>[];

  bool _busy = false;
  bool get _viaGoogle => widget.googleIdToken != null;

  @override
  void initState() {
    super.initState();
    _name.text = widget.google?.str('name') ?? '';
  }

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
    } else if (!_viaGoogle && _pw.text.length < 6) {
      err = 'كلمة السر لازم تكون 6 حروف على الأقل';
    } else if (!_viaGoogle && _pw.text != _pw2.text) {
      err = 'كلمتين السر مش متطابقين';
    } else if (_machines.isEmpty) {
      err = 'لازم تضيف ماكينة أو طابعة واحدة على الأقل';
    }
    if (err != null) return showMsg(context, err, error: true);

    setState(() => _busy = true);
    final ok = await runAction(context, () => Session.instance.register({
          'name': _name.text.trim(),
          'phone': _cleanPhone,
          if (_viaGoogle) 'googleIdToken': widget.googleIdToken else 'password': _pw.text,
          if (_company.text.trim().isNotEmpty) 'companyName': _company.text.trim(),
          if (_address.text.trim().isNotEmpty) 'address': _address.text.trim(),
          'machines': _machines,
        }), success: 'تم إنشاء الحساب');
    if (mounted) setState(() => _busy = false);
    if (ok && mounted) Navigator.of(context).popUntil((r) => r.isFirst);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(_viaGoogle ? 'كمّل بياناتك' : 'إنشاء حساب')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          if (_viaGoogle)
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: Brand.ice, borderRadius: BorderRadius.circular(12)),
              child: Row(children: [
                const Icon(Icons.verified_user, color: Brand.primary),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'حسابك هيتربط بجوجل${(widget.google?.str('email') ?? '').isEmpty ? '' : ' (${widget.google!.str('email')})'}. '
                    'اكتب رقم تليفونك وضيف ماكيناتك عشان نقدر نتواصل معاك.',
                  ),
                ),
              ]),
            ),
          SectionCard(title: 'بياناتك', children: [
            TextField(controller: _name, decoration: const InputDecoration(labelText: 'الاسم *')),
            const SizedBox(height: 12),
            TextField(controller: _phone, keyboardType: TextInputType.phone, maxLength: 14, textDirection: TextDirection.ltr, decoration: const InputDecoration(labelText: 'رقم التليفون *', hintText: '01xxxxxxxxx', counterText: '')),
            const SizedBox(height: 12),
            if (!_viaGoogle) ...[
              TextField(controller: _pw, obscureText: true, decoration: const InputDecoration(labelText: 'كلمة السر *')),
              const SizedBox(height: 12),
              TextField(controller: _pw2, obscureText: true, decoration: const InputDecoration(labelText: 'تأكيد كلمة السر *')),
              const SizedBox(height: 12),
            ],
            TextField(controller: _company, decoration: const InputDecoration(labelText: 'اسم الشركة / الجهة (اختياري)')),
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
                leading: MachineKindIcon(m['kind'] as String?, size: 28),
                title: Text('${m['brand'] ?? ''} ${m['model']}'),
                subtitle: Text([machineKindLabel[m['kind']] ?? '', if (m['serialNumber'] != null) m['serialNumber'], ownershipLabel[m['ownership']]].where((e) => e.toString().isNotEmpty).join(' · ')),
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
