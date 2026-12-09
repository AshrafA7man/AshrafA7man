import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import '../tickets.dart';
import 'common.dart';
import 'map.dart';

/// بلاغات مدير الفنيين: اللي محتاجة فني، والحالية، والمنتهية
class SupTicketsScreen extends StatelessWidget {
  const SupTicketsScreen({super.key});

  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: 3,
        child: Scaffold(
          appBar: AppBar(
            title: const Text('البلاغات'),
            actions: [
              IconButton(
                tooltip: 'الخريطة',
                icon: const Icon(Icons.map_outlined),
                onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SupMapScreen())),
              ),
            ],
            bottom: const TabBar(
              labelColor: Colors.white,
              unselectedLabelColor: Colors.white70,
              indicatorColor: Colors.white,
              tabs: [Tab(text: 'محتاجة فني'), Tab(text: 'الحالية'), Tab(text: 'المنتهية')],
            ),
          ),
          floatingActionButton: Builder(
            builder: (context) => FloatingActionButton.extended(
              icon: const Icon(Icons.add),
              label: const Text('بلاغ جديد'),
              onPressed: () async {
                final id = await Navigator.push<int>(context, MaterialPageRoute(builder: (_) => const SupNewTicketScreen()));
                if (id != null && context.mounted) {
                  Navigator.push(context, MaterialPageRoute(builder: (_) => SupTicketScreen(id: id)));
                }
              },
            ),
          ),
          body: const TabBarView(children: [
            _List(query: {'status': 'NEW'}, empty: 'مفيش بلاغات مستنية فني'),
            _List(query: {'scope': 'open'}, exclude: 'NEW', empty: 'مفيش بلاغات حالية'),
            _List(query: {'scope': 'closed'}, empty: 'مفيش بلاغات منتهية'),
          ]),
        ),
      );
}

class _List extends StatelessWidget {
  const _List({required this.query, required this.empty, this.exclude});
  final Map<String, dynamic> query;
  final String empty;
  final String? exclude;

  @override
  Widget build(BuildContext context) => AsyncView<List<Json>>(
        load: () async {
          final res = await Api.instance.getCached('/tickets', {...query, 'pageSize': 100}) as Json;
          return res.list('items').where((t) => t['status'] != exclude).toList();
        },
        builder: (context, items, reload) => RefreshIndicator(
          onRefresh: () async => reload(),
          child: items.isEmpty
              ? ListView(children: [const SizedBox(height: 80), EmptyView(empty, icon: Icons.task_alt)])
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(12, 12, 12, 90),
                  itemCount: items.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 8),
                  itemBuilder: (context, i) => TicketCard(items[i], showTechnician: true, onTap: () async {
                    await Navigator.push(context, MaterialPageRoute(builder: (_) => SupTicketScreen(id: items[i].intOf('id'))));
                    reload();
                  }),
                ),
        ),
      );
}

/// تفاصيل البلاغ لمدير الفنيين: تعيين فني من فريقه، إلغاء، إغلاق
class SupTicketScreen extends StatefulWidget {
  const SupTicketScreen({super.key, required this.id});
  final int id;
  @override
  State<SupTicketScreen> createState() => _SupTicketScreenState();
}

class _SupTicketScreenState extends State<SupTicketScreen> {
  final _key = GlobalKey<AsyncViewState<Json>>();

  Future<void> _assign() async {
    final tech = await pickTechnician(context, title: 'تعيين البلاغ لفني');
    if (tech == null || !mounted) return;
    final ok = await runAction(context, () => Api.instance.post('/tickets/${widget.id}/assign', {'technicianId': tech['id']}),
        success: 'تم التعيين لـ ${tech.str('name')} وإبلاغه');
    if (ok) _key.currentState?.reload();
  }

  Future<void> _end(String action, String title) async {
    final reason = await askText(context, title: title, confirm: action == 'cancel' ? 'إلغاء البلاغ' : 'إغلاق البلاغ');
    if (reason == null || !mounted) return;
    final ok = await runAction(context, () => Api.instance.post('/tickets/${widget.id}/$action', {'reason': reason}), success: 'تم');
    if (ok) _key.currentState?.reload();
  }

