import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import 'api.dart';
import 'session.dart';

/// إعدادات Firebase بتتحدد وقت البناء:
///   --dart-define=FIREBASE_API_KEY=... --dart-define=FIREBASE_APP_ID=...
///   --dart-define=FIREBASE_SENDER_ID=... --dart-define=FIREBASE_PROJECT_ID=...
/// (القيم دي موجودة في ملف google-services.json من Firebase Console)
const _fbApiKey = String.fromEnvironment('FIREBASE_API_KEY');
const _fbAppId = String.fromEnvironment('FIREBASE_APP_ID');
const _fbSenderId = String.fromEnvironment('FIREBASE_SENDER_ID');
const _fbProjectId = String.fromEnvironment('FIREBASE_PROJECT_ID');

/// إشعارات Push عن طريق Firebase. لو التطبيق اتبنى من غير إعدادات Firebase،
/// الـ Push مش هيشتغل والتطبيق بيكمل عادي (الإشعارات بتظهر جوه التطبيق).
class Push {
  Push._();
  static final Push instance = Push._();

  bool available = false;
  bool configured = _fbApiKey != '' && _fbAppId != '';
  String? _token;
  String? initError;
  String? lastError;

  /// بيتنادى لما المستخدم يضغط على إشعار (type, id)
  void Function(Map<String, dynamic> data)? onOpen;

  /// بيتنادى لما يوصل إشعار والتطبيق مفتوح
  void Function(String title, String body, Map<String, dynamic> data)? onForeground;

  Future<void> init() async {
    // نسخة المتصفح: الإشعارات بتظهر جوه التطبيق بس (Push على المتصفح محتاج إعدادات Firebase Web)
    if (kIsWeb) return;
    if (_fbApiKey.isEmpty || _fbAppId.isEmpty || _fbSenderId.isEmpty || _fbProjectId.isEmpty) {
      debugPrint('إعدادات Firebase غير موجودة: Push غير مفعّل');
      return;
    }
    try {
      await Firebase.initializeApp(
        options: const FirebaseOptions(apiKey: _fbApiKey, appId: _fbAppId, messagingSenderId: _fbSenderId, projectId: _fbProjectId),
      );
      available = true;
    } catch (e) {
      initError = '$e';
      debugPrint('Firebase غير مفعّل: $e');
      return;
    }
    FirebaseMessaging.onMessage.listen((m) {
      onForeground?.call(m.notification?.title ?? '', m.notification?.body ?? '', m.data);
    });
    FirebaseMessaging.onMessageOpenedApp.listen((m) => onOpen?.call(m.data));
    // ملحوظة: بنستخدم توكن التسجيل الكلاسيكي (getToken/onTokenRefresh) لأنه اللي
    // الـ Backend بيبعت عليه عن طريق firebase-admin. الطريقة الجديدة (register/onRegistered)
    // بترجع Installation ID ومحتاجة طريقة إرسال مختلفة على السيرفر.
    // ignore: deprecated_member_use
    FirebaseMessaging.instance.onTokenRefresh.listen((t) {
      if (Session.instance.loggedIn) _register(t);
    });
    Session.instance.onLogout = unregister;
  }

  /// بعد تسجيل الدخول: طلب الإذن وتسجيل توكن الجهاز على السيرفر
  Future<void> registerDevice() async {
    if (!available) return;
    try {
      await FirebaseMessaging.instance.requestPermission();
      // ignore: deprecated_member_use
      final t = await FirebaseMessaging.instance.getToken();
      if (t != null) await _register(t);
      final initial = await FirebaseMessaging.instance.getInitialMessage();
      if (initial != null) onOpen?.call(initial.data);
    } catch (e) {
      lastError = '$e';
      debugPrint('تعذّر تسجيل الإشعارات: $e');
    }
  }

  Future<void> _register(String t) async {
    _token = t;
    try {
      await Api.instance.post('/notifications/device-token', {'token': t});
    } catch (e) {
      lastError = 'تسجيل الجهاز على السيرفر: $e';
    }
  }

  /// فحص كل مراحل الإشعارات خطوة بخطوة (من شاشة حسابي)
  Future<List<(bool, String)>> diagnose() async {
    final out = <(bool, String)>[];
    if (!configured) {
      out.add((false, 'التطبيق متبني من غير إعدادات Firebase'));
      return out;
    }
    if (!available) {
      out.add((false, 'Firebase مش راضي يشتغل: ${initError ?? 'غير معروف'}'));
      return out;
    }
    out.add((true, 'Firebase شغال في التطبيق'));
    try {
      final s = await FirebaseMessaging.instance.requestPermission();
      final ok = s.authorizationStatus == AuthorizationStatus.authorized || s.authorizationStatus == AuthorizationStatus.provisional;
      out.add((ok, ok ? 'إذن الإشعارات: مسموح' : 'إذن الإشعارات: مرفوض. فعّله من إعدادات الموبايل ← التطبيقات ← التطبيق ده ← الإشعارات'));
    } catch (e) {
      out.add((false, 'طلب إذن الإشعارات: $e'));
    }
    String? t;
    try {
      // ignore: deprecated_member_use
      t = await FirebaseMessaging.instance.getToken();
      out.add((t != null, t != null ? 'الجهاز اتسجّل في Firebase' : 'Firebase مرجّعش رمز للجهاز'));
    } catch (e) {
      out.add((false, 'Firebase مرجّعش رمز للجهاز: $e'));
      return out;
    }
    if (t == null) return out;
    try {
      _token = t;
      await Api.instance.post('/notifications/device-token', {'token': t});
      out.add((true, 'الجهاز اتسجّل على السيرفر'));
    } catch (e) {
      out.add((false, 'تسجيل الجهاز على السيرفر: $e'));
      return out;
    }
    try {
      final r = await Api.instance.post('/notifications/test') as Map;
      if (r['firebase'] != true) {
        out.add((false, 'Firebase مش مفعّل على السيرفر'));
      } else if ((r['success'] ?? 0) > 0) {
        out.add((true, 'السيرفر بعت إشعار تجريبي (مشروع ${r['projectId']}). لو موصلش خلال ثواني، المشكلة من إعدادات البطارية في الموبايل'));
      } else {
        final errs = (r['errors'] as Map?)?.keys.join('\n') ?? '';
        out.add((false, 'السيرفر فشل يبعت (مشروع ${r['projectId']}):\n$errs'));
      }
    } catch (e) {
      out.add((false, 'الإشعار التجريبي: $e'));
    }
    return out;
  }

  Future<void> unregister() async {
    final t = _token;
    if (t == null) return;
    try {
      await Api.instance.delete('/notifications/device-token/${Uri.encodeComponent(t)}');
    } catch (_) {}
    _token = null;
  }
}
