import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import '../workshop.dart';
import 'common.dart';
import 'new_customer.dart';

const _open = ['REQUESTED', 'ACCEPTED', 'RECEIVED', 'IN_REPAIR', 'READY'];

/// نقطة الاستلام: طلبات الصيانة الداخلية في المكان اللي مدير الفنيين مسئول عنه
class SupWorkshopScreen extends StatelessWidget {
  const SupWorkshopScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final loc = Session.instance.user?.obj('location');
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: Text(loc == null ? 'الاستلام' : 'الاستلام · ${loc.str('name')}'),
          bottom: const TabBar(
            labelColor: Colors.white,
            unselectedLabelColor: Colors.white70,
            indicatorColor: Colors.white,
            tabs: [Tab(text: 'الحالية'), Tab(text: 'المنتهية')],
          ),
        ),
        floatingActionButton: loc == null
            ? null
            : Builder(
                builder: (context) => FloatingActionButton.extended(
                  icon: const Icon(Icons.move_to_inbox),
                  label: const Text('استلام ماكينة'),
                  onPressed: () async {
                    final id = await Navigator.push<int>(context, MaterialPageRoute(builder: (_) => const ReceiveMachineScreen()));
                    if (id != null && context.mounted) {
                      Navigator.push(context, MaterialPageRoute(builder: (_) => SupWorkshopOrderScreen(id: id)));
                    }
                  },
                ),
              ),
        body: loc == null
            ? const EmptyView('مفيش نقطة استلام متحددة لك.\nالإدارة تقدر تحددها من صفحة الفنيين.', icon: Icons.storefront_outlined)
            : const TabBarView(children: [_Orders(open: true), _Orders(open: false)]),
      ),
    );
  }
}

class _Orders extends StatelessWidget {
  const _Orders({required this.open});
  final bool open;

  @override
  Widget build(BuildContext context) => AsyncView<Json>(
        load: () async => await Api.instance.get('/workshop', {'pageSize': 100, if (open) 'scope': 'open'}) as Json,
        builder: (context, d, reload) {
          final items = d.list('items').where((o) => _open.contains(o['status']) == open).toList();
          return RefreshIndicator(
            onRefresh: () async => reload(),
            child: items.isEmpty
                ? ListView(children: [const SizedBox(height: 80), EmptyView(open ? 'مفيش ماكينات حالياً' : 'مفيش طلبات منتهية', icon: Icons.storefront_outlined)])
                : ListView.separated(
                    padding: const EdgeInsets.fromLTRB(12, 12, 12, 90),
                    itemCount: items.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (context, i) => WorkshopCard(items[i], onTap: () async {
                      await Navigator.push(context, MaterialPageRoute(builder: (_) => SupWorkshopOrderScreen(id: items[i].intOf('id'))));
                      reload();
                    }),
                  ),
          );
        },
      );
}

class SupWorkshopOrderScreen extends StatefulWidget {
  const SupWorkshopOrderScreen({super.key, required this.id});
  final int id;
  @override
  State<SupWorkshopOrderScreen> createState() => _SupWorkshopOrderScreenState();
}

class _SupWorkshopOrderScreenState extends State<SupWorkshopOrderScreen> {
  final _key = GlobalKey<AsyncViewState<Json>>();
  int get id => widget.id;
  void _reload() => _key.currentState?.reload();

