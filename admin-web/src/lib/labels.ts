import type { Audience, DepositStatus, InvoiceStatus, InvoiceType, ItemKind, MachineKind, MachineStatus, Ownership, TicketStatus, TicketType, WorkshopStatus } from './types';

export const machineKindLabel: Record<MachineKind, string> = { COPIER: 'ماكينة تصوير', PRINTER: 'طابعة', MULTIFUNCTION: 'مالتي فانكشن' };
export const machineKindHint: Record<MachineKind, string> = { COPIER: 'فوتوكوبي - تصوير مستندات', PRINTER: 'طباعة من الكمبيوتر', MULTIFUNCTION: 'طباعة + تصوير + سكانر' };
export const ownershipLabel: Record<Ownership, string> = { OWNED: 'ملك العميل', WARRANTY: 'ضمان' };
export const machineStatusLabel: Record<MachineStatus, string> = {
  PENDING: 'قيد المراجعة', ACTIVE: 'مفعّلة', REJECTED: 'مرفوضة', INACTIVE: 'موقوفة',
};
export const ticketTypeLabel: Record<TicketType, string> = { MAINTENANCE: 'صيانة' };
export const ticketStatusLabel: Record<TicketStatus, string> = {
  NEW: 'جديد', ASSIGNED: 'تم التعيين', IN_PROGRESS: 'جاري العمل', DONE: 'بانتظار موافقة العميل', CLOSED: 'مغلق', CANCELLED: 'ملغي',
};
export const invoiceStatusLabel: Record<InvoiceStatus, string> = { UNPAID: 'غير مدفوعة', PAID: 'مدفوعة', CANCELLED: 'ملغية' };
export const invoiceTypeLabel: Record<InvoiceType, string> = { SERVICE: 'صيانة' };
export const itemKindLabel: Record<ItemKind, string> = { PART: 'قطعة غيار', INK: 'حبر', OTHER: 'أخرى' };
export const custodyTypeLabel: Record<string, string> = {
  ISSUE: 'صرف', RETURN: 'مرتجع', CONSUME: 'خصم بفاتورة', REVERSE: 'إرجاع (إلغاء فاتورة)',
  TRANSFER_IN: 'استلام', TRANSFER_OUT: 'تسليم', PURCHASE: 'شراء',
};
/** حركة العهدة بتزوّد الكمية اللي مع الفني */
export const custodyIn = (type: string) => ['ISSUE', 'REVERSE', 'TRANSFER_IN', 'PURCHASE'].includes(type);
export const roleLabel: Record<string, string> = { ADMIN: 'الإدارة', TECHNICIAN: 'فني', SUPERVISOR: 'مدير فنيين', CUSTOMER: 'عميل' };
export const cashTypeLabel: Record<string, string> = { COLLECT: 'تحصيل', HANDOVER: 'تسليم للإدارة', REVERSE: 'إلغاء تحصيل', ADVANCE: 'عهدة نقدية', EXPENSE: 'مصروف', RECEIVE: 'استلام من فني', GIVE: 'عهدة لفني' };
/** حركات بتزوّد النقدية اللي مع الفني */
export const cashIn = (type: string) => type === 'COLLECT' || type === 'ADVANCE' || type === 'RECEIVE';

export type Tone = 'gray' | 'blue' | 'amber' | 'green' | 'red' | 'violet';

export const ticketStatusTone: Record<TicketStatus, Tone> = {
  NEW: 'red', ASSIGNED: 'blue', IN_PROGRESS: 'violet', DONE: 'amber', CLOSED: 'green', CANCELLED: 'gray',
};
export const machineStatusTone: Record<MachineStatus, Tone> = { PENDING: 'amber', ACTIVE: 'green', REJECTED: 'red', INACTIVE: 'gray' };
export const invoiceStatusTone: Record<InvoiceStatus, Tone> = { UNPAID: 'amber', PAID: 'green', CANCELLED: 'gray' };
export const ownershipTone: Record<Ownership, Tone> = { OWNED: 'gray', WARRANTY: 'blue' };

export const audienceLabel: Record<Audience, string> = {
  ALL_TECHNICIANS: 'كل الفنيين ومديرينهم', ALL_CUSTOMERS: 'كل العملاء', EVERYONE: 'الفنيين والعملاء', SELECTED: 'أشخاص محددين',
};

export const paymentMethodLabel: Record<string, string> = {
  CASH: 'كاش', VODAFONE_CASH: 'فودافون كاش / محفظة', INSTAPAY: 'إنستاباي', BANK_TRANSFER: 'تحويل بنكي', OTHER: 'أخرى',
};

export const workshopStatusLabel: Record<WorkshopStatus, string> = {
  REQUESTED: 'في انتظار الموافقة', ACCEPTED: 'في انتظار تسليم الماكينة', RECEIVED: 'الماكينة اتسلمت', IN_REPAIR: 'جاري الإصلاح',
  READY: 'جاهزة للاستلام', DELIVERED: 'اتسلمت للعميل', REJECTED: 'مرفوض', CANCELLED: 'ملغي',
};
export const workshopStatusTone: Record<WorkshopStatus, Tone> = {
  REQUESTED: 'red', ACCEPTED: 'amber', RECEIVED: 'blue', IN_REPAIR: 'violet', READY: 'green', DELIVERED: 'gray', REJECTED: 'gray', CANCELLED: 'gray',
};
/** الخطوة الجاية في الصيانة الداخلية */
export const workshopNext: Partial<Record<WorkshopStatus, { status: WorkshopStatus; label: string }>> = {
  ACCEPTED: { status: 'RECEIVED', label: 'تسجيل استلام الماكينة' },
  RECEIVED: { status: 'IN_REPAIR', label: 'بدء الإصلاح' },
  IN_REPAIR: { status: 'READY', label: 'جاهزة للاستلام' },
  READY: { status: 'DELIVERED', label: 'تسليم للعميل' },
};
export const depositStatusLabel: Record<DepositStatus, string> = { PENDING: 'في انتظار المراجعة', APPROVED: 'مؤكَّد', REJECTED: 'مرفوض', REFUNDED: 'اترد' };
export const depositStatusTone: Record<DepositStatus, Tone> = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red', REFUNDED: 'gray' };
