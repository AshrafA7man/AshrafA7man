import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../push.dart';
import '../theme.dart';
import '../session.dart';
import '../widgets.dart';
import 'change_password_screen.dart';
import '../google_auth.dart';
import '../app_update.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key, this.extra = const []});
  final List<Widget> extra;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: Session.instance,
      builder: (context, _) {
        final u = Session.instance.user ?? {};
        return Scaffold(
          appBar: AppBar(title: const Text('حسابي')),
          body: ListView(padding: const EdgeInsets.all(16), children: [
            SectionCard(children: [
              Row(children: [
                CircleAvatar(radius: 28, backgroundColor: Brand.ice, child: Text(u.str('name').isEmpty ? '?' : u.str('name').substring(0, 1), style: const TextStyle(fontSize: 22, color: Brand.primary, fontWeight: FontWeight.w600))),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(u.str('name'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                    if (u.str('phone').isNotEmpty) Text(u.str('phone'), textDirection: TextDirection.ltr),
                    if (u.str('email').isNotEmpty) Text(u.str('email'), textDirection: TextDirection.ltr),
                  ]),
                ),
              ]),
              if (u.str('companyName').isNotEmpty) InfoRow('الشركة / الجهة', u.str('companyName')),
              if (u.str('address').isNotEmpty) InfoRow('العنوان', u.str('address')),
            ]),
            const SizedBox(height: 12),
            if (Session.instance.role == 'CUSTOMER') const GoogleLinkCard(),
            ...extra,
            Card(
              child: Column(children: [
                if (Session.instance.role == 'CUSTOMER')
                  ListTile(leading: const Icon(Icons.edit), title: const Text('تعديل بياناتي'), onTap: () => _editProfile(context, u)),
                ListTile(
                  leading: const Icon(Icons.notifications_active_outlined),
                  title: const Text('اختبار الإشعارات'),
                  subtitle: const Text('بيفحص الإشعارات ويبعتلك إشعار تجريبي'),
                  onTap: () => _testPush(context),
                ),
                ListTile(
                  leading: const Icon(Icons.lock_reset),
                  title: Text(u['hasPassword'] == false ? 'عمل كلمة سر' : 'تغيير كلمة السر'),
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ChangePasswordScreen())),
                ),
                if (AppUpdate.currentBuild > 0)
                  ListTile(
                    leading: const Icon(Icons.system_update_outlined),
                    title: Text('نسخة التطبيق: ${AppUpdate.currentBuild}'),
                    subtitle: AppUpdate.instance.canCheck ? const Text('دوس عشان تشيك على تحديث') : null,
                    onTap: AppUpdate.instance.canCheck ? () => _checkUpdate(context) : null,
                  ),
                ListTile(
                  leading: const Icon(Icons.logout, color: Colors.red),
                  title: const Text('تسجيل الخروج', style: TextStyle(color: Colors.red)),
                  onTap: () async {
                    if (await confirmDialog(context, 'تسجيل الخروج', 'متأكد إنك عايز تخرج؟', confirm: 'خروج')) {
                      await Session.instance.logout();
                      await GoogleAuth.instance.signOut();
                    }
                  },
                ),
              ]),
            ),
          ]),
        );
      },
    );
  }

  Future<void> _checkUpdate(BuildContext context) async {
    final messenger = ScaffoldMessenger.of(context);
    messenger.showSnackBar(const SnackBar(content: Text('بنشيك على آخر نسخة...')));
    final latest = await AppUpdate.instance.check(force: true);
    messenger.hideCurrentSnackBar();
    if (latest == null) {
      messenger.showSnackBar(const SnackBar(content: Text('مقدرناش نشيك دلوقتي، اتأكد من النت وجرّب تاني')));
    } else if (latest <= AppUpdate.currentBuild) {
      messenger.showSnackBar(const SnackBar(content: Text('عندك آخر نسخة')));
    }
  }

  Future<void> _testPush(BuildContext context) async {
    showDialog<void>(context: context, barrierDismissible: false, builder: (_) => const Center(child: CircularProgressIndicator()));
    final steps = await Push.instance.diagnose();
    if (!context.mounted) return;
    Navigator.pop(context);
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('اختبار الإشعارات'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final (ok, msg) in steps)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(ok ? Icons.check_circle : Icons.error, color: ok ? Colors.green : Colors.red, size: 20),
                  const SizedBox(width: 8),
                  Expanded(child: SelectableText(msg)),
                ]),
              ),
          ]),
        ),
        actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('تمام'))],
      ),
    );
  }

  Future<void> _editProfile(BuildContext context, Json u) async {
    final name = TextEditingController(text: u.str('name'));
    final company = TextEditingController(text: u.str('companyName'));
    final address = TextEditingController(text: u.str('address'));
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تعديل بياناتي'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: name, decoration: const InputDecoration(labelText: 'الاسم')),
            const SizedBox(height: 10),
            TextField(controller: company, decoration: const InputDecoration(labelText: 'الشركة')),
            const SizedBox(height: 10),
            TextField(controller: address, decoration: const InputDecoration(labelText: 'العنوان')),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('رجوع')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('حفظ')),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
    await runAction(context, () async {
      await Api.instance.patch('/auth/me', {
        'name': name.text.trim(),
        'companyName': company.text.trim(),
        'address': address.text.trim(),
      });
      await Session.instance.refresh();
    }, success: 'تم الحفظ');
  }
}
