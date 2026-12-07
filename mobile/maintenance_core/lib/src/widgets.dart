import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';

void showMsg(BuildContext context, String text, {bool error = false}) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text), backgroundColor: error ? Colors.red.shade700 : null));
}

/// تنفيذ عملية مع عرض الخطأ لو فشلت. بيرجع true لو نجحت.
Future<bool> runAction(BuildContext context, Future<void> Function() fn, {String? success}) async {
  try {
    await fn();
    if (context.mounted && success != null) showMsg(context, success);
    return true;
  } catch (e) {
    if (context.mounted) showMsg(context, e.toString(), error: true);
    return false;
  }
}

class StatusChip extends StatelessWidget {
  const StatusChip(this.label, this.color, {super.key});
  final String label;
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
        decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20)),
        child: Text(label, style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.w600)),
      );
}

/// عرض بيانات بتتحمل من السيرفر مع حالات التحميل والخطأ والسحب للتحديث
class AsyncView<T> extends StatefulWidget {
  const AsyncView({super.key, required this.load, required this.builder});
  final Future<T> Function() load;
  final Widget Function(BuildContext context, T data, Future<void> Function() reload) builder;
  @override
  State<AsyncView<T>> createState() => AsyncViewState<T>();
}

class AsyncViewState<T> extends State<AsyncView<T>> {
  T? _data;
  Object? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    reload();
  }

  Future<void> reload() async {
    setState(() {
      _loading = _data == null;
      _error = null;
    });
    try {
      final d = await widget.load();
      if (mounted) setState(() => _data = d);
    } catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null && _data == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.cloud_off, size: 48, color: Colors.grey),
            const SizedBox(height: 12),
            Text(_error.toString(), textAlign: TextAlign.center),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: reload, child: const Text('إعادة المحاولة')),
          ]),
        ),
      );
    }
    return RefreshIndicator(onRefresh: reload, child: widget.builder(context, _data as T, reload));
  }
}

class EmptyView extends StatelessWidget {
  const EmptyView(this.text, {super.key, this.icon = Icons.inbox_outlined});
  final String text;
  final IconData icon;
  @override
  Widget build(BuildContext context) => ListView(children: [
        const SizedBox(height: 100),
        Icon(icon, size: 56, color: Colors.grey.shade400),
        const SizedBox(height: 12),
        Text(text, textAlign: TextAlign.center, style: TextStyle(color: Colors.grey.shade600)),
      ]);
}

class SectionCard extends StatelessWidget {
  const SectionCard({super.key, this.title, required this.children, this.trailing});
  final String? title;
  final List<Widget> children;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (title != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(children: [
                  Expanded(child: Text(title!, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15))),
                  ?trailing,
                ]),
              ),
            ...children,
          ]),
        ),
      );
}

class InfoRow extends StatelessWidget {
  const InfoRow(this.label, this.value, {super.key, this.ltr = false});
  final String label;
  final String value;
  final bool ltr;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(width: 110, child: Text(label, style: TextStyle(color: Colors.grey.shade600))),
          Expanded(child: Text(value, textDirection: ltr ? TextDirection.ltr : null, textAlign: TextAlign.start, style: const TextStyle(fontWeight: FontWeight.w600))),
        ]),
      );
}

/// صورة من السيرفر (بتتفتح كاملة لما تضغط عليها)
class NetImage extends StatelessWidget {
  const NetImage(this.path, {super.key, this.size = 90});
  final String? path;
  final double size;
  @override
  Widget build(BuildContext context) {
    if (path == null || path!.isEmpty) return const SizedBox.shrink();
    final url = Api.instance.fileUrl(path);
    return GestureDetector(
      onTap: () => Navigator.of(context).push(MaterialPageRoute(
        builder: (_) => Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(backgroundColor: Colors.black),
          body: Center(child: InteractiveViewer(child: Image.network(url))),
        ),
      )),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: Image.network(url, width: size, height: size, fit: BoxFit.cover,
            errorBuilder: (_, _, _) => Container(width: size, height: size, color: Colors.grey.shade200, child: const Icon(Icons.broken_image))),
      ),
    );
  }
}

/// اختيار صورة من الكاميرا أو المعرض ورفعها على السيرفر
class ImagePickField extends StatefulWidget {
  const ImagePickField({super.key, required this.label, this.value, required this.onChanged});
  final String label;
  final String? value;
  final ValueChanged<String?> onChanged;
  @override
  State<ImagePickField> createState() => _ImagePickFieldState();
}

class _ImagePickFieldState extends State<ImagePickField> {
  bool _busy = false;

  Future<void> _pick(ImageSource src) async {
    final x = await ImagePicker().pickImage(source: src, imageQuality: 70, maxWidth: 1600);
    if (x == null) return;
    setState(() => _busy = true);
    try {
      widget.onChanged(await Api.instance.upload(x));
    } catch (e) {
      if (mounted) showMsg(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Row(children: [
      if (widget.value != null && widget.value!.isNotEmpty) ...[
        Stack(children: [
          NetImage(widget.value, size: 72),
          PositionedDirectional(
            top: 0,
            end: 0,
            child: InkWell(onTap: () => widget.onChanged(null), child: const CircleAvatar(radius: 11, backgroundColor: Colors.black54, child: Icon(Icons.close, size: 14, color: Colors.white))),
          ),
        ]),
        const SizedBox(width: 10),
      ],
      Expanded(
        child: _busy
            ? const Row(children: [SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)), SizedBox(width: 10), Text('جاري الرفع...')])
            : Wrap(spacing: 8, runSpacing: 8, children: [
                OutlinedButton.icon(onPressed: () => _pick(ImageSource.camera), icon: const Icon(Icons.photo_camera), label: Text(widget.label)),
                IconButton.outlined(onPressed: () => _pick(ImageSource.gallery), icon: const Icon(Icons.photo_library), tooltip: 'من المعرض'),
              ]),
      ),
    ]);
  }
}

/// نافذة إدخال نص (سبب / ملاحظة)
/// required = false: يقبل فاضي (بيرجع '' لو الشخص أكّد من غير ما يكتب)
Future<String?> askText(BuildContext context, {required String title, String label = 'السبب', String confirm = 'تأكيد', bool required = true}) {
  final c = TextEditingController();
  return showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: TextField(controller: c, autofocus: true, maxLines: 3, decoration: InputDecoration(labelText: label)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('رجوع')),
        FilledButton(
          onPressed: () {
            if (!required || c.text.trim().length >= 2) Navigator.pop(ctx, c.text.trim());
          },
          child: Text(confirm),
        ),
      ],
    ),
  );
}

Future<bool> confirmDialog(BuildContext context, String title, String body, {String confirm = 'تأكيد'}) async {
  final r = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: Text(body),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('رجوع')),
        FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(confirm)),
      ],
    ),
  );
  return r == true;
}

Future<void> callPhone(String? phone) async {
  if (phone == null || phone.isEmpty) return;
  await launchUrl(Uri(scheme: 'tel', path: phone));
}
