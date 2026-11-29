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
