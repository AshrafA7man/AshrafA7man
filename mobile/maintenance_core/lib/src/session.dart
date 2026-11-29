import 'dart:async';

import 'package:flutter/foundation.dart';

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

  /// [requiredRole]: التطبيق بيقبل دور واحد بس (CUSTOMER أو TECHNICIAN)
  Future<void> restore(String requiredRole) async {
    _sub ??= _api.onUnauthorized.listen((_) => logout());
    if (_api.token != null) {
      try {
        final me = await _api.get('/auth/me') as Json;
        if (me['role'] == requiredRole) user = me;
      } on ApiException catch (e) {
        if (e.status == 401) await _api.setToken(null);
      } catch (_) {}
    }
    ready = true;
    notifyListeners();
  }

  Future<void> login(String identifier, String password, String requiredRole) async {
    final res = await _api.post('/auth/login', {'identifier': identifier.trim(), 'password': password}) as Json;
    final u = Map<String, dynamic>.from(res['user'] as Map);
    if (u['role'] != requiredRole) {
      throw ApiException(403, requiredRole == 'TECHNICIAN' ? 'التطبيق ده للفنيين بس' : 'التطبيق ده للعملاء بس');
    }
    await _api.setToken(res['token'] as String);
    user = u;
    notifyListeners();
  }

  /// تسجيل عميل جديد
  Future<void> register(Json body) async {
    final res = await _api.post('/auth/register', body) as Json;
    await _api.setToken(res['token'] as String);
    user = Map<String, dynamic>.from(res['user'] as Map);
    notifyListeners();
  }

  Future<void> refresh() async {
    user = await _api.get('/auth/me') as Json;
    notifyListeners();
  }

  Future<void> logout() async {
    onLogout?.call();
    await _api.setToken(null);
    user = null;
    notifyListeners();
  }

  /// بيتنادى قبل الخروج (مثلاً لحذف توكن الإشعارات)
  Future<void> Function()? onLogout;
}
