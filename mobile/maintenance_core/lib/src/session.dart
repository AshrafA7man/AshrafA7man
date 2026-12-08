import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart' show AppLifecycleListener;

import 'api.dart';

/// حالة تسجيل الدخول. التطبيق بيسمع للتغييرات ويعرض شاشة الدخول أو الرئيسية.
class Session extends ChangeNotifier {
  Session._();
  static final Session instance = Session._();

  Json? user;
  bool ready = false;
  StreamSubscription<void>? _sub;

  final _api = Api.instance;

  bool get loggedIn => user != null;
  String get role => user?['role']?.toString() ?? '';
  bool get mustChangePassword => user?['mustChangePassword'] == true;

  /// [requiredRole]: الأدوار اللي التطبيق بيقبلها، مفصولة بفاصلة (مثلاً TECHNICIAN,SUPERVISOR)
  static bool _allowed(Object? role, String requiredRole) => requiredRole.split(',').contains(role?.toString());

  bool get isSupervisor => role == 'SUPERVISOR';

  Future<void> restore(String requiredRole) async {
    _sub ??= _api.onUnauthorized.listen((_) => logout());
    if (_api.token != null) {
      try {
        final me = await _api.get('/auth/me') as Json;
        if (_allowed(me['role'], requiredRole)) {
          _setUser(me);
          _renew();
        }
      } on ApiException catch (e) {
        if (e.status == 401) await _api.setToken(null);
        // مفيش نت: نكمّل بآخر بيانات محفوظة عشان الفني يقدر يشتغل أوفلاين
        if (e.status == 0) user = _savedUser(requiredRole);
      } catch (_) {
        user = _savedUser(requiredRole);
      }
    }
    ready = true;
    notifyListeners();
  }

  Future<void> login(String identifier, String password, String requiredRole) async {
    final res = await _api.post('/auth/login', {'identifier': identifier.trim(), 'password': password}) as Json;
    final u = Map<String, dynamic>.from(res['user'] as Map);
    if (!_allowed(u['role'], requiredRole)) {
      throw ApiException(403, requiredRole.startsWith('TECHNICIAN') ? 'التطبيق ده للفنيين بس' : 'التطبيق ده للعملاء بس');
    }
    await _api.setToken(res['token'] as String);
    _setUser(u);
    notifyListeners();
  }

  /// تجديد الجلسة: توكن جديد بمدة كاملة كل ما التطبيق يتفتح أو يرجعله المستخدم
  /// (مرة كل 12 ساعة بالكتير)، فطول ما بيستخدمه مش هيتطلب منه كلمة السر.
  DateTime? _renewedAt;
  AppLifecycleListener? _lifecycle;
  Future<void> _renew() async {
    _lifecycle ??= AppLifecycleListener(onResume: () {
      if (loggedIn) _renew();
    });
    final now = DateTime.now();
    if (_renewedAt != null && now.difference(_renewedAt!) < const Duration(hours: 12)) return;
    _renewedAt = now;
    try {
      final res = await _api.post('/auth/refresh') as Json;
      final t = res['token'];
      if (t is String && loggedIn) await _api.setToken(t);
    } catch (_) {
      _renewedAt = null;
    }
  }

  /// الدخول بجوجل. بيرجع بيانات جوجل (الاسم والإيميل) لو الحساب لسه متسجلش،
  /// عشان التطبيق يكمّل التسجيل برقم التليفون.
  Future<Json?> googleLogin(String idToken, String requiredRole) async {
    final res = await _api.post('/auth/google', {'idToken': idToken}) as Json;
    if (res['needsRegistration'] == true) return res;
    final u = Map<String, dynamic>.from(res['user'] as Map);
    if (!_allowed(u['role'], requiredRole)) {
      throw ApiException(403, requiredRole.startsWith('TECHNICIAN') ? 'التطبيق ده للفنيين بس' : 'التطبيق ده للعملاء بس');
    }
    await _api.setToken(res['token'] as String);
    _renewedAt = DateTime.now();
    _setUser(u);
    notifyListeners();
    return null;
  }

  static const _userKey = 'session_user';
  void _setUser(Json u) {
    user = u;
    _api.writeLocal(_userKey, jsonEncode(u));
  }

  Json? _savedUser(String requiredRole) {
    final raw = _api.readLocal(_userKey);
    if (raw == null) return null;
    try {
      final u = Map<String, dynamic>.from(jsonDecode(raw) as Map);
      return _allowed(u['role'], requiredRole) ? u : null;
    } catch (_) {
      return null;
    }
  }

  /// تسجيل عميل جديد
  Future<void> register(Json body) async {
    final res = await _api.post('/auth/register', body) as Json;
    await _api.setToken(res['token'] as String);
    _setUser(Map<String, dynamic>.from(res['user'] as Map));
    notifyListeners();
  }

  Future<void> refresh() async {
    _setUser(await _api.get('/auth/me') as Json);
    notifyListeners();
  }

  Future<void> logout() async {
    onLogout?.call();
    _renewedAt = null;
    await _api.setToken(null);
    await _api.writeLocal(_userKey, null);
    await _api.clearCache();
    user = null;
    notifyListeners();
  }

  /// بيتنادى قبل الخروج (مثلاً لحذف توكن الإشعارات)
  Future<void> Function()? onLogout;
}