  Future<void> _note() async {
    final note = await askText(context, title: 'إضافة ملاحظة', label: 'الملاحظة', confirm: 'إضافة');
    if (note == null || !mounted) return;
    final ok = await runAction(context, () => Api.instance.post('/tickets/${widget.id}/notes', {'reason': note}));
    if (ok) _key.currentState?.reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text('بلاغ #${widget.id}')),
        body: AsyncView<Json>(
          key: _key,
          load: () async => await Api.instance.get('/tickets/${widget.id}') as Json,
          builder: (context, t, reload) {
            final status = t.str('status');
            final open = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'DONE'].contains(status);
            final m = t.obj('machine') ?? {};
            final c = t.obj('customer') ?? {};
            final tech = t.obj('technician');
            final images = (t['images'] as List?)?.cast<String>() ?? [];
            final events = t.list('events').reversed.toList();
            return RefreshIndicator(
              onRefresh: () async => reload(),
              child: ListView(padding: const EdgeInsets.all(12), children: [
                SectionCard(
                  title: 'المشكلة',
                  trailing: StatusChip(ticketStatusLabel[status] ?? '', ticketStatusColor[status] ?? Colors.grey),
                  children: [
                    Text(t.str('description'), style: const TextStyle(height: 1.6)),
                    if (images.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Wrap(spacing: 8, runSpacing: 8, children: [for (final img in images) NetImage(img)]),
                    ],
                    if (t.str('closeReason').isNotEmpty) InfoRow('السبب', t.str('closeReason')),
                  ],
                ),
                const SizedBox(height: 10),
                SectionCard(title: 'الفني', children: [
                  if (tech == null)
                    const Text('البلاغ لسه محتاج فني', style: TextStyle(color: Colors.orange, fontWeight: FontWeight.bold))
                  else ...[
                    InfoRow('الاسم', tech.str('name')),
                    if (tech.str('phone').isNotEmpty)
                      Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: TextButton.icon(onPressed: () => callPhone(tech.str('phone')), icon: const Icon(Icons.call), label: Text('اتصال ${tech.str('phone')}')),
                      ),
                  ],
                  if (open && status != 'DONE') ...[
                    const SizedBox(height: 6),
                    FilledButton.icon(
                      onPressed: _assign,
                      icon: const Icon(Icons.engineering),
                      label: Text(tech == null ? 'تعيين فني' : 'تغيير الفني'),
                    ),
                  ],
                ]),
                const SizedBox(height: 10),
                SectionCard(title: 'العميل والماكينة', children: [
                  InfoRow('العميل', c.str('name')),
                  if (c.str('address').isNotEmpty) InfoRow('العنوان', c.str('address')),
                  InfoRow('الماكينة', '${m.str('brand')} ${m.str('model')}'.trim()),
                  if (m.str('serialNumber').isNotEmpty) InfoRow('رقم الشاسيه', m.str('serialNumber'), ltr: true),
                  if (c.str('phone').isNotEmpty) ...[
                    const SizedBox(height: 6),
                    OutlinedButton.icon(onPressed: () => callPhone(c.str('phone')), icon: const Icon(Icons.call), label: Text('اتصال ${c.str('phone')}')),
                  ],
                ]),
                const SizedBox(height: 10),
                if (open)
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    OutlinedButton.icon(onPressed: _note, icon: const Icon(Icons.note_add_outlined), label: const Text('ملاحظة')),
                    OutlinedButton.icon(onPressed: () => _end('close', 'إغلاق البلاغ'), icon: const Icon(Icons.lock_outline), label: const Text('إغلاق')),
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(foregroundColor: Colors.red),
                      onPressed: () => _end('cancel', 'إلغاء البلاغ'),
                      icon: const Icon(Icons.cancel_outlined),
                      label: const Text('إلغاء'),
                    ),
                  ]),
                if (events.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  SectionCard(title: 'السجل', children: [
                    for (final e in events)
                      ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(Icons.history, size: 18),
                        title: Text(e.str('note').isNotEmpty ? e.str('note') : (ticketStatusLabel[e['toStatus']] ?? '')),
                        subtitle: Text('${e.obj('actor')?.str('name') ?? ''} · ${dateTimeFmt(e['createdAt'])}'),
                      ),
                  ]),
                ],
              ]),
            );
          },
        ),
      );
}

/// مدير الفنيين يفتح بلاغ: على ماكينة موجودة (بحث) أو لعميل جديد، ويعيّنه لفني من فريقه
class SupNewTicketScreen extends StatefulWidget {
  const SupNewTicketScreen({super.key});
  @override
  State<SupNewTicketScreen> createState() => _SupNewTicketScreenState();
}

class _SupNewTicketScreenState extends State<SupNewTicketScreen> {
  final _search = TextEditingController();
  final _desc = TextEditingController();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _model = TextEditingController();
  final _serial = TextEditingController();
  bool _newCustomer = false;
  String? _kind;
  Json? _machine;
  List<Json>? _results;
  Json? _tech;
  String? _image;
  bool _busy = false;

