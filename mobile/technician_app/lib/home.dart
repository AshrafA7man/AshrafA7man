import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'cash.dart';
import 'dashboard.dart';
import 'location_reporter.dart';
import 'custody.dart';
import 'main.dart';
import 'offline.dart';
import 'tickets.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> with WidgetsBindingObserver {
  int _tab = 0;

  @override
  void initState() {
    super.initState();
    Push.instance.registerDevice();
    LocationReporter.instance.init();
    WidgetsBinding.instance.addObserver(this);
    Outbox.instance.start();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    Outbox.instance.stop();
    super.dispose();
  }

  // أول ما الفني يرجع للتطبيق نحاول نبعت اللي على الموبايل
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) Outbox.instance.sync();
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      TechDashboard(onOpenTab: (i) => setState(() => _tab = i)),
      const TicketsScreen(),
      const CustodyScreen(),
      const CashScreen(),
      ProfileScreen(extra: [
        const _MyInvoicesTile(),
        const SizedBox(height: 8),
        Card(
          child: ListTile(
            leading: const Icon(Icons.notifications_none),
            title: const Text('الإشعارات'),
            trailing: const Icon(Icons.chevron_left),
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => NotificationsScreen(onOpen: (ctx, data) => openFromNotification(ctx, data)))),
          ),
        ),
        const SizedBox(height: 12),
      ]),
    ];
    return Scaffold(
      body: IndexedStack(index: _tab, children: pages),
      bottomNavigationBar: Column(mainAxisSize: MainAxisSize.min, children: [
        const OutboxBanner(),
        NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'الرئيسية'),
          NavigationDestination(icon: Icon(Icons.build_outlined), selectedIcon: Icon(Icons.build), label: 'البلاغات'),
          NavigationDestination(icon: Icon(Icons.inventory_2_outlined), selectedIcon: Icon(Icons.inventory_2), label: 'العهدة'),
          NavigationDestination(icon: Icon(Icons.payments_outlined), selectedIcon: Icon(Icons.payments), label: 'النقدية'),
          NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person), label: 'حسابي'),
        ],
        ),
      ]),
    );
  }
}

class _MyInvoicesTile extends StatelessWidget {
  const _MyInvoicesTile();
  @override
  Widget build(BuildContext context) => Card(
        child: ListTile(
          leading: const Icon(Icons.receipt_long),
          title: const Text('الفواتير اللي عملتها'),
          trailing: const Icon(Icons.chevron_left),
          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const InvoicesScreen(title: 'فواتيري', canCollect: true))),
        ),
      );
}