  Future<void> _move(String to, String title, {bool accessories = false}) async {
    final note = await askText(context, title: title, label: accessories ? 'اللي اتسلم معاها (كابل، درج...) - اختياري' : 'ملاحظة (اختياري)', required: false);
    if (note == null || !mounted) return;
    final body = {'status': to, if (note.trim().isNotEmpty) (accessories ? 'accessories' : 'note'): note.trim()};
    try {
      await Api.instance.post('/workshop/$id/status', body);
      if (mounted) showMsg(context, 'الطلب بقى "${workshopStatusLabel[to]}"');
      _reload();
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.status != 409) return showMsg(context, e.message, error: true);
      // التسليم والفاتورة لسه عليها فلوس
      final go = await confirmDialog(context, 'الفاتورة لسه عليها فلوس', '${e.message}\n\nتسلّم برضه؟', confirm: 'تسليم');
      if (!go || !mounted) return;
      if (await runAction(context, () => Api.instance.post('/workshop/$id/status', {...body, 'force': true}), success: 'تم التسليم')) _reload();
    }
  }

  Future<void> _assign() async {
    final t = await pickTechnician(context, title: 'الفني اللي هيصلّح');
    if (t == null || !mounted) return;
    if (await runAction(context, () => Api.instance.patch('/workshop/$id', {'technicianId': t['id']}), success: 'تم التعيين وإبلاغ الفني')) _reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text('صيانة داخلية #$id')),
        body: AsyncView<Json>(
          key: _key,
          load: () async => await Api.instance.get('/workshop/$id') as Json,
          builder: (context, o, reload) {
            final s = o.str('status');
            final m = o.obj('machine') ?? {};
            final c = o.obj('customer') ?? {};
            final tech = o.obj('technician');
            final closed = !_open.contains(s);
            final next = switch (s) {
              'ACCEPTED' => ('RECEIVED', 'استلام الماكينة', Icons.move_to_inbox),
              'RECEIVED' => ('IN_REPAIR', 'جاري الإصلاح', Icons.build),
              'IN_REPAIR' => ('READY', 'جاهزة للاستلام', Icons.check_circle_outline),
              'READY' => ('DELIVERED', 'تسليم للعميل', Icons.handshake_outlined),
              _ => null,
            };
            return RefreshIndicator(
              onRefresh: () async => reload(),
              child: ListView(padding: const EdgeInsets.all(12), children: [
                SectionCard(
                  title: '${m.str('brand')} ${m.str('model')}'.trim(),
                  trailing: StatusChip(workshopStatusLabel[s] ?? '', workshopStatusColor[s] ?? Colors.grey),
                  children: [
                    if (m.str('serialNumber').isNotEmpty) InfoRow('رقم الشاسيه', m.str('serialNumber'), ltr: true),
                    InfoRow('المشكلة', o.str('description')),
                    if (o.str('accessories').isNotEmpty) InfoRow('اتسلم معاها', o.str('accessories')),
                    if (o['estimatedCost'] != null) InfoRow('التكلفة التقريبية', money(o['estimatedCost'])),
                    if (o['dropOffAt'] != null) InfoRow('هيسلّمها', dateFmt(o['dropOffAt'])),
                    if (o['receivedAt'] != null) InfoRow('اتسلمت', dateTimeFmt(o['receivedAt'])),
                    if (o.str('rejectReason').isNotEmpty) InfoRow('سبب الرفض', o.str('rejectReason')),
                  ],
                ),
                const SizedBox(height: 10),
                if (s == 'REQUESTED')
                  Row(children: [
                    Expanded(
                      child: FilledButton.icon(
                        icon: const Icon(Icons.check),
                        label: const Text('موافقة'),
                        onPressed: () async {
                          if (await runAction(context, () => Api.instance.post('/workshop/$id/accept', {}), success: 'تمت الموافقة وإبلاغ العميل')) _reload();
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(foregroundColor: Colors.red),
                        icon: const Icon(Icons.close),
                        label: const Text('رفض'),
                        onPressed: () async {
                          final r = await askText(context, title: 'رفض الطلب', confirm: 'رفض');
                          if (r == null || !context.mounted) return;
                          if (await runAction(context, () => Api.instance.post('/workshop/$id/reject', {'reason': r}), success: 'تم الرفض')) _reload();
                        },
                      ),
                    ),
                  ]),
                if (next != null)
                  FilledButton.icon(
                    icon: Icon(next.$3),
                    label: Text(next.$2),
                    onPressed: () => _move(next.$1, next.$2, accessories: next.$1 == 'RECEIVED'),
                  ),
                const SizedBox(height: 10),
                SectionCard(title: 'الفني', children: [
                  Text(tech?.str('name') ?? 'لسه محدش متعيّن', style: TextStyle(color: tech == null ? Colors.orange.shade800 : null, fontWeight: FontWeight.w600)),
                  if (!closed && s != 'REQUESTED') ...[
                    const SizedBox(height: 6),
                    OutlinedButton.icon(onPressed: _assign, icon: const Icon(Icons.engineering), label: Text(tech == null ? 'تعيين فني' : 'تغيير الفني')),
                  ],
                ]),
                const SizedBox(height: 10),
                SectionCard(title: 'العميل', children: [
                  InfoRow('الاسم', c.str('name')),
                  if (c.str('phone').isNotEmpty)
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: TextButton.icon(onPressed: () => callPhone(c.str('phone')), icon: const Icon(Icons.call), label: Text('اتصال ${c.str('phone')}')),
                    ),
                ]),
                if (o.list('events').isNotEmpty) ...[
                  const SizedBox(height: 10),
                  SectionCard(title: 'السجل', children: [
                    for (final e in o.list('events').reversed)
                      ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(Icons.history, size: 18),
                        title: Text(e.str('note').isNotEmpty ? e.str('note') : (workshopStatusLabel[e['toStatus']] ?? '')),
                        subtitle: Text('${e.obj('actor')?.str('name') ?? ''} · ${dateTimeFmt(e['createdAt'])}'),
                      ),
                  ]),
                ],
                if (!closed) ...[
                  const SizedBox(height: 10),
                  OutlinedButton.icon(
                    icon: const Icon(Icons.note_add_outlined),
                    label: const Text('ملاحظة للعميل'),
                    onPressed: () async {
                      final n = await askText(context, title: 'ملاحظة للعميل', label: 'الملاحظة', confirm: 'إرسال');
                      if (n == null || !context.mounted) return;
                      if (await runAction(context, () => Api.instance.post('/workshop/$id/notes', {'note': n}), success: 'اتبعتت للعميل')) _reload();
                    },
                  ),
                ],
              ]),
            );
          },
        ),
      );
}

