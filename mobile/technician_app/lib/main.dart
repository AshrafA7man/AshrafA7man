import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'home.dart';
import 'supervisor/home.dart';
import 'supervisor/team.dart';
import 'supervisor/warehouse.dart';
import 'supervisor/tickets.dart';
import 'supervisor/workshop.dart';
import 'ticket_detail.dart';
import 'workshop.dart';

final navigatorKey = GlobalKey<NavigatorState>();
final messengerKey = GlobalKey<ScaffoldMessengerState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Api.instance.init();
  await Push.instance.init();
  Push.instance.onOpen = (data) => openFromNotification(navigatorKey.currentContext, data);
  Push.instance.onForeground = (title, body, data) {
    if (data['type'] == 'location') Session.instance.refresh().catchError((_) {});
    messengerKey.currentState?.showSnackBar(SnackBar(
        content: Text('$title\n$body'),
        action: SnackBarAction(label: 'عرض', onPressed: () => openFromNotification(navigatorKey.currentContext, data)),
      ));
  };
  Session.instance.restore('TECHNICIAN,SUPERVISOR');
  runApp(const TechnicianApp());
  AppUpdate.instance.start(navigatorKey, app: 'technician_app');
}

/// فتح الشاشة المرتبطة بالإشعار
void openFromNotification(BuildContext? context, Map<String, dynamic> data) {
  if (context == null) return;
  final id = int.tryParse(data['id']?.toString() ?? '');
  if (Session.instance.isSupervisor) {
    final Widget? page = switch (data['type']) {
      'ticket' when id != null => SupTicketScreen(id: id),
      'workshop' when id != null => SupWorkshopOrderScreen(id: id),
      'technician' when id != null => TeamMemberScreen(id: id, name: 'الفني'),
      'stock' => const WarehouseScreen(),
      _ => null,
    };
    if (page != null) Navigator.of(context).push(MaterialPageRoute(builder: (_) => page));
    return;
  }
  if (data['type'] == 'ticket' && id != null) {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => TicketDetailScreen(id: id)));
  } else if (data['type'] == 'workshop' && id != null) {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => WorkshopOrderScreen(id: id)));
  } else if (data['type'] == 'invoice' && id != null) {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => InvoiceDetailScreen(id: id, canCollect: true)));
  }
}

class TechnicianApp extends StatelessWidget {
  const TechnicianApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'wecan - الفني',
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
            return const LoginScreen(
              title: 'تطبيق فني الصيانة',
              requiredRole: 'TECHNICIAN,SUPERVISOR',
              identifierLabel: 'الإيميل',
              identifierKeyboard: TextInputType.emailAddress,
              icon: Icons.alternate_email,
            );
          }
          if (s.mustChangePassword) return const ChangePasswordScreen(forced: true);
          return s.isSupervisor ? const SupervisorShell() : const HomeShell();
        },
      ),
    );
  }
}
