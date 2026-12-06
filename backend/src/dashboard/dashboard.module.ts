import { Controller, Get, Module, Query } from '@nestjs/common';
import { CashMovementType, InvoiceStatus, InvoiceType, MachineStatus, Role, TicketStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

class RangeQuery {
  /** عدد الأيام اللي فاتت (افتراضي 30) */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) days?: number;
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

    const [ticketsByStatus, pendingMachines, customers, technicians, unpaid, monthPaid, lowStock, cash, recentTickets] =
      await Promise.all([
        this.prisma.ticket.groupBy({ by: ['status'], _count: true }),
        this.prisma.machine.count({ where: { status: MachineStatus.PENDING } }),
        this.prisma.user.count({ where: { role: Role.CUSTOMER } }),
        this.prisma.user.count({ where: { role: Role.TECHNICIAN, active: true } }),
        this.prisma.invoice.aggregate({ where: { status: InvoiceStatus.UNPAID }, _sum: { total: true }, _count: true }),
        this.prisma.invoice.aggregate({ where: { status: InvoiceStatus.PAID, paidAt: { gte: startOfMonth } }, _sum: { total: true } }),
        this.prisma.item.findMany({ where: { active: true, warehouseQty: { lte: 5 } }, orderBy: { warehouseQty: 'asc' }, take: 10 }),
        this.prisma.cashMovement.groupBy({ by: ['type'], _sum: { amount: true } }),
        this.prisma.ticket.findMany({
          where: { status: { in: [TicketStatus.NEW, TicketStatus.DONE] } },
          include: { machine: { select: { model: true, serialNumber: true } }, customer: { select: { name: true } }, technician: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
      ]);

    const byStatus = Object.fromEntries(Object.values(TicketStatus).map((s) => [s, 0])) as Record<TicketStatus, number>;
    for (const r of ticketsByStatus) byStatus[r.status] = r._count;
    const cashWithTechnicians = cash.reduce(
      (s, r) => s + Number(r._sum.amount ?? 0) * (r.type === 'COLLECT' ? 1 : -1),
      0,
    );

    return {
      tickets: byStatus,
      openTickets: byStatus.NEW + byStatus.ASSIGNED + byStatus.IN_PROGRESS + byStatus.DONE,
      pendingMachines,
      customers,
      technicians,
      unpaidInvoices: { count: unpaid._count, total: Number(unpaid._sum.total ?? 0) },
      paidThisMonth: Number(monthPaid._sum.total ?? 0),
      cashWithTechnicians,
      lowStock,
      recentTickets,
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
      this.prisma.custodyBalance.findMany({ where: { technicianId: { in: ids }, qty: { gt: 0 } }, include: { item: { select: { price: true } } } }),
    ]);
    const sign = (t: CashMovementType) => (t === 'COLLECT' ? 1 : -1);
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
        collected: cash.filter((c) => c.technicianId === t.id && c.type !== 'HANDOVER').reduce((s, c) => s + sign(c.type) * Number(c._sum.amount ?? 0), 0),
        cashBalance: cashAll.filter((c) => c.technicianId === t.id).reduce((s, c) => s + sign(c.type) * Number(c._sum.amount ?? 0), 0),
        custodyValue: custody.filter((c) => c.technicianId === t.id).reduce((s, c) => s + c.qty * Number(c.item.price), 0),
      };
    });
  }

  /** إحصائيات البلاغات خلال فترة */
  @Get('tickets')
  async tickets(@Query() q: RangeQuery) {
    const days = q.days ?? 30;
    const since = new Date(Date.now() - days * 86400000);
    const [created, closedTickets, byStatus, openOld, machines] = await Promise.all([
      this.prisma.ticket.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true, type: true, customer: { select: { customerType: true } } },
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
      select: { id: true, model: true, serialNumber: true, customer: { select: { name: true } } },
    });
    return {
      days,
      perDay,
      totalCreated: created.length,
      totalClosed: closedTickets.length,
      avgResolutionHours: avg(closedTickets.map((t) => hoursBetween(t.createdAt, t.closedAt!))),
      openOlderThan3Days: openOld,
      byType: count(created.map((t) => t.type)),
      byCustomerType: count(created.map((t) => t.customer.customerType ?? 'UNKNOWN')),
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
      topMachines: machines.map((m) => ({ ...machineInfo.find((x) => x.id === m.machineId), tickets: m._count })),
    };
  }
}

@Module({ controllers: [StatsController, DashboardController] })
export class DashboardModule {}
