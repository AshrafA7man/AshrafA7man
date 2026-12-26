import 'package:intl/intl.dart';

final _money = NumberFormat('#,##0.##', 'en');

String money(dynamic v) => '${_money.format(double.tryParse(v?.toString() ?? '') ?? 0)} ج.م';
String numFmt(dynamic v) => NumberFormat('#,##0', 'en').format(num.tryParse(v?.toString() ?? '') ?? 0);

DateTime? parseDate(dynamic v) => v == null ? null : DateTime.tryParse(v.toString())?.toLocal();

String dateFmt(dynamic v) {
  final d = parseDate(v);
  return d == null ? '—' : DateFormat('d MMM yyyy', 'ar').format(d);
}

String dateTimeFmt(dynamic v) {
  final d = parseDate(v);
  return d == null ? '—' : DateFormat('d MMM yyyy - h:mm a', 'ar').format(d);
}

/// اسم العميل الأساسي: اسم الجهة/الشركة لو موجود، وإلا اسم الشخص.
/// بياخد Json بتاع العميل (بـ name و companyName).
String customerDisplayName(Map<String, dynamic>? c) {
  if (c == null) return '';
  final company = (c['companyName']?.toString() ?? '').trim();
  final name = (c['name']?.toString() ?? '').trim();
  return company.isNotEmpty ? company : name;
}

/// اسم الشخص المسؤول: بيترجع تحت اسم الجهة لو فيه جهة، وإلا فاضي.
String customerContactName(Map<String, dynamic>? c) {
  if (c == null) return '';
  final company = (c['companyName']?.toString() ?? '').trim();
  final name = (c['name']?.toString() ?? '').trim();
  return company.isNotEmpty ? name : '';
}
