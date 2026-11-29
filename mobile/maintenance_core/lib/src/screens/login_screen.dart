import 'package:material_ui/material_ui.dart';

import '../session.dart';
import '../widgets.dart';
import 'server_settings_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({
    super.key,
    required this.title,
    required this.requiredRole,
    required this.identifierLabel,
    this.identifierKeyboard = TextInputType.text,
    this.icon = Icons.print,
    this.registerBuilder,
  });

  final String title;
  final String requiredRole;
  final String identifierLabel;
  final TextInputType identifierKeyboard;
  final IconData icon;

  /// شاشة إنشاء حساب (للعميل بس)
  final WidgetBuilder? registerBuilder;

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

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                CircleAvatar(radius: 40, backgroundColor: scheme.primaryContainer, child: Icon(widget.icon, size: 40, color: scheme.primary)),
                const SizedBox(height: 16),
                Text(widget.title, textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold)),
                const SizedBox(height: 32),
                TextField(
                  controller: _id,
                  keyboardType: widget.identifierKeyboard,
                  textDirection: TextDirection.ltr,
                  decoration: InputDecoration(labelText: widget.identifierLabel, prefixIcon: const Icon(Icons.person_outline)),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: _pw,
                  obscureText: _hide,
                  textDirection: TextDirection.ltr,
                  onSubmitted: (_) => _submit(),
                  decoration: InputDecoration(
                    labelText: 'كلمة السر',
                    prefixIcon: const Icon(Icons.lock_outline),
                    suffixIcon: IconButton(icon: Icon(_hide ? Icons.visibility : Icons.visibility_off), onPressed: () => setState(() => _hide = !_hide)),
                  ),
                ),
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: _busy ? null : _submit,
                  child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Text('دخول'),
                ),
                if (widget.registerBuilder != null) ...[
                  const SizedBox(height: 12),
                  OutlinedButton(
                    onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: widget.registerBuilder!)),
                    child: const Text('عميل جديد؟ إنشاء حساب'),
                  ),
                ],
                const SizedBox(height: 24),
                TextButton.icon(
                  onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ServerSettingsScreen())),
                  icon: const Icon(Icons.settings, size: 18),
                  label: const Text('إعدادات السيرفر'),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
