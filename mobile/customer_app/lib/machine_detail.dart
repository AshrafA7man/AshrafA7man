import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'new_request.dart';
import 'reading_screen.dart';
import 'request_detail.dart';

class MachineDetailScreen extends StatelessWidget {
  const MachineDetailScreen({super.key, required this.id});
  final int id;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('الماكينة')),
        body: AsyncView<Json>(
          load: () async => await Api.instance.get('/machines/$id') as Json,
          builder: (context, m, reload) {
            final status = m.str('status');
            final active = status == 'ACTIVE';
            final contract = m.obj('contract');
            final readings = m.list('meterReadings');

            Future<void> request(String type) async {
              final ticketId = await Navigator.push<int>(context, MaterialPageRoute(builder: (_) => NewRequestScreen(machine: m, type: type)));
              if (ticketId != null && context.mounted) {
                Navigator.push(context, MaterialPageRoute(builder: (_) => RequestDetailScreen(id: ticketId)));
              }
            }

            return ListView(padding: const EdgeInsets.all(12), children: [
              SectionCard(
                title: '${m.str('brand')} ${m.str('model')}',
                trailing: StatusChip(machineStatusLabel[status] ?? '', machineStatusColor[status] ?? Colors.grey),
                children: [
                  if (m.str('serialNumber').isNotEmpty) InfoRow('رقم الشاسيه', m.str('serialNumber'), ltr: true),
                  InfoRow('النوع', ownershipLabel[m['ownership']] ?? ''),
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
                    subtitle: Text('هيوصلك إشعار أول ما تتفعّل، وبعدها تقدر تطلب صيانة أو حبر.'),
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
                Row(children: [
                  Expanded(child: FilledButton.icon(onPressed: () => request('MAINTENANCE'), icon: const Icon(Icons.build), label: const Text('طلب صيانة'))),
                  const SizedBox(width: 8),
                  Expanded(child: FilledButton.tonalIcon(onPressed: () => request('INK'), icon: const Icon(Icons.water_drop), label: const Text('طلب حبر'))),
                ]),
                if (m['ownership'] == 'OWNED' || (m['ownership'] == 'WARRANTY' && m['underWarranty'] != true))
                  const Padding(
                    padding: EdgeInsets.only(top: 6),
                    child: Text('الصيانة والحبر للماكينة دي بمقابل.', style: TextStyle(color: Colors.grey, fontSize: 12)),
                  ),
              ],
              if (contract != null) ...[
                const SizedBox(height: 10),
                SectionCard(title: 'عقد الإيجار', children: [
                  InfoRow('المبلغ الثابت', money(contract['baseFee'])),
                  InfoRow('النسخ الأساسية', '${numFmt(contract['baseCopies'])} نسخة'),
                  InfoRow('سعر النسخة الزيادة', money(contract['extraCopyPrice'])),
                  InfoRow('بداية العقد', dateFmt(contract['startDate'])),
                ]),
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
              if (m.str('testSheetUrl').isNotEmpty) ...[
                const SizedBox(height: 10),
                SectionCard(title: 'ورقة التست عند التسجيل', children: [Align(alignment: AlignmentDirectional.centerStart, child: NetImage(m.str('testSheetUrl')))]),
              ],
            ]);
          },
        ),
      );
}
