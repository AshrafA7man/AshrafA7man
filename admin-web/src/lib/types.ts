export type Role = 'ADMIN' | 'TECHNICIAN' | 'CUSTOMER';
export type Ownership = 'OWNED' | 'WARRANTY' | 'RENTAL';
export type MachineStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'INACTIVE';
export type TicketType = 'MAINTENANCE' | 'INK';
export type TicketStatus = 'NEW' | 'ASSIGNED' | 'IN_PROGRESS' | 'DONE' | 'CLOSED' | 'CANCELLED';
export type InvoiceStatus = 'UNPAID' | 'PAID' | 'CANCELLED';
export type InvoiceType = 'SERVICE' | 'RENTAL';
export type ItemKind = 'PART' | 'INK' | 'OTHER';

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number; pages: number }

export type CustomerType = 'INDIVIDUAL' | 'GOVERNMENT' | 'COMMERCIAL' | 'OTHER';
export type Audience = 'ALL_TECHNICIANS' | 'ALL_CUSTOMERS' | 'EVERYONE' | 'SELECTED';

export interface User {
  id: number; role: Role; name: string; email?: string | null; phone?: string | null;
  address?: string | null; companyName?: string | null; active: boolean; mustChangePassword: boolean; createdAt: string;
  customerType?: CustomerType | null; customerTypeOther?: string | null; trackLocation?: boolean;
}
export interface Brief { id: number; name: string; phone?: string | null; email?: string | null }

export interface Contract {
  id: number; baseFee: string; baseCopies: number; extraCopyPrice: string; initialCounter: number;
  startDate: string; endDate?: string | null; active: boolean;
}
export interface Reading {
  id: number; machineId: number; counter: number; imageUrl?: string | null; notes?: string | null;
  createdAt: string; uploadedBy?: Brief; ticketId?: number | null;
}
export interface Machine {
  id: number; customerId: number; brand?: string | null; model: string; serialNumber: string | null;
  ownership: Ownership; status: MachineStatus; rejectReason?: string | null;
  warrantyStart?: string | null; warrantyEnd?: string | null; location?: string | null; lat?: number | null; lng?: number | null; locationSetAt?: string | null; notes?: string | null;
  testSheetUrl?: string | null; createdAt: string; customer?: Brief & { address?: string | null };
  contract?: Contract | null; underWarranty?: boolean; meterReadings?: Reading[];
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
  technician?: Brief | null; createdBy: { id: number; name: string; role: Role };
  events?: TicketEvent[]; invoices?: Invoice[]; meterReadings?: Reading[]; underWarranty?: boolean;
}
export interface Item {
  id: number; name: string; sku?: string | null; kind: ItemKind; unit: string; price: string; cost?: string;
  warehouseQty: number; active: boolean; inCustodyQty?: number;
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
  lines: InvoiceLine[];
  periodStart?: string | null; periodEnd?: string | null; previousCounter?: number | null; currentCounter?: number | null;
  copies?: number | null; baseCopies?: number | null; extraCopies?: number | null; baseFee?: string | null; extraCopyPrice?: string | null;
}
export interface CustodyBalance { technicianId: number; itemId: number; qty: number; item: Item }
export interface Notification { id: number; title: string; body: string; read: boolean; createdAt: string; data?: { type?: string; id?: string } | null }
