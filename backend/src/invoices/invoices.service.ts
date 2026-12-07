import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import {
  CashMovementType, CustodyMovementType, InvoiceStatus, InvoiceType, MachineOwnership, PaymentMethod, Prisma, Role, TicketStatus,
} from '@prisma/client';
import { AuthUser } from '../common/auth.decorators';
import { pageArgs, paged } from '../common/pagination';
import { briefUserSelect } from '../common/user-select';
import { decrementCustody, incrementCustody, recordMovement } from '../custody/custody.ops';
import { isCovered, machineName } from '../machines/machine.helpers';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { computeRental, invoiceTotals } from './billing';
import {
  CreateRentalInvoiceDto, CreateServiceInvoiceDto, InvoiceQuery, PayDto, RentalPreviewQuery,
} from './invoices.dto';

const invoiceInclude = {
  lines: { include: { item: { select: { id: true, name: true, unit: true } } } },
  customer: { select: { ...briefUserSelect, address: true, companyName: true } },
  technician: { select: briefUserSelect },
  createdBy: { select: { id: true, name: true, role: true } },
  machine: { select: { id: true, model: true, brand: true, serialNumber: true, ownership: true } },
  ticket: { select: { id: true, type: true, status: true } },
  payments: {
    orderBy: { paidAt: 'asc' },
    include: { collectedBy: { select: { id: true, name: true } }, createdBy: { select: { id: true, name: true } } },
  },
} satisfies Prisma.InvoiceInclude;

const METHOD_AR: Record<PaymentMethod, string> = {
  CASH: 'كاش', VODAFONE_CASH: 'فودافون كاش', INSTAPAY: 'إنستاباي', BANK_TRANSFER: 'تحويل بنكي', OTHER: 'أخرى',
};

/**
 * رقم الفاتورة التالي. بيتاخد جوه نفس الـ transaction بتاعة الحفظ، فلو الحفظ فشل
 * الرقم بيرجع تاني (مفيش فجوات)، والصف بيتقفل لحد الـ commit فمفيش رقمين زي بعض.
 */
