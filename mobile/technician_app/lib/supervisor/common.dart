import 'package:maintenance_core/maintenance_core.dart';
import 'package:material_ui/material_ui.dart';

/// تحويل المبلغ (بيقبل الأرقام العربي)
double? parseAmount(String text) {
  const ar = '٠١٢٣٤٥٦٧٨٩';
  final raw = text.trim().split('').map((ch) => ar.contains(ch) ? '${ar.indexOf(ch)}' : ch).join().replaceAll('٫', '.');
  return double.tryParse(raw);
}

/// فريق مدير الفنيين (مع النقدية اللي مع كل فني)
Future<List<Json>> loadTeam() async => asList(await Api.instance.get('/cash/team'));

/// اختيار فني من الفريق
Future<Json?> pickTechnician(BuildContext context, {String title = 'اختار الفني'}) async {
  final team = await loadTeam();
  if (!context.mounted) return null;
  if (team.isEmpty) {
    showMsg(context, 'مفيش فنيين في فريقك لسه، الإدارة هي اللي بتحددهم', error: true);
    return null;
  }
  return showModalBottomSheet<Json>(
    context: context,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: ListView(shrinkWrap: true, children: [
        Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 8), child: Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16))),
        for (final t in team)
          ListTile(
            leading: const CircleAvatar(child: Icon(Icons.engineering)),
            title: Text(t.str('name')),
            subtitle: t['active'] == false ? const Text('موقوف') : null,
            enabled: t['active'] != false,
            onTap: () => Navigator.pop(ctx, t),
          ),
      ]),
    ),
  );
}

/// نافذة مبلغ + وصف (استلام نقدية أو صرف عهدة)
Future<({double amount, String note})?> askAmount(
  BuildContext context, {
  required String title,
  required String confirm,
  num? max,
  String? maxHint,
  bool noteRequired = false,
  String noteHint = '',
}) {
  final amount = TextEditingController();
  final note = TextEditingController();
  String? err;
  return showDialog<({double amount, String note})>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setState) => AlertDialog(
        title: Text(title),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (maxHint != null) Text(maxHint, style: const TextStyle(color: Brand.inkMute)),
          const SizedBox(height: 8),
          TextField(
            controller: amount,
            autofocus: true,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(labelText: 'المبلغ *', suffixText: 'ج.م'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: note,
            maxLines: 2,
            decoration: InputDecoration(labelText: noteRequired ? 'الوصف *' : 'ملاحظة (اختياري)', hintText: noteHint),
          ),
          if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(err!, style: const TextStyle(color: Colors.red))),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('إلغاء')),
          FilledButton(
            onPressed: () {
              final a = parseAmount(amount.text);
              if (a == null || a <= 0) return setState(() => err = 'اكتب المبلغ');
              if (max != null && a > max) return setState(() => err = 'المبلغ أكبر من ${money(max)}');
              if (noteRequired && note.text.trim().length < 3) return setState(() => err = 'اكتب الوصف');
              Navigator.pop(ctx, (amount: a, note: note.text.trim()));
            },
            child: Text(confirm),
          ),
        ],
      ),
    ),
  );
}
