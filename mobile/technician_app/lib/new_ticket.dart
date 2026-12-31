import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'supervisor/new_customer.dart';

/// الفني يفتح بلاغ بنفسه: على عميل مسجّل (بحث بالماكينة) أو على عميل جديد.
/// في الحالتين البلاغ بيتعيّن له تلقائياً.
class NewTicketScreen extends StatefulWidget {
  const NewTicketScreen({super.key});
  @override
  State<NewTicketScreen> createState() => _NewTicketScreenState();
}

class _NewTicketScreenState extends State<NewTicketScreen> {
  final _serial = TextEditingController();
  final _desc = TextEditingController();
  final _address = TextEditingController(); // عنوان العميل للماكينة المسجّلة
  final _form = NewCustomerForm();
  bool _newCustomer = false;
  Json? _machine;
  List<Json>? _results;
  String? _image;
  bool _busy = false;

  @override
  void dispose() {
    _address.dispose();
    _form.dispose();
    super.dispose();
  }

  Future<void> _lookup() async {
    final q = _serial.text.trim();
    if (q.length < 2) return;
    setState(() { _busy = true; _machine = null; _results = null; });
    try {
      final r = await Api.instance.get('/machines', {'search': q, 'status': 'ACTIVE', 'pageSize': '20'}) as Json;
      final items = (r['items'] as List).cast<Json>();
      setState(() {
        _results = items;
        if (items.length == 1) { _machine = items.first; _address.text = _machine!.obj('customer')?.str('address') ?? ''; }
      });
      if (items.isEmpty && mounted) showMsg(context, 'مفيش ماكينة بالبيانات دي. لو عميل جديد اختار "عميل جديد"', error: true);
    } catch (e) {
      setState(() => _machine = null);
      if (mounted) showMsg(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _create() async {
    if (_desc.text.trim().length < 2) return showMsg(context, 'اكتب وصف المشكلة', error: true);
    setState(() => _busy = true);
    try {
      int id;
      if (_newCustomer) {
        final err = _form.validate(requireAddress: true);
        if (err != null) throw ApiException(400, err);
        // الفني بيفتحه على نفسه، فالسيرفر بيعيّنه له تلقائياً من غير ما نبعت technicianId
        final r = await Api.instance.post('/tickets/quick', {
          'description': _desc.text.trim(),
          'newCustomer': _form.customerJson(),
          'newMachine': _form.machineJson(),
        }) as Json;
        id = r.intOf('ticketId');
        if (mounted) await showNewCustomerLogin(context, r);
      } else {
        if (_machine == null) throw ApiException(400, 'اختار الماكينة الأول');
        if (_address.text.trim().length < 2) throw ApiException(400, 'اكتب عنوان العميل');
        final t = await Api.instance.post('/tickets', {
          'machineId': _machine!['id'],
          'type': 'MAINTENANCE',
          'description': _desc.text.trim(),
          'address': _address.text.trim(),
          if (_image != null) 'images': [_image],
        }) as Json;
        id = t.intOf('id');
      }
      if (mounted) {
        showMsg(context, 'تم فتح البلاغ');
        Navigator.pop(context, id);
      }
    } on ApiException catch (e) {
      if (mounted) showMsg(context, e.message, error: true);
    } catch (e) {
      if (mounted) showMsg(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final m = _machine;
    return Scaffold(
      appBar: AppBar(title: const Text('بلاغ جديد')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        SegmentedButton<bool>(
          segments: const [
            ButtonSegment(value: false, label: Text('عميل مسجّل'), icon: Icon(Icons.search)),
            ButtonSegment(value: true, label: Text('عميل جديد'), icon: Icon(Icons.person_add_alt)),
          ],
          selected: {_newCustomer},
          onSelectionChanged: (v) => setState(() => _newCustomer = v.first),
        ),
        const SizedBox(height: 16),
        if (_newCustomer) ...[
          NewCustomerFields(form: _form, requireAddress: true),
          const SizedBox(height: 16),
          TextField(controller: _desc, maxLines: 3, decoration: const InputDecoration(labelText: 'وصف المشكلة *')),
          const SizedBox(height: 20),
          FilledButton(onPressed: _busy ? null : _create, child: const Text('فتح البلاغ')),
        ] else ...[
          Row(children: [
            Expanded(
              child: TextField(
                controller: _serial,
                textDirection: TextDirection.ltr,
                textCapitalization: TextCapitalization.characters,
                onSubmitted: (_) => _lookup(),
                decoration: const InputDecoration(labelText: 'رقم الشاسيه أو تليفون / اسم العميل'),
              ),
            ),
            const SizedBox(width: 8),
            FilledButton(onPressed: _busy ? null : _lookup, child: const Text('بحث')),
          ]),
          if (m == null && (_results?.length ?? 0) > 1) ...[
            const SizedBox(height: 12),
            const Text('اختار الماكينة:', style: TextStyle(fontWeight: FontWeight.bold)),
            for (final r in _results!)
              Card(
                child: ListTile(
                  leading: MachineKindIcon(r['kind'] as String?, size: 26),
                  title: Text('${r.str('brand')} ${r.str('model')}'.trim()),
                  subtitle: Text([customerDisplayName(r.obj('customer')), if (r.str('serialNumber').isNotEmpty) r.str('serialNumber')].join(' · ')),
                  onTap: () => setState(() { _machine = r; _address.text = r.obj('customer')?.str('address') ?? ''; }),
                ),
              ),
          ],
          if (m != null) ...[
            const SizedBox(height: 12),
            SectionCard(children: [
              InfoRow('الماكينة', '${m.str('brand')} ${m.str('model')}'),
              if (m.str('serialNumber').isNotEmpty) InfoRow('رقم الشاسيه', m.str('serialNumber')),
              if ((_results?.length ?? 0) > 1) TextButton(onPressed: () => setState(() => _machine = null), child: const Text('اختار ماكينة تانية')),
              InfoRow('العميل', customerDisplayName(m.obj('customer'))),
              InfoRow('النوع', ownershipLabel[m['ownership']] ?? ''),
              InfoRow('الحالة', machineStatusLabel[m['status']] ?? ''),
            ]),
            const SizedBox(height: 12),
            TextField(controller: _address, decoration: const InputDecoration(labelText: 'العنوان *', hintText: 'العنوان اللي هتروحله')),
            const SizedBox(height: 16),
            TextField(controller: _desc, maxLines: 3, decoration: const InputDecoration(labelText: 'الوصف')),
            const SizedBox(height: 12),
            ImagePickField(label: 'صورة', value: _image, onChanged: (v) => setState(() => _image = v)),
            const SizedBox(height: 20),
            FilledButton(onPressed: _busy ? null : _create, child: const Text('فتح البلاغ')),
          ],
        ],
      ]),
    );
  }
}
