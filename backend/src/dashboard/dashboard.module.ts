import { Controller, Get, Module } from '@nestjs/common';
import { InvoiceStatus, MachineStatus, Role, TicketStatus } from '@prisma/client';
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

@Module({ controllers: [DashboardController] })
export class DashboardModule {}