  Future<void> _lookup() async {
    final q = _search.text.trim();
    if (q.length < 2) return;
    setState(() { _busy = true; _machine = null; _results = null; });
    try {
      final r = await Api.instance.get('/machines', {'search': q, 'status': 'ACTIVE', 'pageSize': '20'}) as Json;
      final items = r.list('items');
      setState(() {
        _results = items;
        if (items.length == 1) _machine = items.first;
      });
      if (items.isEmpty && mounted) showMsg(context, 'مفيش ماكينة بالبيانات دي. لو عميل جديد اختار "عميل جديد"', error: true);
    } catch (e) {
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
        if (_name.text.trim().length < 2) throw ApiException(400, 'اكتب اسم العميل');
        if (_model.text.trim().isEmpty) throw ApiException(400, 'اكتب موديل الماكينة');
        final r = await Api.instance.post('/tickets/quick', {
          'description': _desc.text.trim(),
          if (_tech != null) 'technicianId': _tech!['id'],
          'newCustomer': {'name': _name.text.trim(), 'phone': _phone.text.trim()},
          'newMachine': {'model': _model.text.trim(), if (_kind != null) 'kind': _kind, if (_serial.text.trim().isNotEmpty) 'serialNumber': _serial.text.trim()},
        }) as Json;
        id = r.intOf('ticketId');
        if (mounted && r['password'] != null) {
          await showDialog<void>(
            context: context,
            builder: (ctx) => AlertDialog(
              title: const Text('تم تسجيل العميل'),
              content: Text('العميل يقدر يدخل تطبيق العملاء:\nالتليفون: ${r['phone']}\nكلمة السر المؤقتة: ${r['password']}\n\nابعتهاله، وهيغيّرها أول ما يدخل.'),
              actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('تمام'))],
            ),
          );
        }
      } else {
        final t = await Api.instance.post('/tickets', {
          'machineId': _machine!['id'],
          'description': _desc.text.trim(),
          if (_tech != null) 'technicianId': _tech!['id'],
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
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _common() => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const SizedBox(height: 16),
        TextField(controller: _desc, maxLines: 3, decoration: const InputDecoration(labelText: 'وصف المشكلة *')),
        const SizedBox(height: 12),
        if (!_newCustomer) ...[
          ImagePickField(label: 'صورة', value: _image, onChanged: (v) => setState(() => _image = v)),
          const SizedBox(height: 12),
        ],
        Card(
          child: ListTile(
            leading: const Icon(Icons.engineering),
            title: Text(_tech?.str('name') ?? 'الفني (اختياري)'),
            subtitle: Text(_tech == null ? 'تقدر تعيّنه بعدين' : 'هيوصله إشعار'),
            trailing: _tech == null ? const Icon(Icons.chevron_left) : IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() => _tech = null)),
            onTap: () async {
              final t = await pickTechnician(context);
              if (t != null) setState(() => _tech = t);
            },
          ),
        ),
        const SizedBox(height: 20),
        FilledButton(onPressed: _busy ? null : _create, child: const Text('فتح البلاغ')),
      ]);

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
          TextField(controller: _name, decoration: const InputDecoration(labelText: 'اسم العميل *')),
          const SizedBox(height: 10),
          TextField(controller: _phone, keyboardType: TextInputType.phone, textDirection: TextDirection.ltr, decoration: const InputDecoration(labelText: 'تليفون العميل *', hintText: '01xxxxxxxxx')),
          const SizedBox(height: 10),
          TextField(controller: _model, decoration: const InputDecoration(labelText: 'موديل الماكينة *')),
          const SizedBox(height: 10),
          TextField(controller: _serial, textDirection: TextDirection.ltr, decoration: const InputDecoration(labelText: 'رقم الشاسيه (اختياري)')),
          const SizedBox(height: 10),
          MachineKindPicker(value: _kind, onChanged: (k) => setState(() => _kind = k)),
          _common(),
        ] else ...[
          Row(children: [
            Expanded(
              child: TextField(
                controller: _search,
                textDirection: TextDirection.ltr,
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
                  subtitle: Text([r.obj('customer')?.str('name') ?? '', if (r.str('serialNumber').isNotEmpty) r.str('serialNumber')].join(' · ')),
                  onTap: () => setState(() => _machine = r),
                ),
              ),
          ],
          if (m != null) ...[
            const SizedBox(height: 12),
            SectionCard(children: [
              InfoRow('الماكينة', '${m.str('brand')} ${m.str('model')}'.trim()),
              if (m.str('serialNumber').isNotEmpty) InfoRow('رقم الشاسيه', m.str('serialNumber'), ltr: true),
              InfoRow('العميل', m.obj('customer')?.str('name') ?? ''),
              if ((_results?.length ?? 0) > 1) TextButton(onPressed: () => setState(() => _machine = null), child: const Text('اختار ماكينة تانية')),
            ]),
            _common(),
          ],
        ],
      ]),
    );
  }
}