/// استلام ماكينة في نقطة الاستلام: بحث عن الماكينة وتسجيلها مستلمة على طول
class ReceiveMachineScreen extends StatefulWidget {
  const ReceiveMachineScreen({super.key});
  @override
  State<ReceiveMachineScreen> createState() => _ReceiveMachineScreenState();
}

class _ReceiveMachineScreenState extends State<ReceiveMachineScreen> {
  final _search = TextEditingController();
  final _desc = TextEditingController();
  final _acc = TextEditingController();
  final _form = NewCustomerForm();
  bool _newCustomer = false;
  List<Json>? _results;
  Json? _machine;
  Json? _tech;
  String? _image;
  bool _busy = false;

  @override
  void dispose() {
    _form.dispose();
    super.dispose();
  }

  Future<void> _lookup() async {
    final q = _search.text.trim();
    if (q.length < 2) return;
    setState(() { _busy = true; _results = null; _machine = null; });
    try {
      final r = await Api.instance.get('/machines', {'search': q, 'status': 'ACTIVE', 'pageSize': '20'}) as Json;
      setState(() {
        _results = r.list('items');
        if (_results!.length == 1) _machine = _results!.first;
      });
      if (_results!.isEmpty && mounted) showMsg(context, 'مفيش ماكينة بالبيانات دي', error: true);
    } on ApiException catch (e) {
      if (mounted) showMsg(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _save() async {
    if (_desc.text.trim().length < 2) return showMsg(context, 'اكتب المشكلة', error: true);
    final loc = Session.instance.user?.obj('location');
    final m = _machine;
    if (_newCustomer) {
      final err = _form.validate();
      if (err != null) return showMsg(context, err, error: true);
    }
    setState(() => _busy = true);
    try {
      final o = await Api.instance.post('/workshop/admin', {
        if (_newCustomer) ...{'newCustomer': _form.customerJson(), 'newMachine': _form.machineJson()}
        else ...{'customerId': m!['customerId'], 'machineId': m['id']},
        'locationId': loc!['id'],
        'status': 'RECEIVED',
        'description': _desc.text.trim(),
        if (_acc.text.trim().isNotEmpty) 'accessories': _acc.text.trim(),
        if (_tech != null) 'technicianId': _tech!['id'],
        if (_image != null) 'images': [_image],
      }) as Json;
      if (mounted) await showNewCustomerLogin(context, o.obj('newCustomer'));
      if (mounted) {
        showMsg(context, _newCustomer ? 'تم تسجيل العميل واستلام الماكينة' : 'تم الاستلام وإبلاغ العميل');
        Navigator.pop(context, o.intOf('id'));
      }
    } on ApiException catch (e) {
      if (mounted) showMsg(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final m = _machine;
    return Scaffold(
      appBar: AppBar(title: const Text('استلام ماكينة')),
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
          NewCustomerFields(form: _form),
          ..._details(),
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
          if (m == null && (_results?.length ?? 0) > 1)
            for (final r in _results!)
              Card(
                child: ListTile(
                  leading: MachineKindIcon(r['kind'] as String?, size: 26),
                  title: Text('${r.str('brand')} ${r.str('model')}'.trim()),
                  subtitle: Text([customerDisplayName(r.obj('customer')), if (r.str('serialNumber').isNotEmpty) r.str('serialNumber')].join(' · ')),
                  onTap: () => setState(() => _machine = r),
                ),
              ),
          if (m != null) ...[
            const SizedBox(height: 12),
            SectionCard(children: [
              InfoRow('الماكينة', '${m.str('brand')} ${m.str('model')}'.trim()),
              if (m.str('serialNumber').isNotEmpty) InfoRow('رقم الشاسيه', m.str('serialNumber'), ltr: true),
              InfoRow('العميل', customerDisplayName(m.obj('customer'))),
              if ((_results?.length ?? 0) > 1) TextButton(onPressed: () => setState(() => _machine = null), child: const Text('اختار ماكينة تانية')),
            ]),
            ..._details(),
          ],
        ],
      ]),
    );
  }

  List<Widget> _details() => [
      const SizedBox(height: 14),
      TextField(controller: _desc, maxLines: 3, decoration: const InputDecoration(labelText: 'المشكلة *')),
      const SizedBox(height: 10),
      TextField(controller: _acc, decoration: const InputDecoration(labelText: 'اتسلم معاها (اختياري)', hintText: 'كابل، درج، خرطوشة...')),
      const SizedBox(height: 10),
      ImagePickField(label: 'صورة الماكينة', value: _image, onChanged: (v) => setState(() => _image = v)),
      const SizedBox(height: 10),
      Card(
        child: ListTile(
          leading: const Icon(Icons.engineering),
          title: Text(_tech?.str('name') ?? 'الفني اللي هيصلّح (اختياري)'),
          trailing: _tech == null ? const Icon(Icons.chevron_left) : IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() => _tech = null)),
          onTap: () async {
            final t = await pickTechnician(context);
            if (t != null) setState(() => _tech = t);
          },
        ),
      ),
      const SizedBox(height: 20),
      FilledButton(onPressed: _busy ? null : _save, child: const Text('تسجيل الاستلام')),
      ];
}
