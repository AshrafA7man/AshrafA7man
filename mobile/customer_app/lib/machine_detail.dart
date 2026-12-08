import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'new_request.dart';
import 'reading_screen.dart';
import 'request_detail.dart';
import 'requests.dart';
import 'workshop.dart';

class MachineDetailScreen extends StatelessWidget {
  const MachineDetailScreen({super.key, required this.id});
  final int id;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('الماكينة')),
        body: AsyncView<Json>(
          load: () async {
            final res = await Future.wait([
              Api.instance.get('/machines/$id'),
              Api.instance.get('/tickets', {'machineId': id, 'pageSize': 100}),
              Api.instance.get('/workshop', {'machineId': id, 'scope': 'all', 'pageSize': 100}),
            ]);
            // سجل الصيانة: البلاغات + الصيانة الداخلية للماكينة دي، الأحدث الأول
            final history = [
              ...(res[1] as Json).list('items'),
              for (final o in (res[2] as Json).list('items')) {...o, '_workshop': true},
            ]..sort((a, b) => b.str('createdAt').compareTo(a.str('createdAt')));
            return {...(res[0] as Json), '_history': history};
          },
          builder: (context, m, reload) {
            final status = m.str('status');
            final active = status == 'ACTIVE';
            final readings = m.list('meterReadings');
            final history = m.list('_history');

            Future<void> request() async {
              await Navigator.push(context, MaterialPageRoute(builder: (_) => NewRequestScreen(machine: m)));
              reload();
            }

            return ListView(padding: const EdgeInsets.all(12), children: [
              SectionCard(
                title: '${m.str('brand')} ${m.str('model')}',
                trailing: StatusChip(machineStatusLabel[status] ?? '', machineStatusColor[status] ?? Colors.grey),
                children: [
                  if (m.obj('catalog')?['imageUrl'] != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Center(child: ModelThumb(url: m.obj('catalog')!['imageUrl'] as String?, kind: m['kind'] as String?, size: 140)),
                    ),
                  if (m.str('serialNumber').isNotEmpty) InfoRow('رقم الشاسيه', m.str('serialNumber'), ltr: true),
                  if (m['kind'] != null) InfoRow('نوع الجهاز', machineKindLabel[m['kind']] ?? ''),
                  InfoRow('الملكية', ownershipLabel[m['ownership']] ?? ''),
                  if (m.str('location').isNotEmpty) InfoRow('المكان', m.str('location')),
                  if (m['ownership'] == 'WARRANTY' && m['warrantyEnd'] != null)
                    InfoRow('الضمان', m['underWarranty'] == true ? 'ساري حتى ${dateFmt(m['warrantyEnd'])}' : 'انتهى ${dateFmt(m['warrantyEnd'])}'),
                ],
              ),
              if (status != 'REJECTED') ...[
                const SizedBox(height: 10),
                MachineLocationCard(
                  machine: m,
                  emptyHint: 'حدد مكان الماكينة على الخريطة عشان الفني يوصلك على طول.',
                  onEdit: () async {
                    if (await editMachineLocation(context, id, initial: latLngOf(m))) reload();
                  },
                ),
              ],
              if (status == 'PENDING') ...[
                const SizedBox(height: 10),
                Card(
                  color: Colors.orange.shade50,
                  child: const ListTile(
                    leading: Icon(Icons.hourglass_top, color: Colors.orange),
                    title: Text('في انتظار موافقة الإدارة'),
                    subtitle: Text('هيوصلك إشعار أول ما تتفعّل، وبعدها تقدر تطلب صيانة.'),
                  ),
                ),
              ],
              if (status == 'REJECTED') ...[
                const SizedBox(height: 10),
                Card(
                  color: Colors.red.shade50,
                  child: ListTile(leading: const Icon(Icons.cancel, color: Colors.red), title: const Text('تم رفض الماكينة'), subtitle: Text(m.str('rejectReason'))),
                ),
              ],
              if (active) ...[
                const SizedBox(height: 12),
                FilledButton.icon(onPressed: request, icon: const Icon(Icons.build), label: const Text('طلب صيانة')),
                const Padding(
                  padding: EdgeInsets.only(top: 4),
                  child: Text('فني يجيلك، أو تسلّم الماكينة في أقرب معرض أو مركز خدمة.', style: TextStyle(color: Colors.grey, fontSize: 12)),
                ),
                if (m['ownership'] == 'OWNED' || (m['ownership'] == 'WARRANTY' && m['underWarranty'] != true))
                  const Padding(
                    padding: EdgeInsets.only(top: 6),
                    child: Text('الصيانة للماكينة دي بمقابل.', style: TextStyle(color: Colors.grey, fontSize: 12)),
                  ),
              ],
              if (active || readings.isNotEmpty) ...[
                const SizedBox(height: 10),
                SectionCard(
                  title: 'قراءات العداد',
                  trailing: active
                      ? TextButton.icon(
                          icon: const Icon(Icons.add_a_photo, size: 18),
                          label: const Text('رفع ورقة تست'),
                          onPressed: () async {
                            final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => ReadingScreen(machineId: id)));
                            if (ok == true) reload();
                          },
                        )
                      : null,
                  children: [
                    if (readings.isEmpty) const Text('لا توجد قراءات', style: TextStyle(color: Colors.grey)),
                    for (final r in readings)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: r.str('imageUrl').isNotEmpty ? NetImage(r.str('imageUrl'), size: 44) : const Icon(Icons.speed),
                        title: Text(numFmt(r['counter']), style: const TextStyle(fontWeight: FontWeight.bold)),
                        subtitle: Text(dateTimeFmt(r['createdAt'])),
                      ),
                  ],
                ),
              ],
              const SizedBox(height: 10),
              SectionCard(
                title: 'الصيانات السابقة',
                trailing: history.isEmpty ? null : Text('${history.length}', style: const TextStyle(color: Colors.grey)),
                children: [
                  if (history.isEmpty) const Text('مفيش صيانات للماكينة دي لسه', style: TextStyle(color: Colors.grey)),
                  for (final h in history)
                    h['_workshop'] == true
                        ? WorkshopTile(h, showMachine: false, onTap: () async {
                            await Navigator.push(context, MaterialPageRoute(builder: (_) => WorkshopDetailScreen(id: h.intOf('id'))));
                            reload();
                          })
                        : TicketTile(h, showMachine: false, onTap: () async {
                            await Navigator.push(context, MaterialPageRoute(builder: (_) => RequestDetailScreen(id: h.intOf('id'))));
                            reload();
                          }),
                ],
              ),
              if (m.str('testSheetUrl').isNotEmpty) ...[
                const SizedBox(height: 10),
                SectionCard(title: 'ورقة التست عند التسجيل', children: [Align(alignment: AlignmentDirectional.centerStart, child: NetImage(m.str('testSheetUrl')))]),
              ],
            ]);
          },
        ),
      );
}
