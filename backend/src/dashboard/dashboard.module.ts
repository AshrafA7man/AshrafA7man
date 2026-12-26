import { CASH_SIGN } from '../common/cash';
import { Controller, Get, Module, Query } from '@nestjs/common';
import { CashMovementType, InvoiceStatus, InvoiceType, MachineStatus, PaymentMethod, Prisma, Role, TicketStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, Max, Min } from 'class-validator';

class RangeQuery {
  /** عدد الأيام اللي فاتت (افتراضي 30) */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) days?: number;
}

class FinanceQuery {
  @IsOptional() @IsDateString({}, { message: 'تاريخ البداية غير صحيح' }) from?: string;
  @IsOptional() @IsDateString({}, { message: 'تاريخ النهاية غير صحيح' }) to?: string;
}

/** تاريخ اليوم بتوقيت القاهرة بصيغة yyyy-mm-dd */
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const hoursBetween = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 3600000;
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);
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
  async technicians(@Query() q: RangeQuery) {
    const since = new Date(Date.now() - (q.days ?? 30) * 86400000);
    const techs = await this.prisma.user.findMany({
      where: { role: Role.TECHNICIAN },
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
        where: { technicianId: { in: ids }, status: TicketStatus.CLOSED, closedAt: { gte: since } },
        select: { technicianId: true, assignedAt: true, completedAt: true },
      }),
      this.prisma.ticketEvent.findMany({
        where: { createdAt: { gte: since }, note: { startsWith: 'اعتراض العميل' }, ticket: { technicianId: { in: ids } } },
        select: { ticket: { select: { technicianId: true } } },
      }),
      this.prisma.invoice.groupBy({
        by: ['technicianId'],
        where: { technicianId: { in: ids }, type: InvoiceType.SERVICE, status: { not: InvoiceStatus.CANCELLED }, createdAt: { gte: since } },
        _sum: { total: true },
        _count: true,
      }),
      this.prisma.cashMovement.groupBy({
        by: ['technicianId', 'type'],
        where: { technicianId: { in: ids }, createdAt: { gte: since } },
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
  async finance(@Query() q: FinanceQuery) {
    const to = q.to ? new Date(q.to) : new Date();
    if (q.to && q.to.length <= 10) to.setHours(23, 59, 59, 999);
    const from = q.from ? new Date(q.from) : new Date(to.getFullYear(), to.getMonth(), 1);
    const invWhere: Prisma.InvoiceWhereInput = { status: { not: InvoiceStatus.CANCELLED }, createdAt: { gte: from, lte: to } };
    const [invoices, payments, refunds, outstanding, techs] = await Promise.all([
      this.prisma.invoice.findMany({
        where: invWhere,
        select: {
          id: true, type: true, total: true, discount: true, paidAmount: true, technicianId: true, workshopOrderId: true, createdAt: true,
          lines: { select: { qty: true, unitCost: true } },
        },
      }),
      this.prisma.payment.findMany({
        where: { paidAt: { gte: from, lte: to } },
        select: { amount: true, method: true, collectedById: true, paidAt: true, invoice: { select: { status: true } } },
      }),
      this.prisma.invoice.aggregate({
        where: { status: InvoiceStatus.CANCELLED, cancelledAt: { gte: from, lte: to } },
        _sum: { refundedAmount: true, paidAmount: true },
        _count: true,
      }),
      this.prisma.invoice.aggregate({ where: { status: InvoiceStatus.UNPAID }, _sum: { total: true, paidAmount: true }, _count: true }),
      this.prisma.user.findMany({ where: { role: Role.TECHNICIAN, deletedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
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
  async tickets(@Query() q: RangeQuery) {
    const days = q.days ?? 30;
    const since = new Date(Date.now() - days * 86400000);
    const [created, closedTickets, byStatus, openOld, machines] = await Promise.all([
      this.prisma.ticket.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true, type: true },
      }),
      this.prisma.ticket.findMany({
        where: { status: TicketStatus.CLOSED, closedAt: { gte: since } },
        select: { createdAt: true, closedAt: true },
      }),
      this.prisma.ticket.groupBy({ by: ['status'], _count: true }),
      this.prisma.ticket.count({
        where: { status: { in: [TicketStatus.NEW, TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS] }, createdAt: { lt: new Date(Date.now() - 3 * 86400000) } },
      }),
      this.prisma.ticket.groupBy({ by: ['machineId'], where: { createdAt: { gte: since } }, _count: true, orderBy: { _count: { machineId: 'desc' } }, take: 5 }),
    ]);
    const perDay: { date: string; created: number; closed: number }[] = [];
    for (let i = days - 1; i >= 0; i--) perDay.push({ date: dayKey(new Date(Date.now() - i * 86400000)), created: 0, closed: 0 });
    const idx = new Map(perDay.map((d, i) => [d.date, i]));
    for (const t of created) { const i = idx.get(dayKey(t.createdAt)); if (i !== undefined) perDay[i].created++; }
    for (const t of closedTickets) { const i = idx.get(dayKey(t.closedAt!)); if (i !== undefined) perDay[i].closed++; }
    const count = <T extends string>(xs: T[]) => xs.reduce((m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }), {} as Record<string, number>);
    const machineInfo = await this.prisma.machine.findMany({
      where: { id: { in: machines.map((m) => m.machineId) } },
      select: { id: true, model: true, serialNumber: true, customer: { select: { name: true, companyName: true } } },
    });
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
    };
  }
}

@Module({ controllers: [StatsController, DashboardController] })
export class DashboardModule {}
