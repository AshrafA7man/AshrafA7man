import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../format.dart';
import '../widgets.dart';

class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({super.key, required this.onOpen});

  /// فتح الشاشة المرتبطة بالإشعار (type, id)
  final void Function(BuildContext context, Map<String, dynamic> data) onOpen;

  @override
  Widget build(BuildContext context) {
    final key = GlobalKey<AsyncViewState<Json>>();
    return Scaffold(
      appBar: AppBar(title: const Text('الإشعارات'), actions: [
        IconButton(
          tooltip: 'تعليم الكل كمقروء',
          icon: const Icon(Icons.done_all),
          onPressed: () async {
            await Api.instance.post('/notifications/read-all');
            key.currentState?.reload();
          },
        ),
      ]),
      body: AsyncView<Json>(
        key: key,
        load: () async => await Api.instance.get('/notifications', {'pageSize': 50}) as Json,
        builder: (context, data, reload) {
          final items = data.list('items');
          if (items.isEmpty) return const EmptyView('لا توجد إشعارات', icon: Icons.notifications_none);
          return ListView.separated(
            itemCount: items.length,
            separatorBuilder: (_, _) => const Divider(height: 1),
            itemBuilder: (context, i) {
              final n = items[i];
              final read = n['read'] == true;
              return ListTile(
                tileColor: read ? null : Theme.of(context).colorScheme.primaryContainer.withValues(alpha: 0.3),
                leading: Icon(read ? Icons.notifications_none : Icons.notifications_active, color: read ? Colors.grey : Theme.of(context).colorScheme.primary),
                title: Text(n.str('title'), style: TextStyle(fontWeight: read ? FontWeight.normal : FontWeight.bold)),
                subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(n.str('body')),
                  Text(dateTimeFmt(n['createdAt']), style: const TextStyle(fontSize: 11, color: Colors.grey)),
                ]),
                onTap: () async {
                  if (!read) {
                    Api.instance.post('/notifications/${n['id']}/read').ignore();
                  }
                  final d = n.obj('data');
                  if (d != null) onOpen(context, d);
                  reload();
                },
              );
            },
          );
        },
      ),
    );
  }
}
