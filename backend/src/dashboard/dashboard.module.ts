import { CASH_SIGN } from '../common/cash';
import { Controller, Get, Module, Query } from '@nestjs/common';
import { CashMovementType, CustodyMovementType, DepositStatus, InvoiceStatus, InvoiceType, MachineKind, MachineOwnership, MachineStatus, PaymentMethod, Prisma, Role, TicketStatus, WorkshopStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

/** فلاتر موحّدة لكل التقارير (زي دفترة): فترة من/إلى + فلاتر العميل/الفني/الماكينة/الصنف */
class ReportQuery {
  @IsOptional() @IsDateString({}, { message: 'تاريخ البداية غير صحيح' }) from?: string;
  @IsOptional() @IsDateString({}, { message: 'تاريخ النهاية غير صحيح' }) to?: string;
  /** بديل قديم للفترة: عدد الأيام اللي فاتت */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(3650) days?: number;
  @IsOptional() @Type(() => Number) @IsInt() customerId?: number;
  @IsOptional() @Type(() => Number) @IsInt() technicianId?: number;
  @IsOptional() @Type(() => Number) @IsInt() machineId?: number;
  @IsOptional() @Type(() => Number) @IsInt() itemId?: number;
  @IsOptional() @IsEnum(TicketStatus) status?: TicketStatus;
  /** منشأ البلاغ: دور اللي فتحه (عميل/إدارة/فني/مدير) */
  @IsOptional() @IsEnum(Role) source?: Role;
  /** مدير الفنيين المسؤول عن البلاغ: id، أو any (أي مدير)، أو none (من غير مدير) */
  @IsOptional() @IsString() supervisor?: string;
}

/** تاريخ اليوم بتوقيت القاهرة بصيغة yyyy-mm-dd */
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const hoursBetween = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 3600000;
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);

/** يحسب نافذة الفترة [from, to]: from/to لو اتبعتوا، وإلا days، وإلا الشهر الحالي */
function reportWindow(q: ReportQuery): { from: Date; to: Date } {
  const to = q.to ? new Date(q.to) : new Date();
  if (q.to && q.to.length <= 10) to.setHours(23, 59, 59, 999);
  let from: Date;
  if (q.from) from = new Date(q.from);
  else if (q.days) from = new Date(Date.now() - (q.days - 1) * 86400000); // آخر N يوم شاملين النهارده
  else from = new Date(to.getFullYear(), to.getMonth(), 1);
  from.setHours(0, 0, 0, 0);
  return { from, to };
}

/** عدد أيام الفترة بالتقويم شاملةً الطرفين (1 على الأقل، 370 كحد أقصى للرسم اليومي) */
const windowDays = (from: Date, to: Date) => {
  const a = new Date(from); a.setHours(0, 0, 0, 0);
  const b = new Date(to); b.setHours(0, 0, 0, 0);
  return Math.min(370, Math.max(1, Math.round((b.getTime() - a.getTime()) / 86400000) + 1));
};
import { Roles } from '../common/auth.decorators';
import { PrismaService } from '../prisma/prisma.service';

