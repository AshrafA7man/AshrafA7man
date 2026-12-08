import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'home.dart';
import 'machine_detail.dart';
import 'register.dart';
import 'request_detail.dart';
import 'workshop.dart';

final navigatorKey = GlobalKey<NavigatorState>();
final messengerKey = GlobalKey<ScaffoldMessengerState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Api.instance.init();
  await Push.instance.init();
  Push.instance.onOpen = (data) => openFromNotification(navigatorKey.currentContext, data);
  Push.instance.onForeground = (title, body, data) => messengerKey.currentState?.showSnackBar(SnackBar(
        content: Text('$title\n$body'),
        action: SnackBarAction(label: 'عرض', onPressed: () => openFromNotification(navigatorKey.currentContext, data)),
      ));
  Session.instance.restore('CUSTOMER');
  runApp(const CustomerApp());
  AppUpdate.instance.start(navigatorKey, app: 'customer_app');
}

void openFromNotification(BuildContext? context, Map<String, dynamic> data) {
  if (context == null) return;
  final id = int.tryParse(data['id']?.toString() ?? '');
  if (id == null) return;
  final Widget? page = switch (data['type']) {
    'ticket' => RequestDetailScreen(id: id),
    'invoice' => InvoiceDetailScreen(id: id),
    'machine' => MachineDetailScreen(id: id),
    'workshop' => WorkshopDetailScreen(id: id),
    _ => null,
  };
  if (page != null) Navigator.of(context).push(MaterialPageRoute(builder: (_) => page));
}

class CustomerApp extends StatelessWidget {
  const CustomerApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'wecan - خدمة العملاء',
      debugShowCheckedModeBanner: false,
      navigatorKey: navigatorKey,
      scaffoldMessengerKey: messengerKey,
      theme: buildTheme(),
      scrollBehavior: const AppScrollBehavior(),
      locale: appLocale,
      supportedLocales: const [appLocale],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      home: ListenableBuilder(
        listenable: Session.instance,
        builder: (context, _) {
          final s = Session.instance;
          if (!s.ready) return const Scaffold(body: Center(child: CircularProgressIndicator()));
          if (!s.loggedIn) {
            return LoginScreen(
              title: 'صيانة الطابعات وماكينات التصوير',
              icon: Icons.phone_iphone,
              requiredRole: 'CUSTOMER',
              identifierLabel: 'رقم التليفون',
              identifierKeyboard: TextInputType.phone,
              registerBuilder: (_) => const RegisterScreen(),
              googleRegisterBuilder: (token, google) => RegisterScreen(googleIdToken: token, google: google),
            );
          }
          return const _OfferGoogle(child: HomeShell());
        },
      ),
    );
  }
}

/// أول مرة العميل يدخل بكلمة السر: اقتراح ربط حساب جوجل (مرة واحدة)
class _OfferGoogle extends StatefulWidget {
  const _OfferGoogle({required this.child});
  final Widget child;
  @override
  State<_OfferGoogle> createState() => _OfferGoogleState();
}

class _OfferGoogleState extends State<_OfferGoogle> {
  @override
  void initState() {
    super.initState();
    Future.delayed(const Duration(seconds: 2), () {
      final ctx = navigatorKey.currentContext;
      if (mounted && ctx != null) offerGoogleLink(ctx);
    });
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
