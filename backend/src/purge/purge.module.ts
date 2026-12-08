import {
  BadRequestException, Body, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseIntPipe, Post,
} from '@nestjs/common';
import { InvoiceStatus, Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { IsString, MinLength } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { hashPassword } from '../auth/auth.service';
import { InvoicesModule } from '../invoices/invoices.module';
import { InvoicesService } from '../invoices/invoices.service';
import { PrismaService } from '../prisma/prisma.service';

class PurgeDto {
  @IsString() @MinLength(1, { message: 'اكتب كلمة السر بتاعتك للتأكيد' })
  password!: string;
}

type Tx = Prisma.TransactionClient;

/**
 * الحذف النهائي (المدير بس، وبكلمة السر بتاعته): عميل أو بلاغ أو فاتورة مع كل البيانات المربوطة بيهم.
 *
 * عشان عُهد الفنيين ونقديتهم تفضل مظبوطة: الفاتورة بتتلغي الأول (الأصناف ترجع للعهدة أو المخزن،
 * والنقدية اللي مع الفني تترد)، وبعدين تتمسح. حركات العهدة والنقدية بتفضل في سجل الفني
 * من غير ربط بالفاتورة، لأن مسحها هيبوّظ أرصدته.
 */
@Injectable()
export class PurgeService {
  constructor(private prisma: PrismaService, private invoices: InvoicesService) {}

  async checkPassword(adminId: number, password: string) {
    const admin = await this.prisma.user.findUniqueOrThrow({ where: { id: adminId } });
    if (!(await bcrypt.compare(password, admin.passwordHash))) {
      // مش 401 عشان اللوحة متعملش تسجيل خروج للمدير
      throw new BadRequestException('كلمة السر غلط، الحذف متمش');
    }
  }

  // ---- اللي هيتمسح (بيتعرض في رسالة التحذير قبل الحذف)

  async invoicePreview(id: number) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      select: { number: true, status: true, total: true, paidAmount: true, _count: { select: { lines: true, payments: true } } },
    });
    if (!inv) throw new NotFoundException('الفاتورة غير موجودة');
    return { number: inv.number, status: inv.status, total: inv.total, paidAmount: inv.paidAmount, lines: inv._count.lines, payments: inv._count.payments };
  }

  async ticketPreview(id: number) {
    const t = await this.prisma.ticket.findUnique({
      where: { id },
      select: { _count: { select: { events: true } }, invoices: { select: { number: true, paidAmount: true, status: true } } },
    });
    if (!t) throw new NotFoundException('البلاغ غير موجود');
    return {
      events: t._count.events,
      invoices: t.invoices.length,
      invoiceNumbers: t.invoices.map((i) => i.number),
      paidInvoices: t.invoices.filter((i) => i.status !== InvoiceStatus.CANCELLED && new Prisma.Decimal(i.paidAmount).gt(0)).length,
    };
  }

  async customerPreview(id: number) {
    const c = await this.prisma.user.findFirst({ where: { id, role: Role.CUSTOMER }, select: { id: true } });
    if (!c) throw new NotFoundException('العميل غير موجود');
    const [machines, tickets, invoices, paidInvoices, workshop, deposits] = await Promise.all([
      this.prisma.machine.count({ where: { customerId: id } }),
      this.prisma.ticket.count({ where: { customerId: id } }),
      this.prisma.invoice.count({ where: { customerId: id } }),
      this.prisma.invoice.count({ where: { customerId: id, status: { not: InvoiceStatus.CANCELLED }, paidAmount: { gt: 0 } } }),
      this.prisma.workshopOrder.count({ where: { customerId: id } }),
      this.prisma.deposit.count({ where: { customerId: id } }),
    ]);
    return { machines, tickets, invoices, paidInvoices, workshop, deposits };
  }

  // ---- الحذف

  async purgeInvoice(admin: AuthUser, id: number) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, select: { status: true } });
    if (!inv) throw new NotFoundException('الفاتورة غير موجودة');
    if (inv.status !== InvoiceStatus.CANCELLED) {
      await this.invoices.cancel(admin, id, 'حذف نهائي من الإدارة', { silent: true });
    }
    await this.prisma.$transaction((tx) => this.deleteInvoiceRows(tx, [id]));
    return { deleted: true };
  }

  async purgeTicket(admin: AuthUser, id: number) {
    const t = await this.prisma.ticket.findUnique({ where: { id }, select: { invoices: { select: { id: true } } } });
    if (!t) throw new NotFoundException('البلاغ غير موجود');
    const invoiceIds = t.invoices.map((i) => i.id);
    await this.cancelOpen(admin, invoiceIds);
    await this.prisma.$transaction(async (tx) => {
      await this.deleteInvoiceRows(tx, invoiceIds);
      await tx.meterReading.updateMany({ where: { ticketId: id }, data: { ticketId: null } });
      await tx.ticket.delete({ where: { id } }); // سجل البلاغ بيتمسح معاه
    });
    return { deleted: true, invoices: invoiceIds.length };
  }

  async purgeCustomer(admin: AuthUser, id: number) {
    const c = await this.prisma.user.findFirst({ where: { id, role: Role.CUSTOMER } });
    if (!c) throw new NotFoundException('العميل غير موجود');
    const machineIds = (await this.prisma.machine.findMany({ where: { customerId: id }, select: { id: true } })).map((m) => m.id);
    const invoiceIds = (await this.prisma.invoice.findMany({
      where: { OR: [{ customerId: id }, { machineId: { in: machineIds } }] },
      select: { id: true },
    })).map((i) => i.id);
    await this.cancelOpen(admin, invoiceIds);

    const keptHistory = await this.prisma.$transaction(async (tx) => {
      await this.deleteInvoiceRows(tx, invoiceIds);
      const orderIds = (await tx.workshopOrder.findMany({
        where: { OR: [{ customerId: id }, { machineId: { in: machineIds } }] }, select: { id: true },
      })).map((o) => o.id);
      await tx.deposit.deleteMany({ where: { OR: [{ customerId: id }, { orderId: { in: orderIds } }] } });
      await tx.workshopOrder.deleteMany({ where: { id: { in: orderIds } } });
      const ticketIds = (await tx.ticket.findMany({
        where: { OR: [{ customerId: id }, { machineId: { in: machineIds } }] }, select: { id: true },
      })).map((t) => t.id);
      await tx.meterReading.updateMany({ where: { ticketId: { in: ticketIds } }, data: { ticketId: null } });
      await tx.ticket.deleteMany({ where: { id: { in: ticketIds } } });
      await tx.meterReading.deleteMany({ where: { OR: [{ machineId: { in: machineIds } }, { uploadedById: id }] } });
      await tx.machine.deleteMany({ where: { id: { in: machineIds } } });
      await tx.notification.deleteMany({ where: { userId: id } });
      await tx.deviceToken.deleteMany({ where: { userId: id } });
      try {
        await tx.$executeRaw`SAVEPOINT purge_user`;
        await tx.user.delete({ where: { id } });
        return false;
      } catch {
        // العميل ليه أثر في حاجة تانية (مثلاً ملاحظة على بلاغ عميل تاني): نقفل الحساب ونخفيه بدل المسح
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT purge_user`;
        await tx.user.update({
          where: { id },
          data: {
            deletedAt: new Date(), active: false, phone: null, email: null, googleId: null, googleEmail: null,
            passwordHash: await hashPassword(randomBytes(24).toString('hex')), sessionVersion: { increment: 1 },
          },
        });
        return true;
      }
    });
    return { deleted: true, machines: machineIds.length, invoices: invoiceIds.length, keptHistory };
  }

  /** الفواتير اللي لسه شغالة بتتلغي الأول عشان الأصناف والنقدية ترجع مكانها */
  private async cancelOpen(admin: AuthUser, invoiceIds: number[]) {
    const open = await this.prisma.invoice.findMany({
      where: { id: { in: invoiceIds }, status: { not: InvoiceStatus.CANCELLED } }, select: { id: true },
    });
    for (const inv of open) await this.invoices.cancel(admin, inv.id, 'حذف نهائي من الإدارة', { silent: true });
  }

  private async deleteInvoiceRows(tx: Tx, invoiceIds: number[]) {
    if (!invoiceIds.length) return;
    const where = { invoiceId: { in: invoiceIds } };
    await tx.cashMovement.updateMany({ where, data: { invoiceId: null } });
    await tx.custodyMovement.updateMany({ where, data: { invoiceId: null } });
    await tx.payment.deleteMany({ where });
    await tx.invoiceLine.deleteMany({ where });
    await tx.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
  }
}

@Controller('purge')
@Roles(Role.ADMIN)
export class PurgeController {
  constructor(private s: PurgeService) {}

  @Get('invoices/:id') previewInvoice(@Param('id', ParseIntPipe) id: number) { return this.s.invoicePreview(id); }
  @Get('tickets/:id') previewTicket(@Param('id', ParseIntPipe) id: number) { return this.s.ticketPreview(id); }
  @Get('customers/:id') previewCustomer(@Param('id', ParseIntPipe) id: number) { return this.s.customerPreview(id); }

  @Post('invoices/:id') @HttpCode(200)
  async invoice(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: PurgeDto) {
    await this.s.checkPassword(u.id, dto.password);
    return this.s.purgeInvoice(u, id);
  }

  @Post('tickets/:id') @HttpCode(200)
  async ticket(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: PurgeDto) {
    await this.s.checkPassword(u.id, dto.password);
    return this.s.purgeTicket(u, id);
  }

  @Post('customers/:id') @HttpCode(200)
  async customer(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: PurgeDto) {
    await this.s.checkPassword(u.id, dto.password);
    return this.s.purgeCustomer(u, id);
  }
}

@Module({ imports: [InvoicesModule], controllers: [PurgeController], providers: [PurgeService] })
export class PurgeModule {}