@Roles(Role.ADMIN)
@Controller('dashboard')
class DashboardController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async stats() {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const [ticketsByStatus, pendingMachines, customers, technicians, unpaid, monthPaid, lowStock, cash, recentTickets, workshopByStatus, pendingDeposits] =
      await Promise.all([
        this.prisma.ticket.groupBy({ by: ['status'], _count: true }),
        this.prisma.machine.count({ where: { status: MachineStatus.PENDING } }),
        this.prisma.user.count({ where: { role: Role.CUSTOMER } }),
        this.prisma.user.count({ where: { role: Role.TECHNICIAN, active: true, deletedAt: null } }),
        this.prisma.invoice.aggregate({ where: { status: InvoiceStatus.UNPAID }, _sum: { total: true, paidAmount: true }, _count: true }),
        this.prisma.payment.aggregate({ where: { paidAt: { gte: startOfMonth } }, _sum: { amount: true } }),
        this.prisma.item.findMany({ where: { active: true, minStock: { gt: 0 } }, select: { id: true, name: true, unit: true, warehouseQty: true, minStock: true } }),
        this.prisma.cashMovement.groupBy({ by: ['type'], _sum: { amount: true } }),
        this.prisma.ticket.findMany({
          where: { status: { in: [TicketStatus.NEW, TicketStatus.DONE] } },
          include: { machine: { select: { model: true, serialNumber: true } }, customer: { select: { name: true, companyName: true } }, technician: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        this.prisma.workshopOrder.groupBy({ by: ['status'], _count: true }),
        this.prisma.deposit.aggregate({ where: { status: 'PENDING' }, _count: true, _sum: { amount: true } }),
      ]);

    const byStatus = Object.fromEntries(Object.values(TicketStatus).map((s) => [s, 0])) as Record<TicketStatus, number>;
    for (const r of ticketsByStatus) byStatus[r.status] = r._count;
    const cashWithTechnicians = cash.reduce(
      (s, r) => s + Number(r._sum.amount ?? 0) * CASH_SIGN[r.type],
      0,
    );

    return {
      tickets: byStatus,
      openTickets: byStatus.NEW + byStatus.ASSIGNED + byStatus.IN_PROGRESS + byStatus.DONE,
      pendingMachines,
      customers,
      technicians,
      // الباقي على الفواتير اللي لسه متدفعتش بالكامل
      unpaidInvoices: { count: unpaid._count, total: Number(unpaid._sum.total ?? 0) - Number(unpaid._sum.paidAmount ?? 0) },
      // كل الدفعات اللي اتسجلت الشهر ده (كاملة أو جزئية)
      paidThisMonth: Number(monthPaid._sum.amount ?? 0),
      cashWithTechnicians,
      // الأصناف اللي رصيدها وصل لحد إعادة الطلب: المخزن الرئيسي، وكل مخزن مدير لوحده
      lowStock: lowStock.filter((i) => i.warehouseQty <= i.minStock).sort((x, y) => x.warehouseQty - y.warehouseQty).slice(0, 15),
      lowStockSupervisors: await this.supervisorsLowStock(),
      recentTickets,
      // الصيانة الداخلية
      workshop: Object.fromEntries(workshopByStatus.map((r) => [r.status, r._count])),
      pendingDeposits: { count: pendingDeposits._count, total: Number(pendingDeposits._sum.amount ?? 0) },
    };
  }

  private async supervisorsLowStock() {
    const rows = await this.prisma.supervisorStock.findMany({
      where: { supervisor: { role: Role.SUPERVISOR, deletedAt: null }, item: { active: true, minStock: { gt: 0 } } },
      include: { item: { select: { id: true, name: true, unit: true, minStock: true } }, supervisor: { select: { id: true, name: true } } },
    });
    const bySup = new Map<number, { id: number; name: string; items: { id: number; name: string; unit: string; qty: number; minStock: number }[] }>();
    for (const r of rows) {
      if (r.qty > r.item.minStock) continue;
      const g = bySup.get(r.supervisorId) ?? { ...r.supervisor, items: [] };
      g.items.push({ ...r.item, qty: r.qty });
      bySup.set(r.supervisorId, g);
    }
    return [...bySup.values()].map((g) => ({ ...g, items: g.items.sort((x, y) => x.qty - y.qty).slice(0, 10) }));
  }

  /** قيمة المخزون: المخزن الرئيسي، كل مخزن مدير، وعهد الفنيين (بسعر البيع وسعر التكلفة) */
  @Get('stock-value')
  async stockValue() {
    const [items, supStock, custody] = await Promise.all([
      this.prisma.item.findMany({ where: { warehouseQty: { gt: 0 } }, select: { id: true, name: true, unit: true, warehouseQty: true, price: true, cost: true } }),
      this.prisma.supervisorStock.findMany({
        where: { qty: { gt: 0 } },
        include: { item: { select: { price: true, cost: true } }, supervisor: { select: { id: true, name: true } } },
      }),
      this.prisma.custodyBalance.findMany({
        where: { qty: { gt: 0 } },
        include: { item: { select: { price: true, cost: true } }, technician: { select: { id: true, name: true, role: true } } },
      }),
    ]);
    const r2 = (n: number) => Math.round(n * 100) / 100;
    type Holder = { id: number; name: string; role?: Role; qty: number; value: number; cost: number };
    const group = (rows: { qty: number; item: { price: Prisma.Decimal; cost: Prisma.Decimal }; holder: { id: number; name: string; role?: Role } }[]) => {
      const m = new Map<number, Holder>();
      for (const r of rows) {
        const g = m.get(r.holder.id) ?? { ...r.holder, qty: 0, value: 0, cost: 0 };
        g.qty += r.qty;
        g.value += r.qty * Number(r.item.price);
        g.cost += r.qty * Number(r.item.cost);
        m.set(r.holder.id, g);
      }
      return [...m.values()].map((g) => ({ ...g, value: r2(g.value), cost: r2(g.cost) })).sort((a, b) => b.cost - a.cost || b.value - a.value);
    };
    const sum = (xs: { qty: number; value: number; cost: number }[]) => ({
      qty: xs.reduce((s, x) => s + x.qty, 0), value: r2(xs.reduce((s, x) => s + x.value, 0)), cost: r2(xs.reduce((s, x) => s + x.cost, 0)),
    });
    const mainItems = items
      .map((i) => ({ id: i.id, name: i.name, unit: i.unit, qty: i.warehouseQty, value: r2(i.warehouseQty * Number(i.price)), cost: r2(i.warehouseQty * Number(i.cost)) }))
      .sort((a, b) => b.cost - a.cost || b.value - a.value);
    const supervisors = group(supStock.map((r) => ({ qty: r.qty, item: r.item, holder: r.supervisor })));
    const technicians = group(custody.map((r) => ({ qty: r.qty, item: r.item, holder: r.technician })));
    const main = sum(mainItems);
    const sup = sum(supervisors);
    const tech = sum(technicians);
    return {
      main: { ...main, items: mainItems.slice(0, 100) },
      supervisors: { ...sup, list: supervisors },
      technicians: { ...tech, list: technicians },
      total: sum([main, sup, tech]),
    };
  }
}

@Roles(Role.ADMIN)
@Controller('dashboard')
class StatsController {
  constructor(private prisma: PrismaService) {}

  /** أداء الفنيين خلال فترة */
  @Get('technicians')
  async technicians(@Query() q: ReportQuery) {
    const { from, to } = reportWindow(q);
    const techs = await this.prisma.user.findMany({
      where: { role: Role.TECHNICIAN, ...(q.technicianId ? { id: q.technicianId } : {}) },
      select: { id: true, name: true, active: true, trackLocation: true, lastLocationAt: true },
      orderBy: { name: 'asc' },
    });
    const ids = techs.map((t) => t.id);
    const [open, closed, objections, invoices, cash, cashAll, custody] = await Promise.all([
      this.prisma.ticket.groupBy({
        by: ['technicianId', 'status'],
        where: { technicianId: { in: ids }, status: { in: [TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS, TicketStatus.DONE] } },
        _count: true,
      }),
      this.prisma.ticket.findMany({
        where: { technicianId: { in: ids }, status: TicketStatus.CLOSED, closedAt: { gte: from, lte: to } },
        select: { technicianId: true, assignedAt: true, completedAt: true },
      }),
      this.prisma.ticketEvent.findMany({
        where: { createdAt: { gte: from, lte: to }, note: { startsWith: 'اعتراض العميل' }, ticket: { technicianId: { in: ids } } },
        select: { ticket: { select: { technicianId: true } } },
      }),
      this.prisma.invoice.groupBy({
        by: ['technicianId'],
        where: { technicianId: { in: ids }, type: InvoiceType.SERVICE, status: { not: InvoiceStatus.CANCELLED }, createdAt: { gte: from, lte: to } },
        _sum: { total: true },
        _count: true,
      }),
      this.prisma.cashMovement.groupBy({
        by: ['technicianId', 'type'],
        where: { technicianId: { in: ids }, createdAt: { gte: from, lte: to } },
        _sum: { amount: true },
      }),
      this.prisma.cashMovement.groupBy({ by: ['technicianId', 'type'], where: { technicianId: { in: ids } }, _sum: { amount: true } }),
      this.prisma.custodyBalance.findMany({ where: { technicianId: { in: ids }, qty: { gt: 0 } }, include: { item: { select: { price: true, cost: true } } } }),
    ]);
    const sign = (t: CashMovementType) => CASH_SIGN[t];
    return techs.map((t) => {
      const mine = closed.filter((c) => c.technicianId === t.id);
      const durations = mine.filter((c) => c.assignedAt && c.completedAt).map((c) => hoursBetween(c.assignedAt!, c.completedAt!));
      const inv = invoices.find((i) => i.technicianId === t.id);
      return {
        ...t,
        inProgress: open.filter((o) => o.technicianId === t.id && o.status !== TicketStatus.DONE).reduce((s, o) => s + o._count, 0),
        waitingCustomer: open.filter((o) => o.technicianId === t.id && o.status === TicketStatus.DONE).reduce((s, o) => s + o._count, 0),
        completed: mine.length,
        avgHours: avg(durations),
        objections: objections.filter((o) => o.ticket.technicianId === t.id).length,
        invoicesCount: inv?._count ?? 0,
        invoicesTotal: Number(inv?._sum.total ?? 0),
        collected: cash.filter((c) => c.technicianId === t.id && (c.type === 'COLLECT' || c.type === 'REVERSE')).reduce((s, c) => s + sign(c.type) * Number(c._sum.amount ?? 0), 0),
        cashBalance: cashAll.filter((c) => c.technicianId === t.id).reduce((s, c) => s + sign(c.type) * Number(c._sum.amount ?? 0), 0),
        custodyValue: custody.filter((c) => c.technicianId === t.id).reduce((s, c) => s + c.qty * Number(c.item.price), 0),
      };
    });
  }

  /**
   * التقرير المالي لفترة: الإيرادات (الفواتير)، التحصيل (الدفعات حسب الطريقة)،
   * المرتجعات، التكلفة والربح، وأرقام كل فني.
   */
  @Get('finance')
  async finance(@Query() q: ReportQuery) {
    const { from, to } = reportWindow(q);
    const cust = q.customerId ? { customerId: q.customerId } : {};
    const tech = q.technicianId ? { technicianId: q.technicianId } : {};
    const invWhere: Prisma.InvoiceWhereInput = { status: { not: InvoiceStatus.CANCELLED }, createdAt: { gte: from, lte: to }, ...cust, ...tech };
    const payWhere: Prisma.PaymentWhereInput = {
      paidAt: { gte: from, lte: to },
      ...(q.technicianId ? { collectedById: q.technicianId } : {}),
      ...(q.customerId ? { invoice: { customerId: q.customerId } } : {}),
    };
    const [invoices, payments, refunds, outstanding, techs] = await Promise.all([
      this.prisma.invoice.findMany({
        where: invWhere,
        select: {
          id: true, type: true, total: true, discount: true, paidAmount: true, technicianId: true, workshopOrderId: true, createdAt: true,
          lines: { select: { qty: true, unitCost: true } },
        },
      }),
      this.prisma.payment.findMany({
        where: payWhere,
        select: { amount: true, method: true, collectedById: true, paidAt: true, invoice: { select: { status: true } } },
      }),
      this.prisma.invoice.aggregate({
        where: { status: InvoiceStatus.CANCELLED, cancelledAt: { gte: from, lte: to }, ...cust, ...tech },
        _sum: { refundedAmount: true, paidAmount: true },
        _count: true,
      }),
      this.prisma.invoice.aggregate({ where: { status: InvoiceStatus.UNPAID, ...cust, ...tech }, _sum: { total: true, paidAmount: true }, _count: true }),
      this.prisma.user.findMany({ where: { role: Role.TECHNICIAN, deletedAt: null, ...(q.technicianId ? { id: q.technicianId } : {}) }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ]);
    const n = (d: Prisma.Decimal | number | null | undefined) => Number(d ?? 0);
    const r2 = (x: number) => Math.round(x * 100) / 100;
    const costOf = (i: (typeof invoices)[number]) => i.lines.reduce((s, l) => s + l.qty * n(l.unitCost), 0);

    // صيانة عند العميل (بلاغ + فني) مقابل صيانة داخلية (في مكان الصيانة)
    const byType = { FIELD: { count: 0, total: 0 }, WORKSHOP: { count: 0, total: 0 } };
    let revenue = 0, cost = 0, discounts = 0;
    for (const i of invoices) {
      const k = i.workshopOrderId ? 'WORKSHOP' : 'FIELD';
      byType[k].count++;
      byType[k].total += n(i.total);
      revenue += n(i.total);
      discounts += n(i.discount);
      cost += costOf(i);
    }
    const byMethod = Object.fromEntries(Object.values(PaymentMethod).map((m) => [m, 0])) as Record<PaymentMethod, number>;
    let collected = 0;
    for (const p of payments) { byMethod[p.method] += n(p.amount); collected += n(p.amount); }

    // شهور الفترة
    const months: { month: string; revenue: number; collected: number; cost: number }[] = [];
    const key = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }).slice(0, 7);
    for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d <= to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      months.push({ month: key(new Date(d.getFullYear(), d.getMonth(), 15)), revenue: 0, collected: 0, cost: 0 });
    }
    const mIdx = new Map(months.map((m, i) => [m.month, i]));
    for (const i of invoices) { const k = mIdx.get(key(i.createdAt)); if (k !== undefined) { months[k].revenue += n(i.total); months[k].cost += costOf(i); } }
    for (const p of payments) { const k = mIdx.get(key(p.paidAt)); if (k !== undefined) months[k].collected += n(p.amount); }

    const technicians = techs.map((t) => {
      const mine = invoices.filter((i) => i.technicianId === t.id);
      const total = mine.reduce((s, i) => s + n(i.total), 0);
      const c = mine.reduce((s, i) => s + costOf(i), 0);
      return {
        id: t.id,
        name: t.name,
        invoicesCount: mine.length,
        revenue: r2(total),
        cost: r2(c),
        profit: r2(total - c),
        collected: r2(payments.filter((p) => p.collectedById === t.id).reduce((s, p) => s + n(p.amount), 0)),
      };
    }).filter((t) => t.invoicesCount || t.collected);

    return {
      from, to,
      invoicesCount: invoices.length,
      revenue: r2(revenue),
      discounts: r2(discounts),
      cost: r2(cost),
      profit: r2(revenue - cost),
      byType,
      collected: r2(collected),
      byMethod,
      refunds: { count: refunds._count, fromOffice: r2(n(refunds._sum.refundedAmount)), totalPaidBack: r2(n(refunds._sum.paidAmount)) },
      outstanding: { count: outstanding._count, total: r2(n(outstanding._sum.total) - n(outstanding._sum.paidAmount)) },
      months: months.map((m) => ({ ...m, revenue: r2(m.revenue), collected: r2(m.collected), cost: r2(m.cost) })),
      technicians,
    };
  }

  /** إحصائيات البلاغات خلال فترة */
  @Get('tickets')
  async tickets(@Query() q: ReportQuery) {
    const { from, to } = reportWindow(q);
    const days = windowDays(from, to);
    // فلتر مشترك على البلاغات: الفني/العميل/الماكينة
    const tf: Prisma.TicketWhereInput = {
      ...(q.technicianId ? { technicianId: q.technicianId } : {}),
      ...(q.customerId ? { customerId: q.customerId } : {}),
      ...(q.machineId ? { machineId: q.machineId } : {}),
      ...(q.source ? { createdBy: { role: q.source } } : {}),
      ...(q.supervisor === 'any' ? { supervisorId: { not: null } }
        : q.supervisor === 'none' ? { supervisorId: null }
        : q.supervisor && !Number.isNaN(Number(q.supervisor)) ? { supervisorId: Number(q.supervisor) }
        : {}),
    };
    // فلتر حالة البلاغ: يضيّق البلاغات المُنشأة وأكثر الماكينات (من غير ما يغيّر مخطط توزيع الحالات)
    const sf: Prisma.TicketWhereInput = q.status ? { ...tf, status: q.status } : tf;
    const [created, closedTickets, byStatus, openOld, machines] = await Promise.all([
      this.prisma.ticket.findMany({
        where: { ...sf, createdAt: { gte: from, lte: to } },
        select: { createdAt: true, type: true },
      }),
      this.prisma.ticket.findMany({
        where: { ...tf, status: TicketStatus.CLOSED, closedAt: { gte: from, lte: to } },
        select: { createdAt: true, closedAt: true },
      }),
      this.prisma.ticket.groupBy({ by: ['status'], where: tf, _count: true }),
      this.prisma.ticket.count({
        where: { ...tf, status: { in: [TicketStatus.NEW, TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS] }, createdAt: { lt: new Date(Date.now() - 3 * 86400000) } },
      }),
      this.prisma.ticket.groupBy({ by: ['machineId'], where: { ...sf, createdAt: { gte: from, lte: to } }, _count: true, orderBy: { _count: { machineId: 'desc' } }, take: 5 }),
    ]);
    const perDay: { date: string; created: number; closed: number }[] = [];
    for (let i = days - 1; i >= 0; i--) perDay.push({ date: dayKey(new Date(to.getTime() - i * 86400000)), created: 0, closed: 0 });
    const idx = new Map(perDay.map((d, i) => [d.date, i]));
    for (const t of created) { const i = idx.get(dayKey(t.createdAt)); if (i !== undefined) perDay[i].created++; }
    for (const t of closedTickets) { const i = idx.get(dayKey(t.closedAt!)); if (i !== undefined) perDay[i].closed++; }
    const count = <T extends string>(xs: T[]) => xs.reduce((m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }), {} as Record<string, number>);
    const machineInfo = await this.prisma.machine.findMany({
      where: { id: { in: machines.map((m) => m.machineId) } },
      select: { id: true, model: true, serialNumber: true, customer: { select: { name: true, companyName: true } } },
    });
    // قائمة تفصيلية بالبلاغات نفسها (صفوف زي دفترة)
    const LIST_CAP = 500;
    const listRows = await this.prisma.ticket.findMany({
      where: { ...sf, createdAt: { gte: from, lte: to } },
      select: {
        id: true, type: true, status: true, description: true, createdAt: true,
        createdBy: { select: { name: true, role: true } },
        customer: { select: { id: true, name: true, companyName: true, address: true } },
        machine: { select: { id: true, model: true, serialNumber: true } },
        technician: { select: { name: true } },
        meterReadings: { select: { counter: true }, orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
      take: LIST_CAP,
    });
    const ticketList = listRows.map((t) => ({
      kind: 'EXTERNAL' as const, // بلاغ = صيانة خارجية (ميدانية عند العميل)
      id: t.id,
      type: t.type as string,
      status: t.status as string,
      description: t.description,
      createdAt: t.createdAt,
      createdBy: t.createdBy,
      customer: t.customer,
      machine: t.machine,
      technician: t.technician?.name ?? null,
      meter: t.meterReadings[0]?.counter ?? null,
    }));
    // أوامر الورشة = صيانة داخلية (الماكينة اتسلمت للورشة). بتتضم في الجدول إلا لما يكون فيه فلتر حالة بلاغ.
    const wf: Prisma.WorkshopOrderWhereInput = {
      ...(q.technicianId ? { technicianId: q.technicianId } : {}),
      ...(q.customerId ? { customerId: q.customerId } : {}),
      ...(q.machineId ? { machineId: q.machineId } : {}),
      ...(q.source ? { createdBy: { role: q.source } } : {}),
      createdAt: { gte: from, lte: to },
    };
    // الورشة ملهاش مدير فنيين ولا حالة بلاغ، فتتستبعد لما يتفعّل أي من الفلترين دول
    const workshopRows = (q.status || q.supervisor) ? [] : await this.prisma.workshopOrder.findMany({
      where: wf,
      select: {
        id: true, status: true, description: true, createdAt: true,
        createdBy: { select: { name: true, role: true } },
        customer: { select: { id: true, name: true, companyName: true, address: true } },
        machine: { select: { id: true, model: true, serialNumber: true } },
        technician: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: LIST_CAP,
    });
    const workshopList = workshopRows.map((w) => ({
      kind: 'INTERNAL' as const, // أمر ورشة = صيانة داخلية
      id: w.id,
      type: null as string | null,
      status: w.status as string,
      description: w.description,
      createdAt: w.createdAt,
      createdBy: w.createdBy,
      customer: w.customer,
      machine: w.machine,
      technician: w.technician?.name ?? null,
      meter: null as number | null,
    }));
    const list = [...ticketList, ...workshopList]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, LIST_CAP);
    return {
      days,
      perDay,
      totalCreated: created.length,
      totalClosed: closedTickets.length,
      avgResolutionHours: avg(closedTickets.map((t) => hoursBetween(t.createdAt, t.closedAt!))),
      openOlderThan3Days: openOld,
      byType: count(created.map((t) => t.type)),
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
      topMachines: machines.map((m) => ({ ...machineInfo.find((x) => x.id === m.machineId), tickets: m._count })),
      list,
      listCapped: ticketList.length + workshopList.length > LIST_CAP,
    };
  }

  /** أسماء العملاء (الاسم + الجهة) لمجموعة IDs */
  private async customerNames(ids: number[]) {
    if (!ids.length) return new Map<number, { name: string; companyName: string | null }>();
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, companyName: true } });
    return new Map(users.map((u) => [u.id, { name: u.name, companyName: u.companyName }]));
  }

  /** تقرير العملاء: الأعلى فواتير وإيرادات، الجدد، المدينين، والأكثر ماكينات */
  @Get('customers')
  async customers(@Query() q: ReportQuery) {
    const { from, to } = reportWindow(q);
    const n = (d: Prisma.Decimal | number | null | undefined) => Number(d ?? 0);
    const r2 = (x: number) => Math.round(x * 100) / 100;
    const [total, newCount, byRevenue, byTickets, byMachines, unpaid] = await Promise.all([
      this.prisma.user.count({ where: { role: Role.CUSTOMER, deletedAt: null } }),
      this.prisma.user.count({ where: { role: Role.CUSTOMER, createdAt: { gte: from, lte: to } } }),
      this.prisma.invoice.groupBy({ by: ['customerId'], where: { status: { not: InvoiceStatus.CANCELLED }, createdAt: { gte: from, lte: to } }, _sum: { total: true }, _count: true }),
      this.prisma.ticket.groupBy({ by: ['customerId'], where: { createdAt: { gte: from, lte: to } }, _count: true }),
      this.prisma.machine.groupBy({ by: ['customerId'], _count: true }),
      this.prisma.invoice.groupBy({ by: ['customerId'], where: { status: InvoiceStatus.UNPAID }, _sum: { total: true, paidAmount: true }, _count: true }),
    ]);
    const outstanding = unpaid
      .map((u) => ({ customerId: u.customerId, balance: r2(n(u._sum.total) - n(u._sum.paidAmount)), invoices: u._count }))
      .filter((u) => u.balance > 0.009)
      .sort((a, b) => b.balance - a.balance);
    const ids = [...new Set([
      ...byRevenue.map((x) => x.customerId),
      ...byTickets.map((x) => x.customerId),
      ...byMachines.map((x) => x.customerId),
      ...outstanding.map((x) => x.customerId),
    ])];
    const names = await this.customerNames(ids);
    const nm = (id: number) => names.get(id) ?? { name: `#${id}`, companyName: null };
    return {
      from, to,
      totalCustomers: total,
      newCustomers: newCount,
      topByRevenue: byRevenue
        .map((x) => ({ id: x.customerId, ...nm(x.customerId), revenue: r2(n(x._sum.total)), invoices: x._count }))
        .sort((a, b) => b.revenue - a.revenue).slice(0, 15),
      topByTickets: byTickets
        .map((x) => ({ id: x.customerId, ...nm(x.customerId), tickets: x._count }))
        .sort((a, b) => b.tickets - a.tickets).slice(0, 15),
      topByMachines: byMachines
        .map((x) => ({ id: x.customerId, ...nm(x.customerId), machines: x._count }))
        .sort((a, b) => b.machines - a.machines).slice(0, 15),
      outstanding: {
        count: outstanding.length,
        total: r2(outstanding.reduce((s, u) => s + u.balance, 0)),
        list: outstanding.slice(0, 50).map((u) => ({ id: u.customerId, ...nm(u.customerId), balance: u.balance, invoices: u.invoices })),
      },
    };
  }

  /** تقرير الماكينات: التوزيع حسب الحالة/الملكية/النوع/الماركة، قيد المراجعة، وضمانات قربت تخلص */
  @Get('machines')
  async machines(@Query() q: ReportQuery) {
    const soon = new Date(Date.now() + 60 * 86400000);
    const cust: Prisma.MachineWhereInput = q.customerId ? { customerId: q.customerId } : {};
    const [byStatus, byOwnership, byKind, all, warranty] = await Promise.all([
      this.prisma.machine.groupBy({ by: ['status'], where: cust, _count: true }),
      this.prisma.machine.groupBy({ by: ['ownership'], where: cust, _count: true }),
      this.prisma.machine.groupBy({ by: ['kind'], where: cust, _count: true }),
      this.prisma.machine.findMany({ where: cust, select: { brand: true, model: true } }),
      this.prisma.machine.findMany({
        where: { ...cust, ownership: MachineOwnership.WARRANTY, status: MachineStatus.ACTIVE, warrantyEnd: { not: null, lte: soon } },
        select: { id: true, brand: true, model: true, serialNumber: true, warrantyEnd: true, customer: { select: { id: true, name: true, companyName: true } } },
        orderBy: { warrantyEnd: 'asc' },
        take: 50,
      }),
    ]);
    const tally = (xs: string[]) => {
      const m = new Map<string, number>();
      for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
      return [...m.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
    };
    const total = all.length;
    return {
      total,
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])) as Record<MachineStatus, number>,
      byOwnership: Object.fromEntries(byOwnership.map((o) => [o.ownership, o._count])) as Record<MachineOwnership, number>,
      byKind: Object.fromEntries(byKind.map((k) => [k.kind ?? 'UNKNOWN', k._count])),
      topBrands: tally(all.map((m) => (m.brand?.trim() || 'غير محدد'))).slice(0, 12),
      topModels: tally(all.map((m) => `${m.brand?.trim() ? `${m.brand.trim()} ` : ''}${m.model}`.trim())).slice(0, 12),
      pending: byStatus.find((s) => s.status === MachineStatus.PENDING)?._count ?? 0,
      warrantyExpiring: warranty,
    };
  }

  /** تقرير الصيانة الداخلية (الورشة): الحالات، التنفيذ، الإيرادات، العرابين */
  @Get('workshop')
  async workshop(@Query() q: ReportQuery) {
    const { from, to } = reportWindow(q);
    const n = (d: Prisma.Decimal | number | null | undefined) => Number(d ?? 0);
    const r2 = (x: number) => Math.round(x * 100) / 100;
    const [byStatus, created, delivered, invoices, deposits, byLocation] = await Promise.all([
      this.prisma.workshopOrder.groupBy({ by: ['status'], _count: true }),
      this.prisma.workshopOrder.count({ where: { createdAt: { gte: from, lte: to } } }),
      this.prisma.workshopOrder.findMany({ where: { deliveredAt: { gte: from, lte: to } }, select: { receivedAt: true, deliveredAt: true } }),
      this.prisma.invoice.aggregate({ where: { workshopOrderId: { not: null }, status: { not: InvoiceStatus.CANCELLED }, createdAt: { gte: from, lte: to } }, _sum: { total: true }, _count: true }),
      this.prisma.deposit.groupBy({ by: ['status'], _count: true, _sum: { amount: true, appliedAmount: true } }),
      this.prisma.workshopOrder.groupBy({ by: ['locationId'], where: { createdAt: { gte: from, lte: to } }, _count: true }),
    ]);
    const turnaround = delivered.filter((o) => o.receivedAt && o.deliveredAt).map((o) => hoursBetween(o.receivedAt!, o.deliveredAt!));
    const dep = (s: DepositStatus) => deposits.find((d) => d.status === s);
    const approved = dep(DepositStatus.APPROVED);
    const pending = dep(DepositStatus.PENDING);
    const locIds = byLocation.map((l) => l.locationId);
    const locations = locIds.length ? await this.prisma.serviceLocation.findMany({ where: { id: { in: locIds } }, select: { id: true, name: true } }) : [];
    const locName = new Map(locations.map((l) => [l.id, l.name]));
    return {
      from, to,
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])) as Record<WorkshopStatus, number>,
      total: byStatus.reduce((s, x) => s + x._count, 0),
      createdInPeriod: created,
      deliveredInPeriod: delivered.length,
      avgRepairHours: avg(turnaround),
      revenue: r2(n(invoices._sum.total)),
      invoicesCount: invoices._count,
      deposits: {
        pending: { count: pending?._count ?? 0, total: r2(n(pending?._sum.amount)) },
        approvedTotal: r2(n(approved?._sum.amount)),
        appliedTotal: r2(n(approved?._sum.appliedAmount)),
        heldTotal: r2(n(approved?._sum.amount) - n(approved?._sum.appliedAmount)),
      },
      byLocation: byLocation.map((l) => ({ id: l.locationId, name: locName.get(l.locationId) ?? `#${l.locationId}`, count: l._count })).sort((a, b) => b.count - a.count),
    };
  }

  /** تقرير حركة الأصناف: الأكثر استهلاكاً، المشتريات والمرتجعات، والأصناف تحت الحد */
  @Get('items-usage')
  async itemsUsage(@Query() q: ReportQuery) {
    const { from, to } = reportWindow(q);
    const n = (d: Prisma.Decimal | number | null | undefined) => Number(d ?? 0);
    const r2 = (x: number) => Math.round(x * 100) / 100;
    const itemF = q.itemId ? { itemId: q.itemId } : {};
    const [consumed, purchased, returned, issued, lowStock] = await Promise.all([
      this.prisma.custodyMovement.groupBy({ by: ['itemId'], where: { ...itemF, type: CustodyMovementType.CONSUME, createdAt: { gte: from, lte: to } }, _sum: { qty: true } }),
      this.prisma.custodyMovement.groupBy({ by: ['itemId'], where: { ...itemF, type: CustodyMovementType.PURCHASE, createdAt: { gte: from, lte: to } }, _sum: { qty: true } }),
      this.prisma.custodyMovement.groupBy({ by: ['itemId'], where: { ...itemF, type: CustodyMovementType.RETURN, createdAt: { gte: from, lte: to } }, _sum: { qty: true } }),
      this.prisma.custodyMovement.groupBy({ by: ['itemId'], where: { ...itemF, type: CustodyMovementType.ISSUE, createdAt: { gte: from, lte: to } }, _sum: { qty: true } }),
      this.prisma.item.findMany({ where: { active: true, minStock: { gt: 0 }, ...(q.itemId ? { id: q.itemId } : {}) }, select: { id: true, name: true, unit: true, warehouseQty: true, minStock: true } }),
    ]);
    const ids = [...new Set([...consumed, ...purchased, ...returned, ...issued].map((x) => x.itemId))];
    const items = ids.length ? await this.prisma.item.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, unit: true, price: true, cost: true } }) : [];
    const info = new Map(items.map((i) => [i.id, i]));
    const rows = (g: { itemId: number; _sum: { qty: number | null } }[], valued = false) =>
      g.map((x) => {
        const it = info.get(x.itemId);
        const qty = x._sum.qty ?? 0;
        return { id: x.itemId, name: it?.name ?? `#${x.itemId}`, unit: it?.unit ?? '', qty, value: valued ? r2(qty * n(it?.cost)) : undefined };
      }).sort((a, b) => b.qty - a.qty);
    return {
      from, to,
      consumed: rows(consumed, true).slice(0, 30),
      purchased: rows(purchased, true).slice(0, 30),
      returned: rows(returned).slice(0, 30),
      issued: rows(issued).slice(0, 30),
      totals: {
        consumedQty: consumed.reduce((s, x) => s + (x._sum.qty ?? 0), 0),
        purchasedQty: purchased.reduce((s, x) => s + (x._sum.qty ?? 0), 0),
        returnedQty: returned.reduce((s, x) => s + (x._sum.qty ?? 0), 0),
      },
      lowStock: lowStock.filter((i) => i.warehouseQty <= i.minStock).sort((a, b) => a.warehouseQty - b.warehouseQty),
    };
  }

  /** تقرير النقدية: الحركة في الفترة حسب النوع، وأرصدة كل فني دلوقتي */
  @Get('cash')
  async cash(@Query() q: ReportQuery) {
    const { from, to } = reportWindow(q);
    const n = (d: Prisma.Decimal | number | null | undefined) => Number(d ?? 0);
    const r2 = (x: number) => Math.round(x * 100) / 100;
    const techF = q.technicianId ? { technicianId: q.technicianId } : {};
    const [inPeriod, perTech, techs] = await Promise.all([
      this.prisma.cashMovement.groupBy({ by: ['type'], where: { ...techF, createdAt: { gte: from, lte: to } }, _sum: { amount: true } }),
      this.prisma.cashMovement.groupBy({ by: ['technicianId', 'type'], where: techF, _sum: { amount: true } }),
      this.prisma.user.findMany({ where: { role: { in: [Role.TECHNICIAN, Role.SUPERVISOR] }, deletedAt: null, ...(q.technicianId ? { id: q.technicianId } : {}) }, select: { id: true, name: true, role: true }, orderBy: { name: 'asc' } }),
    ]);
    const periodInPeriod = await this.prisma.cashMovement.groupBy({ by: ['technicianId', 'type'], where: { ...techF, createdAt: { gte: from, lte: to } }, _sum: { amount: true } });
    const byType = Object.fromEntries(Object.values(CashMovementType).map((t) => [t, 0])) as Record<CashMovementType, number>;
    for (const r of inPeriod) byType[r.type] = r2(n(r._sum.amount));
    const technicians = techs.map((t) => {
      const all = perTech.filter((c) => c.technicianId === t.id);
      const period = periodInPeriod.filter((c) => c.technicianId === t.id);
      const sumType = (rows: typeof perTech, type: CashMovementType) => rows.filter((c) => c.type === type).reduce((s, c) => s + n(c._sum.amount), 0);
      return {
        id: t.id, name: t.name, role: t.role,
        collected: r2(sumType(period, CashMovementType.COLLECT)),
        handover: r2(sumType(period, CashMovementType.HANDOVER)),
        expense: r2(sumType(period, CashMovementType.EXPENSE)),
        balance: r2(all.reduce((s, c) => s + n(c._sum.amount) * CASH_SIGN[c.type], 0)),
      };
    }).filter((t) => t.collected || t.handover || t.expense || Math.abs(t.balance) > 0.009);
    return {
      from, to,
      byType,
      totalInHandNow: r2(perTech.reduce((s, c) => s + n(c._sum.amount) * CASH_SIGN[c.type], 0)),
      technicians,
    };
  }
}

@Module({ controllers: [StatsController, DashboardController] })
export class DashboardModule {}
