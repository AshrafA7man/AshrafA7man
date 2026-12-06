import 'dart:async';

import 'package:geolocator/geolocator.dart';
import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

/// إرسال موقع الفني للإدارة كل دقيقة، بس لو المدير فعّل التتبع لهذا الفني
/// وطول ما التطبيق مفتوح. لو المدير قفله، السيرفر بيرد tracking=false فبنوقف.
class LocationReporter with WidgetsBindingObserver {
  LocationReporter._();
  static final LocationReporter instance = LocationReporter._();

  Timer? _timer;
  bool _started = false;

  /// حالة للعرض في الواجهة: null = مقفول، وإلا آخر وقت إرسال أو رسالة خطأ
  final status = ValueNotifier<String?>(null);
  bool get active => _timer != null;

  void init() {
    if (_started) return;
    _started = true;
    WidgetsBinding.instance.addObserver(this);
    Session.instance.addListener(_sync);
    _sync();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && Session.instance.loggedIn) {
      // ممكن المدير غيّر الإعداد وإحنا في الخلفية
      Session.instance.refresh().catchError((_) {});
    } else if (state == AppLifecycleState.paused) {
      _stop();
    }
  }

  void _sync() {
    final enabled = Session.instance.loggedIn && Session.instance.user?['trackLocation'] == true;
    if (enabled && _timer == null) {
      _send();
      _timer = Timer.periodic(const Duration(seconds: 60), (_) => _send());
    } else if (!enabled) {
      _stop();
    }
  }

  void _stop() {
    _timer?.cancel();
    _timer = null;
    status.value = null;
  }

  Future<void> _send() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) {
        status.value = 'شغّل الـ GPS عشان الإدارة تشوف موقعك';
        return;
      }
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        status.value = 'اسمح للتطبيق بالوصول للموقع من الإعدادات';
        return;
      }
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 20)),
      );
      final res = await Api.instance.post('/location', {'lat': pos.latitude, 'lng': pos.longitude, 'accuracy': pos.accuracy}) as Json;
      if (res['tracking'] != true) {
        _stop();
        await Session.instance.refresh();
        return;
      }
      final t = TimeOfDay.now();
      status.value = 'آخر إرسال ${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
    } catch (e) {
      status.value = 'تعذّر تحديد الموقع، هنحاول تاني';
    }
  }
}
