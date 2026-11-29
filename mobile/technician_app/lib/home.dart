import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'cash.dart';
import 'custody.dart';
import 'main.dart';
import 'tickets.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _tab = 0;

  @override
  void initState() {
    super.initState();
    Push.instance.registerDevice();
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      const TicketsScreen(),
      const CustodyScreen(),
      const CashScreen(),
      NotificationsScreen(onOpen: (ctx, data) => openFromNotification(ctx, data)),
      const ProfileScreen(extra: [_MyInvoicesTile(), SizedBox(height: 12)]),
    ];
    return Scaffold(
      body: IndexedStack(index: _tab, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.build_outlined), selectedIcon: Icon(Icons.build), label: 'البلاغات'),
          NavigationDestination(icon: Icon(Icons.inventory_2_outlined), selectedIcon: Icon(Icons.inventory_2), label: 'العهدة'),
          NavigationDestination(icon: Icon(Icons.payments_outlined), selectedIcon: Icon(Icons.payments), label: 'النقدية'),
          NavigationDestination(icon: Icon(Icons.notifications_none), selectedIcon: Icon(Icons.notifications), label: 'الإشعارات'),
          NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person), label: 'حسابي'),
        ],
      ),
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
