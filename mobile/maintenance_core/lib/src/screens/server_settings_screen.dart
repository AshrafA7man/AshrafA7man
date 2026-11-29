import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../widgets.dart';

/// تغيير عنوان السيرفر بدون إعادة بناء التطبيق (مفيد للتجربة)
class ServerSettingsScreen extends StatefulWidget {
  const ServerSettingsScreen({super.key});
  @override
  State<ServerSettingsScreen> createState() => _ServerSettingsScreenState();
}

class _ServerSettingsScreenState extends State<ServerSettingsScreen> {
  final _c = TextEditingController(text: Api.instance.baseUrl);
  bool _busy = false;

  Future<void> _save() async {
    final url = _c.text.trim();
    if (!url.startsWith('http')) {
      showMsg(context, 'العنوان لازم يبدأ بـ http:// أو https://', error: true);
      return;
    }
    setState(() => _busy = true);
    final old = Api.instance.baseUrl;
    await Api.instance.setBaseUrl(url);
    try {
      await Api.instance.get('/health');
      if (mounted) {
        showMsg(context, 'تم الاتصال بالسيرفر بنجاح');
        Navigator.pop(context);
      }
    } catch (e) {
      await Api.instance.setBaseUrl(old);
      if (mounted) showMsg(context, 'تعذّر الاتصال: $e', error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('إعدادات السيرفر')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          TextField(controller: _c, textDirection: TextDirection.ltr, keyboardType: TextInputType.url, decoration: const InputDecoration(labelText: 'عنوان السيرفر', hintText: 'https://example.com')),
          const SizedBox(height: 8),
          Text('الافتراضي: ${Api.instance.defaultUrl}', textDirection: TextDirection.ltr, textAlign: TextAlign.end, style: const TextStyle(color: Colors.grey, fontSize: 12)),
          const SizedBox(height: 16),
          FilledButton(onPressed: _busy ? null : _save, child: Text(_busy ? 'جاري الاختبار...' : 'حفظ واختبار الاتصال')),
          TextButton(onPressed: () => _c.text = Api.instance.defaultUrl, child: const Text('استرجاع الافتراضي')),
        ]),
      );
}
