import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart' show XFile;
import 'package:shared_preferences/shared_preferences.dart';

typedef Json = Map<String, dynamic>;

class ApiException implements Exception {
  ApiException(this.status, this.message);
  final int status;
  final String message;
  @override
  String toString() => message;
}

/// الاتصال بالسيرفر. العنوان الافتراضي بيتحدد وقت البناء:
///   flutter build apk --dart-define=API_URL=https://example.com
/// ويقدر المستخدم يغيّره من شاشة "إعدادات السيرفر".
class Api {
  Api._();
  static final Api instance = Api._();

  /// سيرفر wecan (maintenance.wecanegypt.cloud). ممكن يتغيّر وقت البناء بـ --dart-define=API_URL=...
  static const _buildUrl = String.fromEnvironment('API_URL', defaultValue: 'https://maintenance.wecanegypt.cloud');

  /// نسخة المتصفح (PWA) بتكلم نفس السيرفر اللي فتحها
  static String get _defaultUrl => kIsWeb ? Uri.base.origin : _buildUrl;
  static const _urlKey = 'server_url';
  static const _tokenKey = 'auth_token';

  late SharedPreferences _prefs;
  String baseUrl = _defaultUrl;
  String? token;

  /// بيتنادى لما السيرفر يرفض التوكن (انتهى أو الحساب اتوقف)
  final _unauthorized = StreamController<void>.broadcast();
  Stream<void> get onUnauthorized => _unauthorized.stream;

  Future<void> init() async {
    _prefs = await SharedPreferences.getInstance();
    final saved = kIsWeb ? null : _prefs.getString(_urlKey);
    // عناوين قديمة (التجربة، الشبكة المحلية، المحاكي، دومين Hostinger المؤقت) بترجع للدومين الأساسي
    if (saved != null && RegExp(r'trycloudflare\.com|10\.0\.2\.2|localhost|127\.0\.0\.1|192\.168\.|:3000|srv1781090\.hstgr\.cloud').hasMatch(saved)) {
      await _prefs.remove(_urlKey);
      baseUrl = _defaultUrl;
    } else {
      baseUrl = saved ?? _defaultUrl;
    }
    token = _prefs.getString(_tokenKey);
  }

  String get defaultUrl => _defaultUrl;

  Future<void> setBaseUrl(String url) async {
    baseUrl = url.trim().replaceAll(RegExp(r'/+$'), '');
    await _prefs.setString(_urlKey, baseUrl);
  }

  Future<void> setToken(String? t) async {
    token = t;
    if (t == null) {
      await _prefs.remove(_tokenKey);
    } else {
      await _prefs.setString(_tokenKey, t);
    }
  }

  /// رابط كامل لصورة مرفوعة
  String fileUrl(String? path) {
    if (path == null || path.isEmpty) return '';
    return path.startsWith('http') ? path : '$baseUrl$path';
  }

  Uri _uri(String path, [Map<String, dynamic>? query]) {
    final q = <String, String>{};
    query?.forEach((k, v) {
      if (v != null && v.toString().isNotEmpty) q[k] = v.toString();
    });
    return Uri.parse('$baseUrl/api$path').replace(queryParameters: q.isEmpty ? null : q);
  }

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };

  Future<dynamic> get(String path, [Map<String, dynamic>? query]) =>
      _send(() => http.get(_uri(path, query), headers: _headers));

  Future<dynamic> post(String path, [Object? body]) =>
      _send(() => http.post(_uri(path), headers: _headers, body: jsonEncode(body ?? {})));

  Future<dynamic> patch(String path, [Object? body]) =>
      _send(() => http.patch(_uri(path), headers: _headers, body: jsonEncode(body ?? {})));

  Future<dynamic> put(String path, [Object? body]) =>
      _send(() => http.put(_uri(path), headers: _headers, body: jsonEncode(body ?? {})));

  /// GET بيحفظ آخر رد على الموبايل، ولو مفيش نت بيرجّع النسخة المحفوظة.
  /// [fromCache] بيبقى true لو آخر رد جه من النسخة المحفوظة.
  Future<dynamic> getCached(String path, [Map<String, dynamic>? query]) async {
    final u = _uri(path, query);
    final key = 'cache:${u.path}?${u.query}';
    try {
      final data = await get(path, query);
      await _prefs.setString(key, jsonEncode(data));
      return data;
    } on ApiException catch (e) {
      final saved = e.status == 0 ? _prefs.getString(key) : null;
      if (saved == null) rethrow;
      return jsonDecode(saved);
    }
  }

  /// تخزين بسيط على الموبايل (للبيانات اللي لازم تفضل من غير نت)
  String? readLocal(String key) => _prefs.getString(key);
  Future<void> writeLocal(String key, String? value) async {
    if (value == null) {
      await _prefs.remove(key);
    } else {
      await _prefs.setString(key, value);
    }
  }

  /// مسح البيانات المحفوظة (وقت الخروج)
  Future<void> clearCache() async {
    for (final k in _prefs.getKeys().where((k) => k.startsWith('cache:')).toList()) {
      await _prefs.remove(k);
    }
  }

  Future<dynamic> delete(String path) => _send(() => http.delete(_uri(path), headers: _headers));

  /// رفع صورة وبيرجع مسارها على السيرفر
  Future<String> upload(XFile file) async {
    final req = http.MultipartRequest('POST', _uri('/uploads'));
    final name = file.name.isNotEmpty ? file.name : file.path;
    final ext = name.split('.').last.toLowerCase();
    final mime = ext == 'png' ? 'png' : ext == 'webp' ? 'webp' : 'jpeg';
    // بالبايتس عشان تشتغل على الموبايل والمتصفح
    req.files.add(http.MultipartFile.fromBytes('file', await file.readAsBytes(),
        filename: 'image.${mime == 'jpeg' ? 'jpg' : mime}', contentType: http.MediaType('image', mime)));
    final res = await _send(() async => http.Response.fromStream(await req.send()));
    return (res as Json)['url'] as String;
  }

  Future<dynamic> _send(Future<http.Response> Function() fn) async {
    http.Response res;
    try {
      res = await fn().timeout(const Duration(seconds: 30));
    } on TimeoutException {
      throw ApiException(0, 'السيرفر مش بيرد، حاول تاني');
    } on http.ClientException {
      // انقطاع النت (على الموبايل والمتصفح) بيوصل هنا
      throw ApiException(0, 'مفيش اتصال بالسيرفر، اتأكد من الإنترنت');
    } on Exception {
      throw ApiException(0, 'تعذّر الاتصال بالسيرفر');
    }
    dynamic data;
    if (res.body.isNotEmpty) {
      try {
        data = jsonDecode(utf8.decode(res.bodyBytes));
      } catch (_) {
        data = null;
      }
    }
    if (res.statusCode == 401 && token != null) _unauthorized.add(null);
    if (res.statusCode >= 400) {
      final msg = data is Map ? data['message'] : null;
      throw ApiException(res.statusCode, msg is List ? msg.first.toString() : (msg?.toString() ?? 'حدث خطأ غير متوقع'));
    }
    return data;
  }
}

/// اختصارات لقراءة البيانات من JSON
extension JsonX on Json {
  String str(String k) => this[k]?.toString() ?? '';
  int intOf(String k) => (this[k] as num?)?.toInt() ?? 0;
  double numOf(String k) => double.tryParse(this[k]?.toString() ?? '') ?? 0;
  Json? obj(String k) => this[k] is Map ? Map<String, dynamic>.from(this[k] as Map) : null;
  List<Json> list(String k) => ((this[k] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
}

List<Json> asList(dynamic v) => ((v as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
