import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import '../main.dart';
import 'team.dart';
import 'tickets.dart';
import 'wallet.dart';
import 'workshop.dart';

/// الشاشة الرئيسية لمدير الفنيين
class SupervisorShell extends StatefulWidget {
  const SupervisorShell({super.key});
  @override
  State<SupervisorShell> createState() => _SupervisorShellState();
}

class _SupervisorShellState extends State<SupervisorShell> {
  int _tab = 0;

  @override
  void initState() {
    super.initState();
    Push.instance.registerDevice();
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      const SupTicketsScreen(),
      const SupWorkshopScreen(),
      const TeamScreen(),
      const SupWalletScreen(),
      ProfileScreen(extra: [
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
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.build_outlined), selectedIcon: Icon(Icons.build), label: 'البلاغات'),
          NavigationDestination(icon: Icon(Icons.storefront_outlined), selectedIcon: Icon(Icons.storefront), label: 'الاستلام'),
          NavigationDestination(icon: Icon(Icons.groups_outlined), selectedIcon: Icon(Icons.groups), label: 'فريقي'),
          NavigationDestination(icon: Icon(Icons.account_balance_wallet_outlined), selectedIcon: Icon(Icons.account_balance_wallet), label: 'عهدتي'),
          NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person), label: 'حسابي'),
        ],
      ),
    );
  }
}
