import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'home.dart';
import 'machine_detail.dart';
import 'register.dart';
import 'request_detail.dart';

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
}

void openFromNotification(BuildContext? context, Map<String, dynamic> data) {
  if (context == null) return;
  final id = int.tryParse(data['id']?.toString() ?? '');
  if (id == null) return;
  final Widget? page = switch (data['type']) {
    'ticket' => RequestDetailScreen(id: id),
    'invoice' => InvoiceDetailScreen(id: id),
    'machine' => MachineDetailScreen(id: id),
    _ => null,
  };
  if (page != null) Navigator.of(context).push(MaterialPageRoute(builder: (_) => page));
}

class CustomerApp extends StatelessWidget {
  const CustomerApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'خدمة العملاء - الصيانة',
      debugShowCheckedModeBanner: false,
      navigatorKey: navigatorKey,
      scaffoldMessengerKey: messengerKey,
      theme: buildTheme(const Color(0xFF1D4ED8)),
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
              requiredRole: 'CUSTOMER',
              identifierLabel: 'رقم التليفون',
              identifierKeyboard: TextInputType.phone,
              icon: Icons.print,
              registerBuilder: (_) => const RegisterScreen(),
            );
          }
          return const HomeShell();
        },
      ),
    );
  }
}
