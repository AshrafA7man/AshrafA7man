import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../session.dart';
import '../widgets.dart';

/// تغيير كلمة السر. لو [forced] = true (أول دخول للفني) مفيش رجوع غير بالخروج
class ChangePasswordScreen extends StatefulWidget {
  const ChangePasswordScreen({super.key, this.forced = false});
  final bool forced;
  @override
  State<ChangePasswordScreen> createState() => _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends State<ChangePasswordScreen> {
  final _cur = TextEditingController();
  final _new = TextEditingController();
  final _confirm = TextEditingController();
  bool _busy = false;
  // حساب اتعمل بجوجل: مفيش كلمة سر حالية
  bool get _hasPassword => Session.instance.user?['hasPassword'] != false;

  Future<void> _submit() async {
    if (_new.text.length < 6) return showMsg(context, 'كلمة السر لازم تكون 6 حروف على الأقل', error: true);
    if (_new.text != _confirm.text) return showMsg(context, 'كلمتين السر مش متطابقين', error: true);
    setState(() => _busy = true);
    final ok = await runAction(context, () async {
      await Api.instance.post('/auth/change-password', {if (_hasPassword) 'currentPassword': _cur.text, 'newPassword': _new.text});
      await Session.instance.refresh();
    }, success: 'تم تغيير كلمة السر');
    if (mounted) setState(() => _busy = false);
    if (ok && mounted && !widget.forced) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text(_hasPassword ? 'تغيير كلمة السر' : 'عمل كلمة سر'),
          automaticallyImplyLeading: !widget.forced,
          actions: [if (widget.forced) TextButton(onPressed: Session.instance.logout, child: const Text('خروج', style: TextStyle(color: Colors.white)))],
        ),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          if (widget.forced)
            Container(
              padding: const EdgeInsets.all(12),
              margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(color: Colors.amber.shade50, borderRadius: BorderRadius.circular(10)),
              child: const Text('دي أول مرة تدخل. من فضلك غيّر كلمة السر المؤقتة اللي الإدارة أدتهالك.'),
            ),
          if (_hasPassword) ...[
            TextField(controller: _cur, obscureText: true, decoration: const InputDecoration(labelText: 'كلمة السر الحالية')),
            const SizedBox(height: 12),
          ] else
            const Padding(
              padding: EdgeInsets.only(bottom: 12),
              child: Text('إنت داخل بحساب جوجل. تقدر تعمل كلمة سر كمان عشان تدخل برقم تليفونك.'),
            ),
          TextField(controller: _new, obscureText: true, decoration: const InputDecoration(labelText: 'كلمة السر الجديدة')),
          const SizedBox(height: 12),
          TextField(controller: _confirm, obscureText: true, decoration: const InputDecoration(labelText: 'تأكيد كلمة السر الجديدة')),
          const SizedBox(height: 20),
          FilledButton(onPressed: _busy ? null : _submit, child: const Text('حفظ')),
        ]),
      );
}
