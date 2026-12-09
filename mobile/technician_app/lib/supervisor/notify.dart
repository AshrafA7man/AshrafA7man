import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

import 'common.dart';

/// مدير الفنيين يبعت إشعار لفريقه كله أو لفنيين معينين
class SendTeamNotificationScreen extends StatefulWidget {
  const SendTeamNotificationScreen({super.key, this.to});
  /// فني معين (من الخريطة أو صفحة الفني)
  final Json? to;
  @override
  State<SendTeamNotificationScreen> createState() => _SendTeamNotificationScreenState();
}

class _SendTeamNotificationScreenState extends State<SendTeamNotificationScreen> {
  final _title = TextEditingController();
  final _body = TextEditingController();
  late final Set<int> _picked = {if (widget.to != null) widget.to!.intOf('id')};
  late bool _all = widget.to == null;
  bool _busy = false;

  @override
  void dispose() {
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_title.text.trim().length < 2 || _body.text.trim().length < 2) return showMsg(context, 'اكتب العنوان والرسالة', error: true);
    if (!_all && _picked.isEmpty) return showMsg(context, 'اختار فني واحد على الأقل', error: true);
    setState(() => _busy = true);
    final ok = await runAction(
      context,
      () => Api.instance.post('/notifications/team', {
        'title': _title.text.trim(),
        'body': _body.text.trim(),
        if (!_all) 'userIds': _picked.toList(),
      }),
      success: 'اتبعت الإشعار',
    );
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.to == null ? 'إشعار للفريق' : 'إشعار لـ ${widget.to!.str('name')}')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          TextField(controller: _title, maxLength: 120, decoration: const InputDecoration(labelText: 'العنوان', hintText: 'مثلاً: اجتماع بكرة')),
          const SizedBox(height: 8),
          TextField(controller: _body, maxLength: 1000, minLines: 3, maxLines: 6, decoration: const InputDecoration(labelText: 'الرسالة')),
          const SizedBox(height: 8),
          if (widget.to == null) ...[
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('لكل الفريق'),
              value: _all,
              onChanged: (v) => setState(() => _all = v),
            ),
            if (!_all)
              FutureBuilder<List<Json>>(
                future: loadTeam(),
                builder: (context, snap) {
                  if (!snap.hasData) return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()));
                  final team = snap.data!;
                  if (team.isEmpty) return const EmptyView('مفيش فنيين في فريقك', icon: Icons.groups_outlined);
                  return Card(
                    child: Column(children: [
                      for (final t in team)
                        CheckboxListTile(
                          title: Text(t.str('name')),
                          value: _picked.contains(t.intOf('id')),
                          onChanged: (v) => setState(() => v == true ? _picked.add(t.intOf('id')) : _picked.remove(t.intOf('id'))),
                        ),
                    ]),
                  );
                },
              ),
          ],
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: _busy ? null : _send,
            icon: const Icon(Icons.send),
            label: const Text('إرسال'),
          ),
        ]),
      );
}
