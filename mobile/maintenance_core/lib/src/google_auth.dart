import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:google_sign_in/google_sign_in.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'session.dart';
import 'theme.dart';
import 'widgets.dart';
import 'google/button_stub.dart' if (dart.library.js_interop) 'google/button_web.dart';

/// الدخول بحساب جوجل. رقم تعريف العميل (Client ID) بييجي من السيرفر،
/// فلو اتغير مش محتاجين نبني التطبيق من تاني.
class GoogleAuth {
  GoogleAuth._();
  static final instance = GoogleAuth._();

  Future<bool>? _init;
  final _tokens = StreamController<String>.broadcast();

  /// على المتصفح: كل دخول بزرار جوجل بيوصل هنا
  Stream<String> get webTokens => _tokens.stream;

  Future<bool> get ready => _init ??= _setup();

  Future<bool> _setup() async {
    try {
      final cfg = await Api.instance.get('/auth/google/config') as Json;
      final id = cfg['clientId']?.toString() ?? '';
      if (cfg['enabled'] != true || id.isEmpty) return false;
      final g = GoogleSignIn.instance;
      await g.initialize(clientId: kIsWeb ? id : null, serverClientId: kIsWeb ? null : id);
      g.authenticationEvents.listen((e) {
        if (e is GoogleSignInAuthenticationEventSignIn) {
          final t = e.user.authentication.idToken;
          if (t != null && kIsWeb) _tokens.add(t);
        }
      }, onError: (_) {});
      return true;
    } catch (_) {
      _init = null; // نجرب تاني المرة الجاية (مثلاً مكانش فيه نت)
      return false;
    }
  }

  /// على الموبايل: بيفتح اختيار حساب جوجل ويرجّع التوكن (null لو المستخدم لغى)
  Future<String?> signIn() async {
    try {
      final acc = await GoogleSignIn.instance.authenticate();
      final t = acc.authentication.idToken;
      if (t == null) throw ApiException(0, 'جوجل مرجّعتش بيانات الحساب، حاول تاني');
      return t;
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled) return null;
      throw ApiException(0, 'تعذّر الدخول بحساب جوجل (${e.code.name})');
    }
  }

  /// بنخرج من جوجل كمان عشان المرة الجاية يقدر يختار حساب تاني
  Future<void> signOut() async {
    if (_init == null) return;
    try {
      await GoogleSignIn.instance.signOut();
    } catch (_) {}
  }
}

/// زرار "المتابعة بحساب جوجل". مبيظهرش لو الخاصية مش متفعّلة على السيرفر.
class GoogleButton extends StatefulWidget {
  const GoogleButton({super.key, required this.onToken, this.label = 'المتابعة بحساب جوجل', this.header});
  final Future<void> Function(String idToken) onToken;
  final String label;

  /// بيظهر فوق الزرار بس لو الخاصية متفعّلة
  final Widget? header;

  @override
  State<GoogleButton> createState() => _GoogleButtonState();
}

class _GoogleButtonState extends State<GoogleButton> {
  StreamSubscription<String>? _sub;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    if (kIsWeb) _sub = GoogleAuth.instance.webTokens.listen(_handle);
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }

  Future<void> _handle(String token) async {
    if (_busy || !mounted) return;
    setState(() => _busy = true);
    await runAction(context, () => widget.onToken(token));
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _tap() async {
    String? token;
    final ok = await runAction(context, () async => token = await GoogleAuth.instance.signIn());
    if (ok && token != null) await _handle(token!);
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<bool>(
        future: GoogleAuth.instance.ready,
        builder: (context, snap) {
          if (snap.data != true) return const SizedBox.shrink();
          final Widget button = kIsWeb
              ? (_busy ? const Center(child: CircularProgressIndicator()) : webGoogleButton())
              : OutlinedButton.icon(
                  onPressed: _busy ? null : _tap,
                  icon: _busy
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Text('G', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: Color(0xFF4285F4))),
                  label: Text(widget.label),
                );
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
            if (widget.header != null) widget.header!,
            button,
          ]);
        },
      );
}

/// كارت ربط/فك حساب جوجل في صفحة "حسابي"
class GoogleLinkCard extends StatelessWidget {
  const GoogleLinkCard({super.key});

  @override
  Widget build(BuildContext context) {
    final u = Session.instance.user ?? {};
    final email = u.str('googleEmail');
    final linked = email.isNotEmpty || u['googleLinked'] == true;
    return FutureBuilder<bool>(
      future: GoogleAuth.instance.ready,
      builder: (context, snap) {
        if (snap.data != true) return const SizedBox.shrink();
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: SectionCard(title: 'حساب جوجل', children: [
            if (linked) ...[
              Row(children: [
                const Icon(Icons.verified_user, color: Colors.green),
                const SizedBox(width: 8),
                Expanded(child: Text(email.isEmpty ? 'حسابك مربوط بجوجل' : 'مربوط بـ $email', textDirection: email.isEmpty ? null : TextDirection.ltr)),
              ]),
              const SizedBox(height: 6),
              const Text('لو نسيت كلمة السر، ادخل بزرار "المتابعة بحساب جوجل".', style: TextStyle(color: Brand.inkMute, fontSize: 13)),
              if (u['hasPassword'] != false)
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: TextButton(
                    onPressed: () async {
                      if (!await confirmDialog(context, 'فك ربط جوجل', 'مش هتقدر تدخل بحساب جوجل بعد كده. متأكد؟', confirm: 'فك الربط')) return;
                      if (!context.mounted) return;
                      await runAction(context, () async {
                        await Api.instance.delete('/auth/google/link');
                        await GoogleAuth.instance.signOut();
                        await Session.instance.refresh();
                      }, success: 'اتفك الربط');
                    },
                    child: const Text('فك الربط', style: TextStyle(color: Colors.red)),
                  ),
                ),
            ] else ...[
              const Text('اربط حسابك بجوجل عشان لو نسيت كلمة السر تدخل بدوسة واحدة.', style: TextStyle(color: Brand.inkMute)),
              const SizedBox(height: 10),
              GoogleButton(
                label: 'ربط حساب جوجل',
                onToken: (t) async {
                  await Api.instance.post('/auth/google/link', {'idToken': t});
                  await Session.instance.refresh();
                  if (context.mounted) showMsg(context, 'تم ربط حساب جوجل');
                },
              ),
            ],
          ]),
        );
      },
    );
  }
}

/// بعد الدخول بكلمة السر: اقتراح ربط جوجل مرة واحدة على الجهاز
Future<void> offerGoogleLink(BuildContext context) async {
  final u = Session.instance.user;
  if (u == null || u.str('googleEmail').isNotEmpty) return;
  const key = 'google_link_offered';
  if (Api.instance.readLocal(key) != null) return;
  if (!await GoogleAuth.instance.ready || !context.mounted) return;
  await Api.instance.writeLocal(key, '1');
  if (!context.mounted) return;
  await showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      icon: const Icon(Icons.lock_person_outlined, size: 36),
      title: const Text('متخافش تنسى كلمة السر'),
      content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const Text('اربط حسابك بجوجل، ولو نسيت كلمة السر في يوم تدخل بدوسة واحدة.'),
        const SizedBox(height: 16),
        GoogleButton(
          label: 'ربط حساب جوجل',
          onToken: (t) async {
            await Api.instance.post('/auth/google/link', {'idToken': t});
            await Session.instance.refresh();
            if (ctx.mounted) Navigator.pop(ctx);
            if (context.mounted) showMsg(context, 'تم ربط حساب جوجل');
          },
        ),
      ]),
      actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('بعدين'))],
    ),
  );
}
