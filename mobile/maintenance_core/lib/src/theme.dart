import 'dart:ui' show PointerDeviceKind;

import 'package:material_ui/material_ui.dart';

/// ألوان wecan (نفس القيم اللي في DESIGN.md في أول الريبو)
class Brand {
  static const brand = Color(0xFF0B9EDA); // أزرق اللوجو: للتمييز مش للكتابة على الأبيض
  static const primary = Color(0xFF0A7FB5); // الأزرار والروابط
  static const primaryDeep = Color(0xFF086896);
  static const sky = Color(0xFF66BEE0);
  static const mist = Color(0xFF9BCCE2);
  static const ice = Color(0xFFE6F4FB);
  static const ink = Color(0xFF0D253D);
  static const inkSecondary = Color(0xFF273951);
  static const inkMute = Color(0xFF64748D);
  static const canvasSoft = Color(0xFFF6F9FC);
  static const hairline = Color(0xFFE3E8EE);
  static const hairlineInput = Color(0xFFA8C3DE);
  static const success = Color(0xFF15803D);
  static const warning = Color(0xFFB45309);
  static const danger = Color(0xFFC81E4B);
  static const progress = Color(0xFF6D28D9);

  static const fontFamily = 'packages/maintenance_core/IBMPlexSansArabic';
  static const logo = 'packages/maintenance_core/assets/logo.png';
  static const logoMark = 'packages/maintenance_core/assets/logo_mark.png';

  /// تدرّج الهوية: شاشة الدخول والهيدر بس
  static const band = LinearGradient(
    begin: Alignment.topRight,
    end: Alignment.bottomLeft,
    colors: [ink, primary, sky],
    stops: [0, 0.55, 1],
  );

  static List<BoxShadow> get level1 => const [BoxShadow(color: Color(0x14003770), blurRadius: 3, offset: Offset(0, 1))];
  static List<BoxShadow> get level2 => const [
        BoxShadow(color: Color(0x14003770), blurRadius: 24, offset: Offset(0, 8)),
        BoxShadow(color: Color(0x0A003770), blurRadius: 6, offset: Offset(0, 2)),
      ];
}

/// الثيم الموحد للتطبيقين. [accent] بيميّز كل تطبيق في الأيقونات النشطة بس.
ThemeData buildTheme([Color accent = Brand.primary]) {
  final scheme = ColorScheme.fromSeed(seedColor: Brand.primary).copyWith(
    primary: Brand.primary,
    onPrimary: Colors.white,
    primaryContainer: Brand.ice,
    onPrimaryContainer: Brand.ink,
    secondary: accent,
    surface: Colors.white,
    onSurface: Brand.ink,
    error: Brand.danger,
    outline: Brand.hairlineInput,
    outlineVariant: Brand.hairline,
  );
  final pill = RoundedRectangleBorder(borderRadius: BorderRadius.circular(999));
  const text = TextStyle(fontFamily: Brand.fontFamily, color: Brand.ink);
  return ThemeData(
    colorScheme: scheme,
    fontFamily: Brand.fontFamily,
    scaffoldBackgroundColor: Brand.canvasSoft,
    textTheme: const TextTheme(
      headlineSmall: TextStyle(fontWeight: FontWeight.w600, fontSize: 22),
      titleLarge: TextStyle(fontWeight: FontWeight.w600, fontSize: 18),
      titleMedium: TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
      bodyLarge: TextStyle(fontSize: 15, height: 1.6),
      bodyMedium: TextStyle(fontSize: 14, height: 1.5),
      bodySmall: TextStyle(fontSize: 12, color: Brand.inkMute),
    ).apply(fontFamily: Brand.fontFamily, bodyColor: Brand.ink, displayColor: Brand.ink),
    appBarTheme: AppBarTheme(
      backgroundColor: Brand.ink,
      foregroundColor: Colors.white,
      centerTitle: false,
      elevation: 0,
      titleTextStyle: text.copyWith(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w600),
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      color: Colors.white,
      margin: EdgeInsets.zero,
      shadowColor: const Color(0x14003770),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: const BorderSide(color: Brand.hairline)),
    ),
    dividerTheme: const DividerThemeData(color: Brand.hairline, space: 1),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      labelStyle: const TextStyle(color: Brand.inkMute),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: Brand.hairlineInput)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: Brand.hairlineInput)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: Brand.primary, width: 1.6)),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: Brand.primary,
        minimumSize: const Size(0, 48),
        shape: pill,
        textStyle: const TextStyle(fontFamily: Brand.fontFamily, fontWeight: FontWeight.w600, fontSize: 15),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: Brand.ink,
        minimumSize: const Size(0, 48),
        shape: pill,
        side: const BorderSide(color: Brand.hairline),
        textStyle: const TextStyle(fontFamily: Brand.fontFamily, fontWeight: FontWeight.w500),
      ),
    ),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: Brand.primary, shape: pill)),
    floatingActionButtonTheme: FloatingActionButtonThemeData(
      backgroundColor: Brand.primary,
      foregroundColor: Colors.white,
      shape: pill,
      elevation: 2,
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Colors.white,
      indicatorColor: Brand.ice,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      labelTextStyle: WidgetStateProperty.resolveWith((s) => TextStyle(
            fontFamily: Brand.fontFamily,
            fontSize: 12,
            fontWeight: s.contains(WidgetState.selected) ? FontWeight.w600 : FontWeight.w400,
            color: s.contains(WidgetState.selected) ? Brand.ink : Brand.inkMute,
          )),
      iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(color: s.contains(WidgetState.selected) ? Brand.primary : Brand.inkMute)),
    ),
    tabBarTheme: const TabBarThemeData(
      labelColor: Colors.white,
      unselectedLabelColor: Colors.white70,
      indicatorColor: Brand.brand,
      dividerColor: Colors.transparent,
    ),
    segmentedButtonTheme: SegmentedButtonThemeData(
      style: SegmentedButton.styleFrom(
        selectedBackgroundColor: Brand.ice,
        selectedForegroundColor: Brand.primary,
        side: const BorderSide(color: Brand.hairline),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: Brand.ink,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
  );
}

const appLocale = Locale('ar');

/// اللوجو الكامل (wecan your tech window)
class BrandLogo extends StatelessWidget {
  const BrandLogo({super.key, this.height = 44});
  final double height;
  @override
  Widget build(BuildContext context) => Image.asset(Brand.logo, height: height, fit: BoxFit.contain);
}

/// السكرول على الكمبيوتر: Flutter افتراضياً مبيسكرولش بسحب الماوس ولا بإصبعين على التاتش باد.
/// ده بيخلي السحب شغال بكل الأجهزة، وعجلة الماوس وشريط السكرول شغالين زي ما هم.
class AppScrollBehavior extends MaterialScrollBehavior {
  const AppScrollBehavior();
  @override
  Set<PointerDeviceKind> get dragDevices => const {
        PointerDeviceKind.touch,
        PointerDeviceKind.mouse,
        PointerDeviceKind.trackpad,
        PointerDeviceKind.stylus,
        PointerDeviceKind.invertedStylus,
        PointerDeviceKind.unknown,
      };
}
