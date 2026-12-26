import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

const _open = ['ACCEPTED', 'RECEIVED', 'IN_REPAIR', 'READY'];

/// الصيانة الداخلية: الماكينات اللي الإدارة عيّنتها للفني في المعرض / مركز الخدمة
class WorkshopListScreen extends StatelessWidget {
  const WorkshopListScreen({super.key});

  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: 2,
        child: Scaffold(
          appBar: AppBar(
            title: const Text('الصيانة الداخلية'),
            bottom: const TabBar(tabs: [Tab(text: 'الحالية'), Tab(text: 'المنتهية')]),
          ),
          body: const TabBarView(children: [_OrdersList(open: true), _OrdersList(open: false)]),
        ),
      );
}

class _OrdersList extends StatelessWidget {
  const _OrdersList({required this.open});
  final bool open;

  @override
  Widget build(BuildContext context) => AsyncView<Json>(
        load: () async => await Api.instance.get('/workshop', {'pageSize': 100, if (open) 'scope': 'open'}) as Json,
        builder: (context, d, reload) {
          final items = d.list('items').where((o) => _open.contains(o['status']) == open).toList();
          return RefreshIndicator(
            onRefresh: () async => reload(),
            child: items.isEmpty
                ? ListView(children: [
                    const SizedBox(height: 80),
                    EmptyView(open ? 'مفيش ماكينات متعيّنة عليك في الصيانة الداخلية' : 'مفيش طلبات منتهية', icon: Icons.storefront_outlined),
                  ])
                : ListView.separated(
                    padding: const EdgeInsets.all(12),
                    itemCount: items.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (context, i) => WorkshopCard(items[i], onTap: () async {
                      await Navigator.push(context, MaterialPageRoute(builder: (_) => WorkshopOrderScreen(id: items[i].intOf('id'))));
                      reload();
                    }),
                  ),
          );
        },
      );
}

/// كارت طلب صيانة داخلية (للقايمة وللرئيسية)
class WorkshopCard extends StatelessWidget {
  const WorkshopCard(this.o, {super.key, this.onTap});
  final Json o;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final m = o.obj('machine') ?? {};
    final s = o.str('status');
    return Card(
      margin: EdgeInsets.zero,
      child: ListTile(
        contentPadding: const EdgeInsets.all(12),
        leading: CircleAvatar(
          backgroundColor: (workshopStatusColor[s] ?? Colors.grey).withValues(alpha: .12),
          child: MachineKindIcon(m['kind'] as String?, size: 24, color: workshopStatusColor[s]),
        ),
        title: Text('${m.str('brand')} ${m.str('model')}'.trim(), style: const TextStyle(fontWeight: FontWeight.bold)),
        subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('#${o['id']} · ${customerDisplayName(o.obj('customer'))}'),
          Text(o.str('description'), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: Colors.grey.shade700)),
          Text('${o.obj('location')?.str('name') ?? ''} · ${dateFmt(o['createdAt'])}', style: const TextStyle(fontSize: 12, color: Colors.grey)),
        ]),
        trailing: StatusChip(workshopStatusLabel[s] ?? '', workshopStatusColor[s] ?? Colors.grey),
        onTap: onTap,
      ),
    );
  }
}

