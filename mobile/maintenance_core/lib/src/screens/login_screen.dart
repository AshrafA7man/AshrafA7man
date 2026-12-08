import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../google_auth.dart';
import '../session.dart';
import '../theme.dart';
import '../widgets.dart';
import 'server_settings_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({
    super.key,
    required this.title,
    required this.requiredRole,
    required this.identifierLabel,
    this.identifierKeyboard = TextInputType.text,
    this.icon = Icons.person_outline,
    this.registerBuilder,
    this.googleRegisterBuilder,
  });

  final String title;
  final String requiredRole;
  final String identifierLabel;
  final TextInputType identifierKeyboard;
  final IconData icon;

  /// شاشة إنشاء حساب (للعميل بس)
  final WidgetBuilder? registerBuilder;

  /// الدخول بجوجل (للعميل): لو الحساب جديد بيفتح تكملة التسجيل بالتوكن وبيانات جوجل
  final Widget Function(String idToken, Json google)? googleRegisterBuilder;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _id = TextEditingController();
  final _pw = TextEditingController();
  bool _busy = false;
  bool _hide = true;

  Future<void> _submit() async {
    if (_id.text.trim().isEmpty || _pw.text.isEmpty) return;
    setState(() => _busy = true);
    await runAction(context, () => Session.instance.login(_id.text, _pw.text, widget.requiredRole));
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _google(String token) async {
    final pending = await Session.instance.googleLogin(token, widget.requiredRole);
    if (pending != null && mounted && widget.googleRegisterBuilder != null) {
      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => widget.googleRegisterBuilder!(token, pending)));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          // شريط الهوية + اللوجو
          Container(
            decoration: const BoxDecoration(gradient: Brand.band),
            padding: EdgeInsets.fromLTRB(24, MediaQuery.of(context).padding.top + 36, 24, 56),
            child: Column(children: [
              // ضغطة طويلة على اللوجو بتفتح إعدادات السيرفر (مخفية عن المستخدم العادي)
              GestureDetector(
                onLongPress: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ServerSettingsScreen())),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 14),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), boxShadow: Brand.level2),
                  child: const BrandLogo(height: 46),
                ),
              ),
              const SizedBox(height: 18),
              Text(widget.title, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w600)),
            ]),
          ),
          Transform.translate(
            offset: const Offset(0, -28),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Container(
                  margin: const EdgeInsets.symmetric(horizontal: 16),
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: Brand.hairline), boxShadow: Brand.level2),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    const Text('تسجيل الدخول', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _id,
                      keyboardType: widget.identifierKeyboard,
                      textDirection: TextDirection.ltr,
                      decoration: InputDecoration(labelText: widget.identifierLabel, prefixIcon: Icon(widget.icon, color: Brand.inkMute)),
                    ),
                    const SizedBox(height: 14),
                    TextField(
                      controller: _pw,
                      obscureText: _hide,
                      textDirection: TextDirection.ltr,
                      onSubmitted: (_) => _submit(),
                      decoration: InputDecoration(
                        labelText: 'كلمة السر',
                        prefixIcon: const Icon(Icons.lock_outline, color: Brand.inkMute),
                        suffixIcon: IconButton(icon: Icon(_hide ? Icons.visibility : Icons.visibility_off), onPressed: () => setState(() => _hide = !_hide)),
                      ),
                    ),
                    const SizedBox(height: 22),
                    FilledButton(
                      onPressed: _busy ? null : _submit,
                      child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Text('دخول'),
                    ),
                    if (widget.googleRegisterBuilder != null)
                      GoogleButton(
                        onToken: _google,
                        header: const Padding(
                          padding: EdgeInsets.symmetric(vertical: 14),
                          child: Row(children: [
                            Expanded(child: Divider()),
                            Padding(padding: EdgeInsets.symmetric(horizontal: 10), child: Text('أو', style: TextStyle(color: Brand.inkMute))),
                            Expanded(child: Divider()),
                          ]),
                        ),
                      ),
                    if (widget.registerBuilder != null) ...[
                      const SizedBox(height: 10),
                      OutlinedButton(
                        onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: widget.registerBuilder!)),
                        child: const Text('عميل جديد؟ إنشاء حساب'),
                      ),
                    ],
                  ]),
                ),
              ),
            ),
          ),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }
}
