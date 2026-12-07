import type { Audience, CustomerType, InvoiceStatus, InvoiceType, ItemKind, MachineStatus, Ownership, TicketStatus, TicketType } from './types';

export const ownershipLabel: Record<Ownership, string> = { OWNED: 'ملك العميل', WARRANTY: 'ضمان', RENTAL: 'إيجار' };
export const machineStatusLabel: Record<MachineStatus, string> = {
  PENDING: 'قيد المراجعة', ACTIVE: 'مفعّلة', REJECTED: 'مرفوضة', INACTIVE: 'موقوفة',
};
export const ticketTypeLabel: Record<TicketType, string> = { MAINTENANCE: 'صيانة', INK: 'حبر' };
export const ticketStatusLabel: Record<TicketStatus, string> = {
  NEW: 'جديد', ASSIGNED: 'تم التعيين', IN_PROGRESS: 'جاري العمل', DONE: 'بانتظار موافقة العميل', CLOSED: 'مغلق', CANCELLED: 'ملغي',
};
export const invoiceStatusLabel: Record<InvoiceStatus, string> = { UNPAID: 'غير مدفوعة', PAID: 'مدفوعة', CANCELLED: 'ملغية' };
export const invoiceTypeLabel: Record<InvoiceType, string> = { SERVICE: 'صيانة / حبر', RENTAL: 'إيجار' };
export const itemKindLabel: Record<ItemKind, string> = { PART: 'قطعة غيار', INK: 'حبر', OTHER: 'أخرى' };
export const custodyTypeLabel: Record<string, string> = { ISSUE: 'صرف', RETURN: 'مرتجع', CONSUME: 'خصم بفاتورة', REVERSE: 'إرجاع (إلغاء فاتورة)' };
export const cashTypeLabel: Record<string, string> = { COLLECT: 'تحصيل', HANDOVER: 'تسليم للإدارة', REVERSE: 'إلغاء تحصيل' };

export type Tone = 'gray' | 'blue' | 'amber' | 'green' | 'red' | 'violet';

export const ticketStatusTone: Record<TicketStatus, Tone> = {
  NEW: 'red', ASSIGNED: 'blue', IN_PROGRESS: 'violet', DONE: 'amber', CLOSED: 'green', CANCELLED: 'gray',
};
export const machineStatusTone: Record<MachineStatus, Tone> = { PENDING: 'amber', ACTIVE: 'green', REJECTED: 'red', INACTIVE: 'gray' };
export const invoiceStatusTone: Record<InvoiceStatus, Tone> = { UNPAID: 'amber', PAID: 'green', CANCELLED: 'gray' };
export const ownershipTone: Record<Ownership, Tone> = { OWNED: 'gray', WARRANTY: 'blue', RENTAL: 'violet' };

export const customerTypeLabel: Record<CustomerType, string> = { INDIVIDUAL: 'فردي', GOVERNMENT: 'حكومي', COMMERCIAL: 'تجاري', OTHER: 'أخرى' };
export const customerTypeTone: Record<CustomerType, Tone> = { INDIVIDUAL: 'gray', GOVERNMENT: 'violet', COMMERCIAL: 'blue', OTHER: 'amber' };
export const audienceLabel: Record<Audience, string> = {
  ALL_TECHNICIANS: 'كل الفنيين', ALL_CUSTOMERS: 'كل العملاء', EVERYONE: 'الفنيين والعملاء', SELECTED: 'أشخاص محددين',
};

/** نص التصنيف للعرض: لو "أخرى" بيعرض اللي العميل كتبه */
export const customerTypeText = (t?: CustomerType | null, other?: string | null) =>
  !t ? 'غير محدد' : t === 'OTHER' && other ? `أخرى: ${other}` : customerTypeLabel[t];

export const paymentMethodLabel: Record<string, string> = {
  CASH: 'كاش', VODAFONE_CASH: 'فودافون كاش / محفظة', INSTAPAY: 'إنستاباي', BANK_TRANSFER: 'تحويل بنكي', OTHER: 'أخرى',
};