class WorkshopOrderScreen extends StatelessWidget {
  const WorkshopOrderScreen({super.key, required this.id});
  final int id;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text('صيانة داخلية #$id')),
        body: AsyncView<Json>(
          load: () async => await Api.instance.get('/workshop/$id') as Json,
          builder: (context, o, reload) {
            final s = o.str('status');
            final m = o.obj('machine') ?? {};
            final c = o.obj('customer') ?? {};
            final loc = o.obj('location') ?? {};

            Future<void> move(String to, String title) async {
              final note = await askText(context, title: title, label: 'ملاحظة (اختياري)', confirm: 'تأكيد', required: false);
              if (note == null || !context.mounted) return;
              final ok = await runAction(
                context,
                () => Api.instance.post('/workshop/$id/status', {'status': to, if (note.trim().isNotEmpty) 'note': note.trim()}),
                success: 'الطلب بقى "${workshopStatusLabel[to]}"',
              );
              if (ok) reload();
            }

            return RefreshIndicator(
              onRefresh: () async => reload(),
              child: ListView(padding: const EdgeInsets.all(12), children: [
                SectionCard(
                  title: '${m.str('brand')} ${m.str('model')}'.trim(),
                  trailing: StatusChip(workshopStatusLabel[s] ?? '', workshopStatusColor[s] ?? Colors.grey),
                  children: [
                    Row(children: [
                      MachineKindIcon(m['kind'] as String?, size: 40, color: Theme.of(context).colorScheme.primary),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(machineKindLabel[m['kind']] ?? 'نوع الجهاز مش محدد', style: const TextStyle(fontWeight: FontWeight.w600)),
                          if (m.str('serialNumber').isNotEmpty) Text(m.str('serialNumber'), textDirection: TextDirection.ltr, style: TextStyle(color: Colors.grey.shade700)),
                        ]),
                      ),
                    ]),
                    const Divider(height: 20),
                    InfoRow('المشكلة', o.str('description')),
                    if (o.str('accessories').isNotEmpty) InfoRow('اتسلم معاها', o.str('accessories')),
                    InfoRow('مكان الصيانة', loc.str('name')),
                    if (o['receivedAt'] != null) InfoRow('اتسلمت', dateFmt(o['receivedAt'])),
                  ],
                ),
                const SizedBox(height: 10),
                SectionCard(title: 'العميل', children: [
                  InfoRow('الاسم', c.str('name')),
                  if (c.str('phone').isNotEmpty)
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: OutlinedButton.icon(onPressed: () => callPhone(c.str('phone')), icon: const Icon(Icons.call), label: Text(c.str('phone'), textDirection: TextDirection.ltr)),
                    ),
                ]),
                const SizedBox(height: 10),
                if (s == 'ACCEPTED')
                  const Card(child: ListTile(leading: Icon(Icons.hourglass_top, color: Colors.orange), title: Text('الماكينة لسه ما وصلتش. هتقدر تبدأ أول ما الإدارة تسجّل الاستلام.'))),
                if (s == 'RECEIVED')
                  FilledButton.icon(icon: const Icon(Icons.build), label: const Text('بدأت الإصلاح'), onPressed: () => move('IN_REPAIR', 'بدء الإصلاح')),
                if (s == 'RECEIVED' || s == 'IN_REPAIR') ...[
                  const SizedBox(height: 8),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(backgroundColor: Colors.green.shade700),
                    icon: const Icon(Icons.check_circle),
                    label: const Text('الماكينة جاهزة للتسليم'),
                    onPressed: () => move('READY', 'الماكينة جاهزة'),
                  ),
                  const Padding(
                    padding: EdgeInsets.only(top: 6),
                    child: Text('العميل والإدارة بيوصلهم إشعار. الفاتورة والتسليم عند الإدارة.', style: TextStyle(fontSize: 12, color: Colors.grey)),
                  ),
                ],
                if (s == 'READY')
                  Card(color: Colors.green.shade50, child: const ListTile(leading: Icon(Icons.check_circle, color: Colors.green), title: Text('جاهزة، مستنية العميل يستلمها'))),
                const SizedBox(height: 10),
                SectionCard(
                  title: 'سجل الطلب',
                  trailing: TextButton.icon(
                    icon: const Icon(Icons.note_add_outlined, size: 18),
                    label: const Text('ملاحظة'),
                    onPressed: () async {
                      final note = await askText(context, title: 'ملاحظة للإدارة', label: 'الملاحظة', confirm: 'إرسال');
                      if (note == null || note.trim().isEmpty || !context.mounted) return;
                      if (await runAction(context, () => Api.instance.post('/workshop/$id/notes', {'note': note.trim()}), success: 'اتبعتت للإدارة')) reload();
                    },
                  ),
                  children: [
                    for (final e in o.list('events'))
                      ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        leading: Icon(Icons.circle, size: 12, color: workshopStatusColor[e['toStatus']] ?? Colors.blueGrey),
                        title: Text([
                          e.obj('actor')?.str('name') ?? '',
                          if (e['toStatus'] != null && e['fromStatus'] != e['toStatus']) '← ${workshopStatusLabel[e['toStatus']] ?? ''}',
                        ].join('  ')),
                        subtitle: Text([if (e.str('note').isNotEmpty) e.str('note'), dateTimeFmt(e['createdAt'])].join('\n')),
                      ),
                  ],
                ),
              ]),
            );
          },
        ),
      );
}
