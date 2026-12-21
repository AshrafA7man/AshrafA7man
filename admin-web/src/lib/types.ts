export type Role = 'ADMIN' | 'TECHNICIAN' | 'CUSTOMER' | 'SUPERVISOR';
export type Ownership = 'OWNED' | 'WARRANTY';
export type MachineKind = 'COPIER' | 'PRINTER' | 'MULTIFUNCTION';
export type MachineStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'INACTIVE';
export type TicketType = 'MAINTENANCE';
export type TicketStatus = 'NEW' | 'ASSIGNED' | 'IN_PROGRESS' | 'DONE' | 'CLOSED' | 'CANCELLED';
export type InvoiceStatus = 'UNPAID' | 'PAID' | 'CANCELLED';
export type InvoiceType = 'SERVICE';
export type ItemKind = 'PART' | 'INK' | 'OTHER';

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number; pages: number }

export type Audience = 'ALL_TECHNICIANS' | 'ALL_CUSTOMERS' | 'EVERYONE' | 'SELECTED';

export interface User {
  id: number; role: Role; name: string; email?: string | null; phone?: string | null;
  address?: string | null; companyName?: string | null; active: boolean; mustChangePassword: boolean; createdAt: string;
  trackLocation?: boolean; deletedAt?: string | null; googleEmail?: string | null;
  /** للفني: مدير الفنيين بتاعه، ولمدير الفنيين: نقطة الاستلام وفريقه */
  supervisors?: { id: number; name: string }[]; location?: { id: number; name: string } | null;
  teamCount?: number; team?: { id: number; name: string; active: boolean }[];
}
export interface Brief { id: number; name: string; phone?: string | null; email?: string | null }

export interface Reading {
  id: number; machineId: number; counter: number; imageUrl?: string | null; notes?: string | null;
  createdAt: string; uploadedBy?: Brief; ticketId?: number | null;
}
export interface Machine {
  id: number; customerId: number; brand?: string | null; model: string; kind?: MachineKind | null; serialNumber: string | null;
  ownership: Ownership; status: MachineStatus; rejectReason?: string | null;
  warrantyStart?: string | null; warrantyEnd?: string | null; location?: string | null; lat?: number | null; lng?: number | null; locationSetAt?: string | null; notes?: string | null;
  testSheetUrl?: string | null; createdAt: string; customer?: Brief & { address?: string | null };
  underWarranty?: boolean; meterReadings?: Reading[];
  catalogId?: number | null; catalog?: { id: number; imageUrl?: string | null } | null;
}
/** موديل من قايمة الموديلات (جاية من دفترة) */
export interface MachineModel {
  id: number; brand: string; model: string; kind: MachineKind; imageUrl?: string | null;
  daftraId?: number | null; active: boolean; _count?: { machines: number };
}
export interface TicketEvent {
  id: number; fromStatus?: TicketStatus | null; toStatus?: TicketStatus | null; note?: string | null;
  createdAt: string; actor: { id: number; name: string; role: Role };
}
export interface Ticket {
  id: number; type: TicketType; status: TicketStatus; description: string; images: string[];
  testSheetUrl?: string | null; closeReason?: string | null; createdAt: string; updatedAt: string;
  assignedAt?: string | null; completedAt?: string | null; closedAt?: string | null;
  machine: Machine; customer: Brief & { address?: string | null; companyName?: string | null };
  technician?: Brief | null; supervisor?: { id: number; name: string } | null; createdBy: { id: number; name: string; role: Role };
  events?: TicketEvent[]; invoices?: Invoice[]; meterReadings?: Reading[]; underWarranty?: boolean;
}
export interface Item {
  id: number; name: string; sku?: string | null; kind: ItemKind; unit: string; price: string; cost?: string;
  warehouseQty: number; minStock?: number; active: boolean; inCustodyQty?: number; inSupervisorsQty?: number;
}
export interface InvoiceLine {
  id: number; itemId?: number | null; description: string; qty: number; unitPrice: string; unitCost?: string; covered: boolean; total: string;
  item?: { id: number; name: string; unit: string } | null;
}
export type PaymentMethod = 'CASH' | 'VODAFONE_CASH' | 'INSTAPAY' | 'BANK_TRANSFER' | 'OTHER';
export interface Payment {
  id: number; amount: string; method: PaymentMethod; paidAt: string; note?: string | null;
  collectedBy?: { id: number; name: string } | null; createdBy?: { id: number; name: string };
}
export interface Invoice {
  id: number; number: number; paidAmount: string; refundedAmount: string; offlineCreatedAt?: string | null; payments?: Payment[]; type: InvoiceType; status: InvoiceStatus; subtotal: string; discount: string; total: string;
  notes?: string | null; createdAt: string; paidAt?: string | null; cancelledAt?: string | null; customerApprovedAt?: string | null;
  customer: Brief & { address?: string | null; companyName?: string | null };
  technician?: Brief | null; createdBy?: { id: number; name: string };
  machine?: { id: number; model: string; brand?: string | null; serialNumber: string | null; ownership: Ownership } | null;
  ticket?: { id: number; type: TicketType; status: TicketStatus } | null;
  workshopOrderId?: number | null;
  workshopOrder?: { id: number; status: WorkshopStatus; location: { name: string } } | null;
  lines: InvoiceLine[];
}
export interface CustodyBalance { technicianId: number; itemId: number; qty: number; item: Item }
export interface Notification { id: number; title: string; body: string; read: boolean; createdAt: string; data?: { type?: string; id?: string } | null }

// ---------- الصيانة الداخلية ----------
export type WorkshopStatus = 'REQUESTED' | 'ACCEPTED' | 'RECEIVED' | 'IN_REPAIR' | 'READY' | 'DELIVERED' | 'REJECTED' | 'CANCELLED';
export type DepositStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REFUNDED';
export interface ServiceLocation {
  id: number; name: string; address?: string | null; phone?: string | null; lat?: number | null; lng?: number | null;
  active: boolean; sortOrder: number; _count?: { orders: number };
}
export interface Deposit {
  id: number; orderId: number; customerId: number; amount: string; method: PaymentMethod; receiptUrl?: string | null;
  status: DepositStatus; note?: string | null; rejectReason?: string | null; appliedAmount: string;
  createdAt: string; reviewedAt?: string | null;
  createdBy?: { id: number; name: string; role?: Role }; reviewedBy?: { id: number; name: string } | null;
  customer?: Brief;
  order?: { id: number; status: WorkshopStatus; location: { name: string }; machine: { brand?: string | null; model: string; serialNumber: string | null } };
}
export interface WorkshopEvent {
  id: number; fromStatus?: WorkshopStatus | null; toStatus?: WorkshopStatus | null; note?: string | null;
  createdAt: string; actor: { id: number; name: string; role: Role };
}
export interface WorkshopOrder {
  id: number; status: WorkshopStatus; description: string; images: string[]; accessories?: string | null;
  estimatedCost?: string | null; dropOffAt?: string | null; rejectReason?: string | null;
  createdAt: string; updatedAt: string; acceptedAt?: string | null; receivedAt?: string | null; readyAt?: string | null; deliveredAt?: string | null;
  customer: Brief & { address?: string | null; companyName?: string | null };
  machine: Machine; location: ServiceLocation; technician?: Brief | null; createdBy?: { id: number; name: string; role: Role };
  events?: WorkshopEvent[]; deposits?: Deposit[]; invoices?: Invoice[];
}
