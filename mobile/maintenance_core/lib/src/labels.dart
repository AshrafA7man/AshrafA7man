import 'theme.dart';

const ownershipLabel = {'OWNED': 'ملك', 'WARRANTY': 'ضمان'};
const machineStatusLabel = {'PENDING': 'قيد المراجعة', 'ACTIVE': 'مفعّلة', 'REJECTED': 'مرفوضة', 'INACTIVE': 'موقوفة'};
const ticketTypeLabel = {'MAINTENANCE': 'صيانة'};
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
const invoiceTypeLabel = {'SERVICE': 'صيانة'};
const custodyTypeLabel = {'ISSUE': 'صرف', 'RETURN': 'مرتجع', 'CONSUME': 'خصم بفاتورة', 'REVERSE': 'إرجاع (إلغاء فاتورة)'};
const cashTypeLabel = {'COLLECT': 'تحصيل', 'HANDOVER': 'تسليم للإدارة', 'REVERSE': 'إلغاء تحصيل', 'ADVANCE': 'عهدة نقدية', 'EXPENSE': 'مصروف'};

/// حركات بتزوّد النقدية اللي مع الفني
bool cashIn(Object? type) => type == 'COLLECT' || type == 'ADVANCE';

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
const ownershipColor = {'OWNED': Brand.inkMute, 'WARRANTY': Brand.primary};

const workshopStatusLabel = {
  'REQUESTED': 'في انتظار الموافقة',
  'ACCEPTED': 'سلّم الماكينة في المكان',
  'RECEIVED': 'الماكينة اتسلمت',
  'IN_REPAIR': 'جاري الإصلاح',
  'READY': 'جاهزة للاستلام',
  'DELIVERED': 'اتسلمت لك',
  'REJECTED': 'مرفوض',
  'CANCELLED': 'ملغي',
};
const workshopStatusColor = {
  'REQUESTED': Brand.danger,
  'ACCEPTED': Brand.warning,
  'RECEIVED': Brand.primary,
  'IN_REPAIR': Brand.progress,
  'READY': Brand.success,
  'DELIVERED': Brand.inkMute,
  'REJECTED': Brand.inkMute,
  'CANCELLED': Brand.inkMute,
};
const depositStatusLabel = {'PENDING': 'في انتظار المراجعة', 'APPROVED': 'مؤكَّد', 'REJECTED': 'مرفوض', 'REFUNDED': 'اترد'};
const depositStatusColor = {'PENDING': Brand.warning, 'APPROVED': Brand.success, 'REJECTED': Brand.danger, 'REFUNDED': Brand.inkMute};
