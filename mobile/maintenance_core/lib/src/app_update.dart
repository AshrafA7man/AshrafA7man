import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import 'update/abi_stub.dart' if (dart.library.ffi) 'update/abi_io.dart';

/// تحديث تلقائي لنسخة الأندرويد اللي متسطبة من ملف APK (مش من جوجل بلاي).
///
/// كل بناء على GitHub بيرفع ملف version.json جنب ملفات الـ APK. التطبيق بيقارن
/// رقم البناء بتاعه (APP_BUILD) بالرقم اللي في الملف، ولو فيه أحدث بيعرض رسالة
/// تحديث بتنزّل الملف الجديد. بيشتغل بس لو اتبنى بـ SELF_UPDATE=true، فنسخة
/// جوجل بلاي (من غيره) مش هتعمل كده.
///
/// لو الملف فيه minBuild أكبر من نسخة التطبيق، الرسالة بتبقى إجبارية: من غير
/// "بعدين" ومتتقفلش، والتطبيق مبيشتغلش لحد ما يتحدّث.
class AppUpdate {
  AppUpdate._();
  static final instance = AppUpdate._();

  static const enabled = bool.fromEnvironment('SELF_UPDATE');
  static const currentBuild = int.fromEnvironment('APP_BUILD');
  static const releaseUrl = String.fromEnvironment(
    'UPDATE_URL',
    defaultValue: 'https://github.com/AshrafA7man/AshrafA7man/releases/download/apps',
  );

  GlobalKey<NavigatorState>? _navigator;
  late String _app;
  DateTime? _lastCheck;
  bool _dialogOpen = false;
  int? _dismissedBuild;
  bool _required = false;
  _Lifecycle? _observer;

  /// يتنادى مرة واحدة من main بعد runApp.
  void start(GlobalKey<NavigatorState> navigator, {required String app}) {
    if (!enabled || currentBuild <= 0 || !isAndroidDevice || _observer != null) return;
    _navigator = navigator;
    _app = app;
    _observer = _Lifecycle(() => check());
    WidgetsBinding.instance.addObserver(_observer!);
    Future.delayed(const Duration(seconds: 3), check);
  }

  /// بيشتغل بس في نسخة الـ APK (مش المتصفح ولا جوجل بلاي).
  bool get canCheck => enabled && currentBuild > 0 && isAndroidDevice;

  /// بيرجّع رقم آخر نسخة منشورة، أو null لو مقدرش يوصل.
  Future<int?> check({bool force = false}) async {
    if (_dialogOpen) return null;
    final now = DateTime.now();
    // لو فيه تحديث إجباري بنشيك كل مرة التطبيق يرجع (عشان ميتفتحش من غير تحديث)
    if (!force && !_required && _lastCheck != null && now.difference(_lastCheck!) < const Duration(minutes: 30)) {
      return null;
    }
    _lastCheck = now;
    try {
      final res = await http
          .get(Uri.parse('$releaseUrl/version.json?t=${now.millisecondsSinceEpoch}'))
          .timeout(const Duration(seconds: 15));
      if (res.statusCode != 200) return null;
      final data = jsonDecode(utf8.decode(res.bodyBytes));
      final latest = int.tryParse('${data['build']}') ?? 0;
      final minBuild = int.tryParse('${data['minBuild']}') ?? 0;
      if (latest <= currentBuild) return latest;
      final required = minBuild > currentBuild;
      if (!force && !required && _dismissedBuild == latest) return latest;
      final notes = (data['notes'] ?? '').toString();
      _show(latest, notes, required: required);
      return latest;
    } catch (_) {
      // مفيش نت أو GitHub مش متاح: نجرب المرة الجاية
      return null;
    }
  }

  void _download() {
    final file = isArm32 ? '$_app-arm32.apk' : '$_app.apk';
    launchUrl(Uri.parse('$releaseUrl/$file'), mode: LaunchMode.externalApplication);
  }

  void _show(int latest, String notes, {bool required = false}) {
    final context = _navigator?.currentContext;
    if (context == null) return;
    _dialogOpen = true;
    _required = required;
    showDialog<void>(
      context: context,
      barrierDismissible: !required,
      builder: (ctx) => PopScope(
        canPop: !required,
        child: AlertDialog(
          icon: Icon(required ? Icons.system_security_update_warning : Icons.system_update, size: 36),
          title: Text(required ? 'لازم تحدّث التطبيق' : 'فيه نسخة جديدة من التطبيق'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (required) ...[
                const Text(
                  'النسخة اللي معاك قديمة ومبقتش شغالة. نزّل النسخة الجديدة عشان تكمل.',
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 8),
              ],
              const Text(
                'دوس "تحديث" هيتنزّل ملف التطبيق الجديد، وبعد ما يخلص افتحه واختار "تحديث" أو "تثبيت". بياناتك مش هتتمسح.',
              ),
              if (notes.isNotEmpty) ...[
                const SizedBox(height: 10),
                Text(notes, style: Theme.of(ctx).textTheme.bodySmall),
              ],
            ],
          ),
          actions: [
            if (!required)
              TextButton(
                onPressed: () {
                  _dismissedBuild = latest;
                  Navigator.pop(ctx);
                },
                child: const Text('بعدين'),
              ),
            FilledButton.icon(
              onPressed: () {
                // في الإجباري الرسالة بتفضل مفتوحة لحد ما النسخة الجديدة تتسطب
                if (!required) Navigator.pop(ctx);
                _download();
              },
              icon: const Icon(Icons.download),
              label: const Text('تحديث'),
            ),
          ],
        ),
      ),
    ).whenComplete(() => _dialogOpen = false);
  }
}

class _Lifecycle extends WidgetsBindingObserver {
  _Lifecycle(this.onResume);
  final VoidCallback onResume;

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) onResume();
  }
}
