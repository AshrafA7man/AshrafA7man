import 'theme.dart';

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
const paymentMethodLabel = {'CASH': 'كاش', 'VODAFONE_CASH': 'فودافون كاش', 'INSTAPAY': 'إنستاباي', 'BANK_TRANSFER': 'تحويل بنكي', 'OTHER': 'أخرى'};
const invoiceStatusLabel = {'UNPAID': 'غير مدفوعة', 'PAID': 'مدفوعة', 'CANCELLED': 'ملغية'};
const invoiceTypeLabel = {'SERVICE': 'صيانة / حبر', 'RENTAL': 'إيجار'};
const custodyTypeLabel = {'ISSUE': 'صرف', 'RETURN': 'مرتجع', 'CONSUME': 'خصم بفاتورة', 'REVERSE': 'إرجاع (إلغاء فاتورة)'};
const cashTypeLabel = {'COLLECT': 'تحصيل', 'HANDOVER': 'تسليم للإدارة', 'REVERSE': 'إلغاء تحصيل'};

const customerTypeLabel = {'INDIVIDUAL': 'فردي', 'GOVERNMENT': 'حكومي', 'COMMERCIAL': 'تجاري', 'OTHER': 'أخرى'};

String customerTypeText(dynamic type, dynamic other) {
  if (type == null) return 'غير محدد';
  if (type == 'OTHER' && (other?.toString() ?? '').isNotEmpty) return 'أخرى: $other';
  return customerTypeLabel[type] ?? 'غير محدد';
}

const ticketStatusColor = {
  'NEW': Brand.danger,
  'ASSIGNED': Brand.primary,
  'IN_PROGRESS': Brand.progress,
  'DONE': Brand.warning,
  'CLOSED': Brand.success,
  'CANCELLED': Brand.inkMute,
};
const machineStatusColor = {'PENDING': Brand.warning, 'ACTIVE': Brand.success, 'REJECTED': Brand.danger, 'INACTIVE': Brand.inkMute};
const invoiceStatusColor = {'UNPAID': Brand.warning, 'PAID': Brand.success, 'CANCELLED': Brand.inkMute};
const ownershipColor = {'OWNED': Brand.inkMute, 'WARRANTY': Brand.primary, 'RENTAL': Brand.progress};
