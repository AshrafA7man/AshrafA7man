import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'machine_kind.dart';

/// صورة موديل الماكينة، ولو مفيش صورة أيقونة النوع
class ModelThumb extends StatelessWidget {
  const ModelThumb({super.key, this.url, this.kind, this.size = 48});
  final String? url;
  final String? kind;
  final double size;

  @override
  Widget build(BuildContext context) {
    final color = Theme.of(context).colorScheme.primary;
    final icon = Center(child: MachineKindIcon(kind, size: size * .6, color: color));
    return Container(
      width: size,
      height: size,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: Colors.grey.shade300),
      ),
      child: url == null || url!.isEmpty
          ? icon
          : Image.network(Api.instance.fileUrl(url), fit: BoxFit.contain, errorBuilder: (_, _, _) => icon),
    );
  }
}

/// يفتح قايمة الموديلات للبحث والاختيار. بيرجع الموديل المختار أو null.
Future<Json?> pickMachineModel(BuildContext context) =>
    Navigator.of(context).push<Json>(MaterialPageRoute(builder: (_) => const ModelPickerScreen()));

class ModelPickerScreen extends StatefulWidget {
  const ModelPickerScreen({super.key});
  @override
  State<ModelPickerScreen> createState() => _ModelPickerScreenState();
}

class _ModelPickerScreenState extends State<ModelPickerScreen> {
  List<Json>? _all;
  Object? _error;
  String _q = '';
  String? _kind;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final d = await Api.instance.get('/machine-models') as List;
      if (mounted) setState(() => _all = d.map((e) => Map<String, dynamic>.from(e as Map)).toList());
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  /// كل كلمة لازم تكون في الماركة أو الموديل: "kyocera 4002" أو "4002"
  bool _match(Json m) {
    if (_kind != null && m['kind'] != _kind) return false;
    final hay = '${m.str('brand')} ${m.str('model')}'.toLowerCase();
    return _q.toLowerCase().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).every(hay.contains);
  }

  @override
  Widget build(BuildContext context) {
    final items = (_all ?? const <Json>[]).where(_match).toList();
    final notFound = Padding(
      padding: const EdgeInsets.all(16),
      child: OutlinedButton.icon(
        icon: const Icon(Icons.edit_outlined),
        label: const Text('مش لاقيها؟ اكتب الماركة والموديل بإيدك'),
        onPressed: () => Navigator.pop(context),
      ),
    );
    return Scaffold(
      appBar: AppBar(title: const Text('اختار الماكينة')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            autofocus: true,
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'ابحث بالماركة أو الموديل، مثلاً: 4002'),
            onChanged: (v) => setState(() => _q = v),
          ),
        ),
        SizedBox(
          height: 48,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
            for (final k in <String?>[null, ...machineKinds])
              Padding(
                padding: const EdgeInsetsDirectional.only(end: 6),
                child: ChoiceChip(
                  label: Text(k == null ? 'الكل' : machineKindLabel[k]!),
                  selected: _kind == k,
                  onSelected: (_) => setState(() => _kind = k),
                ),
              ),
          ]),
        ),
        Expanded(
          child: _all == null
              ? (_error == null
                  ? const Center(child: CircularProgressIndicator())
                  : Center(
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        const Text('مقدرناش نحمّل القايمة'),
                        TextButton(onPressed: _load, child: const Text('حاول تاني')),
                        notFound,
                      ]),
                    ))
              : ListView.separated(
                  itemCount: items.length + 1,
                  separatorBuilder: (_, _) => const Divider(height: 1),
                  itemBuilder: (context, i) {
                    if (i == items.length) {
                      return Column(children: [
                        if (items.isEmpty)
                          const Padding(padding: EdgeInsets.only(top: 24), child: Text('مفيش موديل بالاسم ده في القايمة')),
                        notFound,
                      ]);
                    }
                    final m = items[i];
                    return ListTile(
                      leading: ModelThumb(url: m['imageUrl'] as String?, kind: m['kind'] as String?, size: 52),
                      title: Text('${m.str('brand')} ${m.str('model')}', textDirection: TextDirection.ltr, textAlign: TextAlign.right),
                      subtitle: Text(machineKindLabel[m['kind']] ?? ''),
                      onTap: () => Navigator.pop(context, m),
                    );
                  },
                ),
        ),
      ]),
    );
  }
}
