import 'package:material_ui/material_ui.dart';

const ownershipLabel = {'OWNED': 'ملك', 'WARRANTY': 'ضمان', 'RENTAL': 'إيجار'};
const machineStatusLabel = {'PENDING': 'قيد المراجعة', 'ACTIVE': 'مفعّلة', 'REJECTED': 'مرفوضة', 'INACTIVE': 'موقوفة'};
const ticketTypeLabel = {'MAINTENANCE': 'صيانة', 'INK': 'حبر'};
const ticketStatusLabel = {
  'NEW': 'جديد',
  'ASSIGNED': 'تم تحديد فني',
  'IN_PROGRESS': 'جاري العمل',
  'DONE': 'بانتظار موافقة العميل',
  'CLOSED': 'مغلق',
  'CANCELLED': 'ملغي',
};
const invoiceStatusLabel = {'UNPAID': 'غير مدفوعة', 'PAID': 'مدفوعة', 'CANCELLED': 'ملغية'};
const invoiceTypeLabel = {'SERVICE': 'صيانة / حبر', 'RENTAL': 'إيجار'};
const custodyTypeLabel = {'ISSUE': 'صرف', 'RETURN': 'مرتجع', 'CONSUME': 'خصم بفاتورة', 'REVERSE': 'إرجاع (إلغاء فاتورة)'};
const cashTypeLabel = {'COLLECT': 'تحصيل', 'HANDOVER': 'تسليم للإدارة', 'REVERSE': 'إلغاء تحصيل'};

const ticketStatusColor = {
  'NEW': Colors.red,
  'ASSIGNED': Colors.blue,
  'IN_PROGRESS': Colors.deepPurple,
  'DONE': Colors.orange,
  'CLOSED': Colors.green,
  'CANCELLED': Colors.grey,
};
const machineStatusColor = {'PENDING': Colors.orange, 'ACTIVE': Colors.green, 'REJECTED': Colors.red, 'INACTIVE': Colors.grey};
const invoiceStatusColor = {'UNPAID': Colors.orange, 'PAID': Colors.green, 'CANCELLED': Colors.grey};
const ownershipColor = {'OWNED': Colors.blueGrey, 'WARRANTY': Colors.blue, 'RENTAL': Colors.deepPurple};