async function nextInvoiceNumber(tx: Prisma.TransactionClient): Promise<number> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "Counter" ("key", "value") VALUES ('invoice', 1)
    ON CONFLICT ("key") DO UPDATE SET "value" = "Counter"."value" + 1
    RETURNING "value"`;
  return Number(rows[0].value);
}

const money = (d: Prisma.Decimal | number) => `${Number(d).toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م`;

@Injectable()
export class InvoicesService {
  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  async list(user: AuthUser, q: InvoiceQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.InvoiceWhereInput = {};
    if (user.role === Role.CUSTOMER) where.customerId = user.id;
    else if (user.role === Role.TECHNICIAN) where.technicianId = user.id;
    else {
      if (q.customerId) where.customerId = q.customerId;
      if (q.technicianId) where.technicianId = q.technicianId;
    }
    if (q.type) where.type = q.type;
    if (q.status) where.status = q.status;
    if (q.machineId) where.machineId = q.machineId;
    if (q.ticketId) where.ticketId = q.ticketId;
    if (q.from || q.to) {
      where.createdAt = { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) };
    }
    const [items, total, sums] = await Promise.all([
      this.prisma.invoice.findMany({ where, include: invoiceInclude, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.invoice.count({ where }),
      this.prisma.invoice.groupBy({ by: ['status'], where, _sum: { total: true, paidAmount: true } }),
    ]);
    const totals = Object.fromEntries(sums.map((s) => [s.status, Number(s._sum.total ?? 0)]));
    // الباقي فعلاً على الفواتير اللي لسه متدفعتش بالكامل (بعد خصم الدفعات الجزئية)
    const unpaid = sums.find((s) => s.status === InvoiceStatus.UNPAID);
    const outstanding = unpaid ? Number(unpaid._sum.total ?? 0) - Number(unpaid._sum.paidAmount ?? 0) : 0;
    return { ...paged(items, total, page, pageSize), totals, outstanding };
  }

  async get(user: AuthUser, id: number) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      include: { ...invoiceInclude, cashMovements: true },
    });
    if (!inv) throw new NotFoundException('الفاتورة غير موجودة');
    if (user.role === Role.CUSTOMER && inv.customerId !== user.id) throw new ForbiddenException();
    if (user.role === Role.TECHNICIAN && inv.technicianId !== user.id) throw new ForbiddenException();
    return inv;
  }

  // ---------- فاتورة صيانة / حبر ----------
  /**
   * الفني يعمل فاتورة على بلاغ. كل بند صنف بيتخصم من عهدة الفني
   * في نفس الـ transaction، ولو الكمية مش كفاية الفاتورة كلها بتترفض.
   */
  async createService(user: AuthUser, dto: CreateServiceInvoiceDto) {
    // فاتورة اتعملت من غير نت واتبعتت قبل كده (المزامنة اتكررت): نرجّع نفس الفاتورة
    if (dto.clientRef) {
      const dup = await this.findByClientRef(user, dto.clientRef);
      if (dup) return dup;
    }
    let offlineAt: Date | undefined;
    if (dto.offlineCreatedAt) {
      offlineAt = new Date(dto.offlineCreatedAt);
      if (offlineAt.getTime() > Date.now() + 5 * 60_000) throw new BadRequestException('وقت الفاتورة في المستقبل، راجع ساعة الموبايل');
    }
    try {
      return await this.createServiceInner(user, dto, offlineAt);
    } catch (e) {
      // طلبين بنفس الكود وصلوا في نفس اللحظة
      if (dto.clientRef && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const dup = await this.findByClientRef(user, dto.clientRef);
        if (dup) return dup;
      }
      throw e;
    }
  }

  private async findByClientRef(user: AuthUser, clientRef: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { clientRef }, select: { id: true, createdById: true } });
    if (!inv) return null;
    if (inv.createdById !== user.id) throw new ConflictException('كود الفاتورة مستخدم قبل كده');
    return this.get({ ...user, role: Role.ADMIN }, inv.id);
  }

  private async createServiceInner(user: AuthUser, dto: CreateServiceInvoiceDto, offlineAt?: Date) {
    const ticket = await this.prisma.ticket.findUnique({ where: { id: dto.ticketId }, include: { machine: true } });
    if (!ticket) throw new NotFoundException('البلاغ غير موجود');
    if (user.role === Role.TECHNICIAN && ticket.technicianId !== user.id) {
      throw new ForbiddenException('البلاغ مش متعيّن لك');
    }
    const allowed: TicketStatus[] = [TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS, TicketStatus.DONE];
    if (user.role === Role.TECHNICIAN && !allowed.includes(ticket.status)) {
      throw new BadRequestException('لا يمكن عمل فاتورة على بلاغ مغلق');
    }
    const isAdmin = user.role === Role.ADMIN;
    const technicianId = ticket.technicianId;
    const machineCovered = isCovered(ticket.machine);

    const itemIds = dto.lines.filter((l) => l.itemId).map((l) => l.itemId!);
    if (itemIds.length && !technicianId) throw new BadRequestException('لازم يكون في فني متعيّن عشان تتخصم الأصناف من عهدته');
    const items = new Map(
      (await this.prisma.item.findMany({ where: { id: { in: itemIds } } })).map((i) => [i.id, i]),
    );

    const lines = dto.lines.map((l) => {
      let covered = l.covered ?? machineCovered;
      // الفني ميقدرش يعتبر بند مجاني على ماكينة مش مشمولة
      if (!isAdmin && !machineCovered) covered = false;
      if (l.itemId) {
        const item = items.get(l.itemId);
        if (!item) throw new BadRequestException('صنف غير موجود');
        const unitPrice = isAdmin && l.unitPrice !== undefined ? l.unitPrice : item.price;
        return { itemId: item.id, description: l.description?.trim() || item.name, qty: l.qty, unitPrice, unitCost: item.cost, covered, itemName: item.name };
      }
      if (!l.description?.trim()) throw new BadRequestException('وصف بند الخدمة مطلوب');
      if (l.unitPrice === undefined) throw new BadRequestException(`سعر البند "${l.description}" مطلوب`);
      return { itemId: null, description: l.description.trim(), qty: l.qty, unitPrice: l.unitPrice, unitCost: new Prisma.Decimal(0), covered, itemName: '' };
    });

    const totals = invoiceTotals(lines, dto.discount ?? 0);
    const free = totals.total.isZero();
    // الفني بيحصّل بعد ما العميل يوافق على الفاتورة من التطبيق
    if (!isAdmin && dto.collectNow && !free) {
      throw new BadRequestException('التحصيل بيتسجل بعد موافقة العميل على الفاتورة');
    }
    // المدير: الدفع قبل موافقة العميل من التطبيق لازم يتأكد صراحة
    if (isAdmin && dto.collectNow && !free && !dto.confirmUnapproved) {
      throw new BadRequestException('العميل لسه موافقش على الفاتورة. لو استلمت الفلوس فعلاً، أكّد إن الدفع اتعمل قبل موافقته');
    }
    const collect = isAdmin && !free && !!dto.collectNow;
    const status = free || collect ? InvoiceStatus.PAID : InvoiceStatus.UNPAID;

    const invoice = await this.prisma.$transaction(async (tx) => {
      const number = await nextInvoiceNumber(tx);
      const inv = await tx.invoice.create({
        data: {
          number,
          type: InvoiceType.SERVICE,
          status,
          customerId: ticket.customerId,
          machineId: ticket.machineId,
          ticketId: ticket.id,
          technicianId,
          createdById: user.id,
          subtotal: totals.subtotal,
          discount: totals.discount,
          total: totals.total,
          notes: dto.notes,
          clientRef: dto.clientRef,
          offlineCreatedAt: offlineAt,
          paidAt: status === InvoiceStatus.PAID ? new Date() : null,
          paidAmount: collect ? totals.total : 0,
          lines: {
            create: lines.map((l, i) => ({
              itemId: l.itemId,
              description: l.description,
              qty: l.qty,
              unitPrice: l.unitPrice,
              unitCost: l.unitCost,
              covered: l.covered,
              total: totals.lineTotals[i],
            })),
          },
        },
      });
      for (const l of lines) {
        if (!l.itemId) continue;
        await decrementCustody(tx, technicianId!, l.itemId, l.qty, l.itemName);
        await recordMovement(tx, {
          technicianId: technicianId!, itemId: l.itemId, type: CustodyMovementType.CONSUME, qty: l.qty,
          createdById: user.id, invoiceId: inv.id, note: `فاتورة #${inv.number} - بلاغ #${ticket.id}`,
        });
      }
      if (collect) {
        const collectorId = dto.paidToOffice ? null : technicianId;
        await tx.payment.create({
          data: {
            invoiceId: inv.id, amount: totals.total, method: dto.method ?? PaymentMethod.CASH, collectedById: collectorId, createdById: user.id,
            note: 'دفع وقت عمل الفاتورة (قبل موافقة العميل من التطبيق)',
          },
        });
        if (collectorId) {
          await tx.cashMovement.create({
            data: { technicianId: collectorId, type: CashMovementType.COLLECT, amount: totals.total, invoiceId: inv.id, createdById: user.id, note: `تحصيل فاتورة #${inv.number}` },
          });
        }
      }
      await tx.ticketEvent.create({
        data: { ticketId: ticket.id, actorId: user.id, fromStatus: ticket.status, toStatus: ticket.status, note: `فاتورة #${inv.number} بإجمالي ${money(totals.total)}${offlineAt ? ` (اتعملت من غير نت ${offlineAt.toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' })})` : ''}` },
      });
      return inv;
    });

    // فاتورة الفني بتوصل للعميل مع إشعار "تم التنفيذ". فاتورة المدير بتتبعت على طول.
    if (isAdmin) {
      await this.notifications.notifyUsers([ticket.customerId], {
        title: `فاتورة جديدة #${invoice.number}`,
        body: free ? 'فاتورة مشمولة بالضمان / العقد بدون مقابل' : `الإجمالي ${money(totals.total)}${collect ? ' - تم التحصيل' : ''}`,
        data: { type: 'invoice', id: String(invoice.id) },
      });
    }
    return this.get({ ...user, role: Role.ADMIN }, invoice.id);
  }

  // ---------- فاتورة إيجار ----------
  private async rentalContext(machineId: number) {
    const machine = await this.prisma.machine.findUnique({ where: { id: machineId }, include: { contract: true, customer: true } });
    if (!machine) throw new NotFoundException('الماكينة غير موجودة');
    if (machine.ownership !== MachineOwnership.RENTAL || !machine.contract) {
      throw new BadRequestException('الماكينة مش إيجار أو مفيش عقد مسجل لها');
    }
    const lastInvoice = await this.prisma.invoice.findFirst({
      where: { machineId, type: InvoiceType.RENTAL, status: { not: InvoiceStatus.CANCELLED } },
      orderBy: [{ periodEnd: 'desc' }, { createdAt: 'desc' }],
    });
    return { machine, contract: machine.contract, lastInvoice };
  }

  /** حساب مقترح لفاتورة الإيجار من آخر قراءة عداد - المدير يراجعه ويعدّله */
  async rentalPreview(q: RentalPreviewQuery) {
    const { machine, contract, lastInvoice } = await this.rentalContext(q.machineId);
    const previousCounter = lastInvoice?.currentCounter ?? contract.initialCounter;
    const periodStart = lastInvoice?.periodEnd ?? contract.startDate;
    const latestReading = await this.prisma.meterReading.findFirst({
      where: { machineId: machine.id },
      orderBy: { createdAt: 'desc' },
    });
    const currentCounter = q.currentCounter ?? latestReading?.counter ?? previousCounter;
    const warnings: string[] = [];
    if (!latestReading) warnings.push('مفيش قراءة عداد مسجلة للماكينة');
    else if (lastInvoice && latestReading.createdAt <= lastInvoice.createdAt && q.currentCounter === undefined) {
      warnings.push('مفيش قراءة عداد جديدة من بعد آخر فاتورة');
    }
    let calc = null;
    try {
      calc = computeRental({ ...contract, previousCounter, currentCounter });
    } catch (e) {
      warnings.push((e as Error).message);
    }
    return {
      machine: { id: machine.id, model: machine.model, serialNumber: machine.serialNumber },
      customer: { id: machine.customer.id, name: machine.customer.name },
      contract,
      lastInvoiceId: lastInvoice?.id ?? null,
      lastInvoiceNumber: lastInvoice?.number ?? null,
      latestReading,
      periodStart,
      periodEnd: new Date(),
      previousCounter,
      currentCounter,
      calculation: calc,
      warnings,
    };
  }

  async createRental(user: AuthUser, dto: CreateRentalInvoiceDto) {
    const { machine, contract } = await this.rentalContext(dto.machineId);
    if (new Date(dto.periodStart) > new Date(dto.periodEnd)) {
      throw new BadRequestException('بداية الفترة بعد نهايتها');
    }
    if (dto.currentCounter < dto.previousCounter) {
      throw new BadRequestException(`العداد الحالي (${dto.currentCounter}) أقل من العداد السابق (${dto.previousCounter})`);
    }
    const baseFee = dto.baseFee ?? contract.baseFee;
    const baseCopies = dto.baseCopies ?? contract.baseCopies;
    const extraCopyPrice = dto.extraCopyPrice ?? contract.extraCopyPrice;
    const calc = computeRental({ baseFee, baseCopies, extraCopyPrice, previousCounter: dto.previousCounter, currentCounter: dto.currentCounter });

    const lines = [
      { description: `إيجار أساسي (حتى ${baseCopies} نسخة)`, qty: 1, unitPrice: calc.baseFee, covered: false },
    ];
    if (calc.extraCopies > 0) {
      lines.push({ description: `نسخ زيادة (${calc.extraCopies} نسخة × ${Number(extraCopyPrice)})`, qty: 1, unitPrice: calc.extraAmount, covered: false });
    }
    for (const e of dto.extraLines ?? []) {
      lines.push({ description: e.description, qty: e.qty, unitPrice: new Prisma.Decimal(e.unitPrice), covered: false });
    }
    const totals = invoiceTotals(lines, dto.discount ?? 0);

    const invoice = await this.prisma.$transaction(async (tx) => tx.invoice.create({
      data: {
        number: await nextInvoiceNumber(tx),
        type: InvoiceType.RENTAL,
        customerId: machine.customerId,
        machineId: machine.id,
        createdById: user.id,
        subtotal: totals.subtotal,
        discount: totals.discount,
        total: totals.total,
        notes: dto.notes,
        periodStart: new Date(dto.periodStart),
        periodEnd: new Date(dto.periodEnd),
        previousCounter: dto.previousCounter,
        currentCounter: dto.currentCounter,
        copies: calc.copies,
        baseCopies,
        extraCopies: calc.extraCopies,
        baseFee: calc.baseFee,
        extraCopyPrice,
        lines: {
          create: lines.map((l, i) => ({ description: l.description, qty: l.qty, unitPrice: l.unitPrice, covered: false, total: totals.lineTotals[i] })),
        },
      },
    }));
    await this.notifications.notifyUsers([machine.customerId], {
      title: `فاتورة إيجار #${invoice.number}`,
      body: `${machineName(machine)}: ${calc.copies} نسخة - الإجمالي ${money(totals.total)}`,
      data: { type: 'invoice', id: String(invoice.id) },
    });
    return this.get(user, invoice.id);
  }

  // ---------- الدفع والإلغاء ----------
  /**
   * تسجيل دفعة (كاملة أو جزئية). الفلوس اللي الفني استلمها بتدخل عهدته النقدية،
   * والباقي (تحويل أو دفع في المكتب) بيتسجل إنه وصل الإدارة على طول.
   */
  async pay(user: AuthUser, id: number, dto: PayDto) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, include: { ticket: true } });
    if (!inv) throw new NotFoundException('الفاتورة غير موجودة');
    if (inv.status !== InvoiceStatus.UNPAID) throw new BadRequestException('الفاتورة مش في حالة انتظار الدفع');

    let collectorId: number | null = null;
    if (user.role === Role.TECHNICIAN) {
      if (inv.technicianId !== user.id) throw new ForbiddenException();
      if (inv.type === InvoiceType.SERVICE && !inv.customerApprovedAt) {
        throw new BadRequestException('العميل لسه موافقش على الفاتورة من التطبيق');
      }
      collectorId = user.id;
    } else {
      // ترتيب المراحل: فاتورة الصيانة بتتدفع بعد موافقة العميل، إلا لو المدير أكّد إنه استلم فعلاً
      if (inv.type === InvoiceType.SERVICE && !inv.customerApprovedAt && !dto.confirmUnapproved) {
        throw new BadRequestException('العميل لسه موافقش على الفاتورة. لو استلمت الفلوس فعلاً، أكّد إن الدفع اتعمل قبل موافقته');
      }
      if (dto.collectedByTechnicianId) {
        const tech = await this.prisma.user.findFirst({ where: { id: dto.collectedByTechnicianId, role: Role.TECHNICIAN } });
        if (!tech) throw new BadRequestException('الفني غير موجود');
        collectorId = tech.id;
      }
    }
    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();
    if (paidAt.getTime() > Date.now() + 60_000) throw new BadRequestException('تاريخ الدفع في المستقبل');
    const method = dto.method ?? PaymentMethod.CASH;

    const result = await this.prisma.$transaction(async (tx) => {
      // قفل صف الفاتورة عشان دفعتين في نفس اللحظة ميعدّوش الإجمالي
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${id} FOR UPDATE`;
      const cur = await tx.invoice.findUniqueOrThrow({ where: { id } });
      if (cur.status !== InvoiceStatus.UNPAID) throw new BadRequestException('الفاتورة اتدفعت بالفعل');
      const remaining = new Prisma.Decimal(cur.total).sub(cur.paidAmount);
      const amount = dto.amount !== undefined ? new Prisma.Decimal(dto.amount) : remaining;
      if (amount.lte(0)) throw new BadRequestException('المبلغ لازم يكون أكبر من صفر');
      if (amount.gt(remaining)) throw new BadRequestException(`المبلغ أكبر من الباقي على الفاتورة (${remaining.toFixed(2)})`);
      const paidAmount = new Prisma.Decimal(cur.paidAmount).add(amount);
      const full = paidAmount.gte(cur.total);
      await tx.payment.create({
        data: { invoiceId: id, amount, method, paidAt, collectedById: collectorId, createdById: user.id, note: dto.note },
      });
      if (collectorId) {
        await tx.cashMovement.create({
          data: { technicianId: collectorId, type: CashMovementType.COLLECT, amount, invoiceId: id, createdById: user.id, note: dto.note ?? `تحصيل فاتورة #${cur.number}` },
        });
      }
      await tx.invoice.update({
        where: { id },
        data: { paidAmount, ...(full ? { status: InvoiceStatus.PAID, paidAt } : {}) },
      });
      return { amount, remaining: new Prisma.Decimal(cur.total).sub(paidAmount), full };
    });
    await this.notifications.notifyUsers([inv.customerId], {
      title: result.full ? `تم دفع الفاتورة #${inv.number} بالكامل` : `تم استلام دفعة من الفاتورة #${inv.number}`,
      body: result.full
        ? `آخر دفعة ${money(result.amount)} (${METHOD_AR[method]})`
        : `المبلغ ${money(result.amount)} (${METHOD_AR[method]})، والباقي ${money(result.remaining)}`,
      data: { type: 'invoice', id: String(id) },
    });
    return this.get({ ...user, role: Role.ADMIN }, id);
  }

  /**
   * إلغاء فاتورة: الأصناف ترجع لعهدة الفني. لو الفاتورة اتدفع منها حاجة:
   * - اللي لسه مع الفني (موجود في رصيده) بيترد منه للعميل
   * - اللي الفني ورّده أو اللي اتدفع للإدارة مباشرة بيتسجل مرتجع للعميل من خزنة الإدارة
   * فرصيد الفني عمره ما يبقى بالسالب.
   */
  async cancel(user: AuthUser, id: number, reason: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, include: { lines: true } });
    if (!inv) throw new NotFoundException('الفاتورة غير موجودة');
    if (inv.status === InvoiceStatus.CANCELLED) throw new BadRequestException('الفاتورة ملغية بالفعل');
    // الفني يقدر يلغي فاتورته عشان يعدّلها، طالما العميل موافقش عليها ومتدفعش منها حاجة
    if (user.role === Role.TECHNICIAN) {
      if (inv.technicianId !== user.id) throw new ForbiddenException();
      if (inv.customerApprovedAt || inv.status !== InvoiceStatus.UNPAID || new Prisma.Decimal(inv.paidAmount).gt(0)) {
        throw new BadRequestException('مينفعش تلغي فاتورة العميل وافق عليها أو اتدفع منها، تواصل مع الإدارة');
      }
    }

    const refund = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${id} FOR UPDATE`;
      const cur = await tx.invoice.findUniqueOrThrow({ where: { id }, include: { cashMovements: true } });
      if (cur.status === InvoiceStatus.CANCELLED) throw new BadRequestException('الفاتورة ملغية بالفعل');
      if (cur.technicianId) {
        for (const l of inv.lines) {
          if (!l.itemId) continue;
          await incrementCustody(tx, cur.technicianId, l.itemId, l.qty);
          await recordMovement(tx, {
            technicianId: cur.technicianId, itemId: l.itemId, type: CustodyMovementType.REVERSE, qty: l.qty,
            createdById: user.id, invoiceId: id, note: `إلغاء فاتورة #${cur.number}`,
          });
        }
      }
      // الكاش اللي اتحصّل للفاتورة دي عن طريق كل فني
      const byTech = new Map<number, Prisma.Decimal>();
      for (const c of cur.cashMovements) {
        const sign = c.type === CashMovementType.COLLECT ? 1 : c.type === CashMovementType.REVERSE ? -1 : 0;
        if (!sign) continue;
        byTech.set(c.technicianId, (byTech.get(c.technicianId) ?? new Prisma.Decimal(0)).add(new Prisma.Decimal(c.amount).mul(sign)));
      }
      let fromTechs = new Prisma.Decimal(0);
      for (const [technicianId, collected] of byTech) {
        if (collected.lte(0)) continue;
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${technicianId} FOR UPDATE`;
        const rows = await tx.cashMovement.groupBy({ by: ['type'], where: { technicianId }, _sum: { amount: true } });
        const balance = rows.reduce(
          (s, r) => s.add(new Prisma.Decimal(r._sum.amount ?? 0).mul(r.type === CashMovementType.COLLECT ? 1 : -1)),
          new Prisma.Decimal(0),
        );
        // اللي لسه في إيد الفني بس هو اللي يترد منه
        const back = Prisma.Decimal.min(collected, Prisma.Decimal.max(balance, 0));
        if (back.gt(0)) {
          await tx.cashMovement.create({
            data: { technicianId, type: CashMovementType.REVERSE, amount: back, invoiceId: id, createdById: user.id, note: `إلغاء فاتورة #${cur.number}: الفني يرجّع المبلغ للعميل` },
          });
          fromTechs = fromTechs.add(back);
        }
      }
      const paid = new Prisma.Decimal(cur.paidAmount);
      const fromAdmin = Prisma.Decimal.max(paid.sub(fromTechs), 0);
      const refundNote = paid.gt(0)
        ? `المرتجع للعميل: ${money(fromTechs)} من الفني، و${money(fromAdmin)} من خزنة الإدارة`
        : null;
      await tx.invoice.update({
        where: { id },
        data: {
          status: InvoiceStatus.CANCELLED,
          cancelledAt: new Date(),
          refundedAmount: fromAdmin,
          notes: [cur.notes, `سبب الإلغاء: ${reason}`, refundNote].filter(Boolean).join('\n'),
        },
      });
      return { paid, fromTechs, fromAdmin };
    });
    await this.notifications.notifyUsers([inv.customerId, ...(inv.technicianId ? [inv.technicianId] : [])], {
      title: `تم إلغاء الفاتورة #${inv.number}`,
      body: refund.paid.gt(0) ? `${reason}. هيرجعلك ${money(refund.paid)}` : reason,
      data: { type: 'invoice', id: String(id) },
    });
    return this.get(user, id);
  }
}
