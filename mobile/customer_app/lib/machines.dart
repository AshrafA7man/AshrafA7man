import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'machine_detail.dart';
import 'machine_form.dart';

class MachinesScreen extends StatefulWidget {
  const MachinesScreen({super.key});
  @override
  State<MachinesScreen> createState() => _MachinesScreenState();
}

class _MachinesScreenState extends State<MachinesScreen> {
  final _key = GlobalKey<AsyncViewState<List<Json>>>();

  Future<void> _add() async {
    final m = await Navigator.push<Json>(context, MaterialPageRoute(builder: (_) => const MachineFormScreen()));
    if (m == null || !mounted) return;
    final ok = await runAction(context, () => Api.instance.post('/machines', m),
        success: m['ownership'] == 'OWNED' ? 'تمت إضافة الماكينة' : 'تمت الإضافة، في انتظار موافقة الإدارة');
    if (ok) _key.currentState?.reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('ماكيناتي')),
        floatingActionButton: FloatingActionButton.extended(onPressed: _add, icon: const Icon(Icons.add), label: const Text('ماكينة')),
        body: AsyncView<List<Json>>(
          key: _key,
          load: () async => (await Api.instance.get('/machines', {'pageSize': 100}) as Json).list('items'),
          builder: (context, items, reload) {
            if (items.isEmpty) return const EmptyView('مفيش ماكينات مسجلة', icon: Icons.print_disabled);
            return ListView.separated(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 90),
              itemCount: items.length,
              separatorBuilder: (_, _) => const SizedBox(height: 8),
              itemBuilder: (context, i) {
                final m = items[i];
                return Card(
                  child: ListTile(
                    contentPadding: const EdgeInsets.all(12),
                    leading: m.obj('catalog')?['imageUrl'] != null
                        ? ModelThumb(url: m.obj('catalog')!['imageUrl'] as String?, kind: m['kind'] as String?, size: 52)
                        : CircleAvatar(
                            backgroundColor: (ownershipColor[m['ownership']] ?? Colors.grey).withValues(alpha: 0.12),
                            child: MachineKindIcon(m['kind'] as String?, size: 24, color: ownershipColor[m['ownership']]),
                          ),
                    title: Text('${m.str('brand')} ${m.str('model')}', style: const TextStyle(fontWeight: FontWeight.bold)),
                    subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(m.str('serialNumber'), textDirection: TextDirection.ltr),
                      const SizedBox(height: 6),
                      Wrap(spacing: 6, children: [
                        StatusChip(ownershipLabel[m['ownership']] ?? '', ownershipColor[m['ownership']] ?? Colors.grey),
                        StatusChip(machineStatusLabel[m['status']] ?? '', machineStatusColor[m['status']] ?? Colors.grey),
                        if (m['ownership'] == 'WARRANTY' && m['status'] == 'ACTIVE')
                          StatusChip(m['underWarranty'] == true ? 'الضمان ساري' : 'الضمان منتهي', m['underWarranty'] == true ? Colors.green : Colors.red),
                      ]),
                    ]),
                    trailing: const Icon(Icons.chevron_left),
                    onTap: () async {
                      await Navigator.push(context, MaterialPageRoute(builder: (_) => MachineDetailScreen(id: m.intOf('id'))));
                      reload();
                    },
                  ),
                );
              },
            );
          },
        ),
      );
}
