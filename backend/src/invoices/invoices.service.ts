import { CASH_SIGN } from '../common/cash';
import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import {
  CashMovementType, CustodyMovementType, InvoiceStatus, InvoiceType, MachineOwnership, PaymentMethod, Prisma, Role, StockMoveType, TicketStatus,
} from '@prisma/client';
import { AuthUser } from '../common/auth.decorators';
import { pageArgs, paged } from '../common/pagination';
import { briefUserSelect } from '../common/user-select';
import { decrementCustody, incrementCustody, recordMovement } from '../custody/custody.ops';
import { assertCounterNotBack, isCovered, machineName } from '../machines/machine.helpers';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { invoiceTotals } from './billing';
import { changeMainStock, LowAlert, notifyLowStock } from '../stock/main-stock';
import { CreateServiceInvoiceDto, InvoiceQuery, PayDto, UpdateServiceInvoiceDto, WorkshopInvoiceDto } from './invoices.dto';

const invoiceInclude = {
  lines: { include: { item: { select: { id: true, name: true, unit: true } } } },
  customer: { select: { ...briefUserSelect, address: true, companyName: true } },
  technician: { select: briefUserSelect },
  createdBy: { select: { id: true, name: true, role: true } },
  machine: { select: { id: true, model: true, brand: true, serialNumber: true, ownership: true } },
  ticket: { select: { id: true, type: true, status: true } },
  workshopOrder: { select: { id: true, status: true, location: { select: { id: true, name: true } } } },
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

/**
 * سعر بند صنف: المدير يكتب أي سعر. غيره (الفني ومدير الفنيين) يقدر يزوّد بس:
 * لو للصنف سعر بيع مينفعش يكتب أقل منه، ولو ملوش سعر لازم يكتب السعر.
 */
function itemLinePrice(isAdmin: boolean, item: { name: string; price: Prisma.Decimal }, unitPrice?: number) {
  if (isAdmin) return unitPrice !== undefined ? unitPrice : item.price;
  const min = new Prisma.Decimal(item.price);
  if (unitPrice === undefined) {
    if (min.lte(0)) throw new BadRequestException(`اكتب سعر "${item.name}"، مفيش له سعر بيع متسجل`);
    return min;
  }
  if (min.gt(0) && new Prisma.Decimal(unitPrice).lt(min)) {
    throw new BadRequestException(`سعر "${item.name}" مينفعش يقل عن ${min.toFixed(2)} ج.م`);
  }
  return unitPrice;
}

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
    if (q.workshopOrderId) where.workshopOrderId = q.workshopOrderId;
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

  // ---------- فاتورة صيانة خارجية (على بلاغ) ----------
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

    // لازم يكون في رقم عداد وصورة تست قبل الفاتورة: موجودين على البلاغ أو بيتبعتوا دلوقتي
    const existingReading = await this.prisma.meterReading.findFirst({
      where: { ticketId: ticket.id }, orderBy: { createdAt: 'desc' },
    });
    const newCounter = dto.counter;
    const newTest = dto.testSheetUrl?.trim();
    if (!existingReading && newCounter === undefined) {
      throw new BadRequestException('رقم العداد مطلوب لعمل الفاتورة');
    }
    if (!ticket.testSheetUrl && !newTest) {
      throw new BadRequestException('صورة التست مطلوبة لعمل الفاتورة');
    }
    if (newCounter !== undefined) await assertCounterNotBack(this.prisma, ticket.machineId, newCounter);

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
        const unitPrice = itemLinePrice(isAdmin, item, l.unitPrice);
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
      // تسجيل العداد / صورة التست اللي اتبعتوا مع الفاتورة لو البلاغ كان ناقصهم
      if (newTest && !ticket.testSheetUrl) {
        await tx.ticket.update({ where: { id: ticket.id }, data: { testSheetUrl: newTest } });
      }
      if (newCounter !== undefined) {
        await tx.meterReading.create({
          data: { machineId: ticket.machineId, counter: newCounter, imageUrl: newTest ?? ticket.testSheetUrl ?? null, uploadedById: user.id, ticketId: ticket.id },
        });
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

  // ---------- فاتورة صيانة داخلية (على طلب صيانة داخلية) ----------
  /**
   * المدير يعمل فاتورة لماكينة في مكان الصيانة. الأصناف بتتخصم من المخزن الرئيسي،
   * والعربون اللي اتأكد بيتخصم تلقائياً كدفعات على الفاتورة.
   */
  async createWorkshop(user: AuthUser, orderId: number, dto: WorkshopInvoiceDto) {
    const order = await this.prisma.workshopOrder.findUnique({ where: { id: orderId }, include: { machine: true } });
    if (!order) throw new NotFoundException('الطلب غير موجود');
    if (['REQUESTED', 'REJECTED', 'CANCELLED'].includes(order.status)) {
      throw new BadRequestException('مينفعش تعمل فاتورة قبل استلام الماكينة أو على طلب ملغي/مرفوض');
    }
    const machineCovered = isCovered(order.machine);
    const itemIds = dto.lines.filter((l) => l.itemId).map((l) => l.itemId!);
    const items = new Map((await this.prisma.item.findMany({ where: { id: { in: itemIds } } })).map((i) => [i.id, i]));
    const lines = dto.lines.map((l) => {
      const covered = l.covered ?? machineCovered;
      if (l.itemId) {
        const item = items.get(l.itemId);
        if (!item) throw new BadRequestException('صنف غير موجود');
        const unitPrice = itemLinePrice(user.role === Role.ADMIN, item, l.unitPrice);
        return { itemId: item.id, description: l.description?.trim() || item.name, qty: l.qty, unitPrice, unitCost: item.cost, covered, itemName: item.name };
      }
      if (!l.description?.trim()) throw new BadRequestException('وصف بند الخدمة مطلوب');
      if (l.unitPrice === undefined) throw new BadRequestException(`سعر البند "${l.description}" مطلوب`);
      return { itemId: null, description: l.description.trim(), qty: l.qty, unitPrice: l.unitPrice, unitCost: new Prisma.Decimal(0), covered, itemName: '' };
    });
    const totals = invoiceTotals(lines, dto.discount ?? 0);

    const lowAlerts: (LowAlert | null)[] = [];
    const invoice = await this.prisma.$transaction(async (tx) => {
      const number = await nextInvoiceNumber(tx);
      const free = totals.total.isZero();
      const inv = await tx.invoice.create({
        data: {
          number,
          type: InvoiceType.SERVICE,
          status: free ? InvoiceStatus.PAID : InvoiceStatus.UNPAID,
          paidAt: free ? new Date() : null,
          customerId: order.customerId,
          machineId: order.machineId,
          workshopOrderId: order.id,
          createdById: user.id,
          subtotal: totals.subtotal,
          discount: totals.discount,
          total: totals.total,
          notes: dto.notes,
          // اتعملت في المعرض قدام العميل
          customerApprovedAt: new Date(),
          lines: {
            create: lines.map((l, i) => ({
              itemId: l.itemId, description: l.description, qty: l.qty, unitPrice: l.unitPrice,
              unitCost: l.unitCost, covered: l.covered, total: totals.lineTotals[i],
            })),
          },
        },
      });
      // الخصم من المخزن الرئيسي (ذرّي: لو الكمية مش كفاية الفاتورة كلها بتترفض)
      for (const l of lines) {
        if (!l.itemId) continue;
        lowAlerts.push(await changeMainStock(tx, {
          itemId: l.itemId, delta: -l.qty, type: StockMoveType.INVOICE, invoiceId: inv.id, createdById: user.id,
          note: `فاتورة صيانة داخلية #${inv.number}`, errorMessage: `الكمية في المخزن من "${l.itemName}" مش كفاية`,
        }));
      }
      await tx.workshopEvent.create({
        data: { orderId: order.id, actorId: user.id, fromStatus: order.status, toStatus: order.status, note: `فاتورة #${inv.number} بإجمالي ${money(totals.total)}` },
      });
      if (!free) await this.applyDeposits(tx, inv.id, user.id);
      if (dto.collectNow && !free) {
        const cur = await tx.invoice.findUniqueOrThrow({ where: { id: inv.id } });
        const remaining = new Prisma.Decimal(cur.total).sub(cur.paidAmount);
        if (remaining.gt(0)) {
          await tx.payment.create({
            data: { invoiceId: inv.id, amount: remaining, method: dto.method ?? PaymentMethod.CASH, createdById: user.id, note: 'دفع في مكان الصيانة وقت عمل الفاتورة' },
          });
          await tx.invoice.update({ where: { id: inv.id }, data: { paidAmount: cur.total, status: InvoiceStatus.PAID, paidAt: new Date() } });
        }
      }
      return inv;
    });

    await notifyLowStock(this.prisma, this.notifications, lowAlerts);
    const fresh = await this.get({ ...user, role: Role.ADMIN }, invoice.id);
    const remaining = new Prisma.Decimal(fresh.total).sub(fresh.paidAmount);
    await this.notifications.notifyUsers([order.customerId], {
      title: `فاتورة صيانة #${invoice.number}`,
      body: `الإجمالي ${money(fresh.total)}${new Prisma.Decimal(fresh.paidAmount).gt(0) ? `، المدفوع ${money(fresh.paidAmount)}` : ''}${remaining.gt(0) ? `، الباقي ${money(remaining)}` : ' - تم الدفع'}`,
      data: { type: 'invoice', id: String(invoice.id) },
    });
    return fresh;
  }

  /**
   * يخصم العربون المؤكَّد (اللي لسه ليه رصيد) من فاتورة طلب الصيانة الداخلية المفتوحة.
   * بيتنادى جوه transaction: وقت عمل الفاتورة، ووقت تأكيد عربون جديد.
   */
  async applyDeposits(tx: Prisma.TransactionClient, invoiceId: number, userId: number) {
    await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoiceId} FOR UPDATE`;
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    if (inv.status !== InvoiceStatus.UNPAID || !inv.workshopOrderId) return;
    let remaining = new Prisma.Decimal(inv.total).sub(inv.paidAmount);
    const deposits = await tx.deposit.findMany({ where: { orderId: inv.workshopOrderId, status: 'APPROVED' }, orderBy: { createdAt: 'asc' } });
    let paid = new Prisma.Decimal(inv.paidAmount);
    for (const d of deposits) {
      if (remaining.lte(0)) break;
      const free = new Prisma.Decimal(d.amount).sub(d.appliedAmount);
      if (free.lte(0)) continue;
      const use = Prisma.Decimal.min(free, remaining);
      await tx.payment.create({
        data: { invoiceId, amount: use, method: d.method, depositId: d.id, createdById: userId, note: `خصم من العربون #${d.id}` },
      });
      await tx.deposit.update({ where: { id: d.id }, data: { appliedAmount: new Prisma.Decimal(d.appliedAmount).add(use) } });
      remaining = remaining.sub(use);
      paid = paid.add(use);
    }
    if (paid.gt(inv.paidAmount)) {
      const full = paid.gte(inv.total);
      await tx.invoice.update({ where: { id: invoiceId }, data: { paidAmount: paid, ...(full ? { status: InvoiceStatus.PAID, paidAt: new Date() } : {}) } });
    }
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
      if (inv.ticketId && !inv.customerApprovedAt) {
        throw new BadRequestException('العميل لسه موافقش على الفاتورة من التطبيق');
      }
      collectorId = user.id;
    } else {
      // ترتيب المراحل: فاتورة الصيانة بتتدفع بعد موافقة العميل، إلا لو المدير أكّد إنه استلم فعلاً
      // فاتورة الصيانة الداخلية بتتعمل قدام العميل في المعرض، فمش محتاجة موافقة من التطبيق
      if (inv.ticketId && !inv.customerApprovedAt && !dto.confirmUnapproved) {
        throw new BadRequestException('العميل لسه موافقش على الفاتورة. لو استلمت الفلوس فعلاً، أكّد إن الدفع اتعمل قبل موافقته');
      }
      if (dto.collectedByTechnicianId) {
        const tech = await this.prisma.user.findFirst({ where: { id: dto.collectedByTechnicianId, role: Role.TECHNICIAN, deletedAt: null } });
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
  /**
   * تعديل فاتورة خدمة غير مدفوعة (المدير فقط): بنود/كميات/أسعار/خصم.
   * بيرجّع أصناف البنود القديمة لعهدة الفني، ويخصم البنود الجديدة، ويعيد حساب الإجمالي.
   * ممنوع لو اتدفع منها حاجة أو كانت ملغية أو فاتورة صيانة داخلية.
   */
  async updateService(user: AuthUser, id: number, dto: UpdateServiceInvoiceDto) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      include: { lines: true, machine: true, _count: { select: { payments: true } } },
    });
    if (!inv) throw new NotFoundException('الفاتورة غير موجودة');
    if (inv.type !== InvoiceType.SERVICE || inv.workshopOrderId) {
      throw new BadRequestException('النوع ده من الفواتير مينفعش يتعدّل');
    }
    if (inv.status !== InvoiceStatus.UNPAID || new Prisma.Decimal(inv.paidAmount).gt(0) || inv._count.payments > 0) {
      throw new BadRequestException('مينفعش تعديل غير الفاتورة غير المدفوعة. لو اتدفع منها حاجة، الغيها واعمل واحدة جديدة');
    }

    const machineCovered = inv.machine ? isCovered(inv.machine) : false;
    const technicianId = inv.technicianId;
    const itemIds = dto.lines.filter((l) => l.itemId).map((l) => l.itemId!);
    if (itemIds.length && !technicianId) throw new BadRequestException('لازم يكون في فني متعيّن عشان تتخصم الأصناف من عهدته');
    const items = new Map((await this.prisma.item.findMany({ where: { id: { in: itemIds } } })).map((i) => [i.id, i]));
    const lines = dto.lines.map((l) => {
      const covered = l.covered ?? machineCovered;
      if (l.itemId) {
        const item = items.get(l.itemId);
        if (!item) throw new BadRequestException('صنف غير موجود');
        const unitPrice = itemLinePrice(true, item, l.unitPrice);
        return { itemId: item.id, description: l.description?.trim() || item.name, qty: l.qty, unitPrice, unitCost: item.cost, covered, itemName: item.name };
      }
      if (!l.description?.trim()) throw new BadRequestException('وصف بند الخدمة مطلوب');
      if (l.unitPrice === undefined) throw new BadRequestException(`سعر البند "${l.description}" مطلوب`);
      return { itemId: null, description: l.description.trim(), qty: l.qty, unitPrice: l.unitPrice, unitCost: new Prisma.Decimal(0), covered, itemName: '' };
    });
    const totals = invoiceTotals(lines, dto.discount ?? Number(inv.discount));

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${id} FOR UPDATE`;
      const cur = await tx.invoice.findUniqueOrThrow({ where: { id }, include: { lines: true, _count: { select: { payments: true } } } });
      if (cur.status !== InvoiceStatus.UNPAID || new Prisma.Decimal(cur.paidAmount).gt(0) || cur._count.payments > 0) {
        throw new BadRequestException('الفاتورة اتغيرت، حدّث الصفحة وحاول تاني');
      }
      // رجّع أصناف البنود القديمة لعهدة الفني
      if (technicianId) {
        for (const l of cur.lines) {
          if (!l.itemId) continue;
          await incrementCustody(tx, technicianId, l.itemId, l.qty);
          await recordMovement(tx, { technicianId, itemId: l.itemId, type: CustodyMovementType.REVERSE, qty: l.qty, createdById: user.id, invoiceId: id, note: `تعديل فاتورة #${cur.number}` });
        }
      }
      // اخصم أصناف البنود الجديدة
      if (technicianId) {
        for (const l of lines) {
          if (!l.itemId) continue;
          await decrementCustody(tx, technicianId, l.itemId, l.qty, l.itemName);
          await recordMovement(tx, { technicianId, itemId: l.itemId, type: CustodyMovementType.CONSUME, qty: l.qty, createdById: user.id, invoiceId: id, note: `تعديل فاتورة #${cur.number}` });
        }
      }
      await tx.invoiceLine.deleteMany({ where: { invoiceId: id } });
      await tx.invoice.update({
        where: { id },
        data: {
          subtotal: totals.subtotal,
          discount: totals.discount,
          total: totals.total,
          notes: dto.notes ?? cur.notes,
          // اتعدّلت الأرقام: لو العميل كان موافق، لازم يراجع تاني
          customerApprovedAt: null,
          lines: { create: lines.map((l, i) => ({ itemId: l.itemId, description: l.description, qty: l.qty, unitPrice: l.unitPrice, unitCost: l.unitCost, covered: l.covered, total: totals.lineTotals[i] })) },
        },
      });
      if (cur.ticketId) {
        await tx.ticketEvent.create({ data: { ticketId: cur.ticketId, actorId: user.id, note: `تعديل فاتورة #${cur.number} - الإجمالي بقى ${money(totals.total)}` } });
      }
    });

    // إخطار العميل إن الفاتورة اتعدّلت
    if (inv.customerId) {
      await this.notifications.notifyUsers([inv.customerId], {
        title: `تعديل فاتورة #${inv.number}`,
        body: `الإجمالي بقى ${money(totals.total)}`,
        data: { type: 'invoice', id: String(id) },
      });
    }
    return this.get({ ...user, role: Role.ADMIN }, id);
  }

  async cancel(user: AuthUser, id: number, reason: string, opts: { silent?: boolean } = {}) {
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
      if (cur.workshopOrderId) {
        // أصناف الصيانة الداخلية بترجع للمخزن الرئيسي
        for (const l of inv.lines) {
          if (l.itemId) await changeMainStock(tx, { itemId: l.itemId, delta: l.qty, type: StockMoveType.INVOICE_CANCEL, invoiceId: id, createdById: user.id, note: `إلغاء فاتورة #${cur.number}` });
        }
      } else if (cur.technicianId) {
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
          (s, r) => s.add(new Prisma.Decimal(r._sum.amount ?? 0).mul(CASH_SIGN[r.type])),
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
      // الجزء اللي جه من العربون مبيترجعش: بيرجع رصيد في العربون لفاتورة تانية على نفس الطلب
      const depositPays = await tx.payment.findMany({ where: { invoiceId: id, depositId: { not: null } } });
      let fromDeposits = new Prisma.Decimal(0);
      for (const dp of depositPays) {
        await tx.deposit.update({ where: { id: dp.depositId! }, data: { appliedAmount: { decrement: dp.amount } } });
        fromDeposits = fromDeposits.add(dp.amount);
      }
      const paid = new Prisma.Decimal(cur.paidAmount).sub(fromDeposits);
      const fromAdmin = Prisma.Decimal.max(paid.sub(fromTechs), 0);
      const refundNote = [
        paid.gt(0) ? `المرتجع للعميل: ${money(fromTechs)} من الفني، و${money(fromAdmin)} من خزنة الإدارة` : null,
        fromDeposits.gt(0) ? `${money(fromDeposits)} من العربون رجعت رصيد على الطلب` : null,
      ].filter(Boolean).join('\n') || null;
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
    if (opts.silent) return null;
    await this.notifications.notifyUsers([inv.customerId, ...(inv.technicianId ? [inv.technicianId] : [])], {
      title: `تم إلغاء الفاتورة #${inv.number}`,
      body: refund.paid.gt(0) ? `${reason}. هيرجعلك ${money(refund.paid)}` : reason,
      data: { type: 'invoice', id: String(id) },
    });
    return this.get(user, id);
  }
}
