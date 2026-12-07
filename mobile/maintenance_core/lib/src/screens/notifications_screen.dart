import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../format.dart';
import '../widgets.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key, required this.onOpen});

  /// فتح الشاشة المرتبطة بالإشعار (type, id)
  final void Function(BuildContext context, Map<String, dynamic> data) onOpen;

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  final key = GlobalKey<AsyncViewState<Json>>();

  /// اللي اتمسح بالسحب بيختفي فوراً من غير ما نستنى التحميل
  final removed = <Object?>{};

  Future<void> _deleteOne(Json n) async {
    setState(() => removed.add(n['id']));
    try {
      await Api.instance.delete('/notifications/${n['id']}');
    } catch (e) {
      if (mounted) {
        setState(() => removed.remove(n['id']));
        showMsg(context, 'مقدرناش نحذف الإشعار، جرّب تاني', error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final onOpen = widget.onOpen;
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
        PopupMenuButton<String>(
          tooltip: 'حذف',
          icon: const Icon(Icons.delete_sweep_outlined),
          onSelected: (v) async {
            final onlyRead = v == 'read';
            final ok = await confirmDialog(
              context,
              onlyRead ? 'حذف الإشعارات المقروءة؟' : 'حذف كل الإشعارات؟',
              'هتتمسح من عندك ومش هتقدر ترجّعها.',
              confirm: 'حذف',
            );
            if (!ok || !context.mounted) return;
            await runAction(context, () => Api.instance.delete(onlyRead ? '/notifications?read=true' : '/notifications'), success: 'تم الحذف');
            key.currentState?.reload();
          },
          itemBuilder: (_) => const [
            PopupMenuItem(value: 'read', child: Text('حذف المقروءة')),
            PopupMenuItem(value: 'all', child: Text('حذف الكل')),
          ],
        ),
      ]),
      body: AsyncView<Json>(
        key: key,
        load: () async => await Api.instance.get('/notifications', {'pageSize': 50}) as Json,
        builder: (context, data, reload) {
          final items = data.list('items').where((n) => !removed.contains(n['id'])).toList();
          if (items.isEmpty) return const EmptyView('لا توجد إشعارات', icon: Icons.notifications_none);
          return ListView.separated(
            itemCount: items.length,
            separatorBuilder: (_, _) => const Divider(height: 1),
            itemBuilder: (context, i) {
              final n = items[i];
              final read = n['read'] == true;
              return Dismissible(
                key: ValueKey('n${n['id']}'),
                background: Container(
                  color: Colors.red.shade600,
                  alignment: AlignmentDirectional.centerEnd,
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  child: const Icon(Icons.delete_outline, color: Colors.white),
                ),
                onDismissed: (_) => _deleteOne(n),
                child: ListTile(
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
                trailing: IconButton(
                  tooltip: 'حذف',
                  icon: const Icon(Icons.delete_outline, size: 20, color: Colors.grey),
                  onPressed: () => _deleteOne(n),
                ),
              ),
              );
            },
          );
        },
      ),
    );
  }
}
