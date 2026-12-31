import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InvoiceStatus, InvoiceType, MachineStatus, Prisma, Role, Ticket, TicketStatus, TicketType } from '@prisma/client';
import { AuthUser } from '../common/auth.decorators';
import { pageArgs, paged } from '../common/pagination';
import { briefUserSelect } from '../common/user-select';
import { assertCounterNotBack, isUnderWarranty, machineName, normalizeSerial } from '../machines/machine.helpers';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { isSupervisor, teamMember } from '../common/team';
import { createQuick, prepareQuick } from '../common/quick-customer';
import { AssignDto, CreateTicketDto, QuickTicketDto, TicketQuery, UpdateTicketDto } from './tickets.dto';

export const OPEN_STATUSES: TicketStatus[] = [
  TicketStatus.NEW, TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS, TicketStatus.DONE,
];

const TYPE_AR: Record<TicketType, string> = { MAINTENANCE: 'صيانة' };

const ticketInclude = {
  machine: true,
  customer: { select: { ...briefUserSelect, address: true, companyName: true } },
  technician: { select: briefUserSelect },
  supervisor: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true, role: true } },
} satisfies Prisma.TicketInclude;

/**
 * البلاغات اللي مدير الفنيين يشوفها: المتحوّلة له (حتى لو مدير تاني فاتحها)،
 * أو اللي مش تبع حد ومش مفتوحة من مدير تاني.
 */
export function supervisorTicketScope(supervisorId: number): Prisma.TicketWhereInput {
  // جوه AND عشان الـ OR بتاع البحث ميغطيش عليه
  return {
    AND: [{
      OR: [
        { supervisorId },
        { supervisorId: null, NOT: { createdBy: { role: Role.SUPERVISOR, id: { not: supervisorId } } } },
      ],
    }],
  };
}

@Injectable()
export class TicketsService {
  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  private label(t: Pick<Ticket, 'id' | 'type'>) {
    return `بلاغ ${TYPE_AR[t.type]} #${t.id}`;
  }

  private scopeWhere(user: AuthUser): Prisma.TicketWhereInput {
    if (user.role === Role.CUSTOMER) return { customerId: user.id };
    if (user.role === Role.TECHNICIAN) return { technicianId: user.id };
    // مدير الفنيين بيشوف البلاغات اللي مش تبع مدير تاني (متحوّلة له أو مفتوحة منه أو موزّعة على فريقه)
    if (user.role === Role.SUPERVISOR) return supervisorTicketScope(user.id);
    return {};
  }

  /**
   * مدير الفنيين يقدر يتصرف في البلاغ (يعيّن/يقفل/يلغي) لو:
   * مش مفتوح من مدير تاني، والبلاغ من غير فني أو مع فني من فريقه.
   */
  private async assertSupervisorCan(user: AuthUser, t: Ticket) {
    if (!isSupervisor(user)) return;
    // البلاغ المتحوّل له بيتصرف فيه كامل، حتى لو مع فني برّه فريقه
    if (t.supervisorId === user.id) return;
    if (t.supervisorId) throw new ForbiddenException('البلاغ ده تبع مدير فنيين تاني');
    const creator = await this.prisma.user.findUnique({ where: { id: t.createdById }, select: { role: true } });
    if (creator?.role === Role.SUPERVISOR && t.createdById !== user.id) throw new ForbiddenException('البلاغ ده تبع مدير فنيين تاني');
    if (t.technicianId) {
      const tech = await this.prisma.user.findUnique({ where: { id: t.technicianId }, select: { supervisors: { select: { id: true } } } });
      if (!tech?.supervisors.some((s) => s.id === user.id)) throw new ForbiddenException('البلاغ مع فني في فريق تاني');
    }
  }

  async list(user: AuthUser, q: TicketQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.TicketWhereInput = { ...this.scopeWhere(user) };
    if (q.status) where.status = q.status;
    else if (q.scope === 'open') where.status = { in: OPEN_STATUSES };
    else if (q.scope === 'closed') where.status = { in: [TicketStatus.CLOSED, TicketStatus.CANCELLED] };
    if (q.type) where.type = q.type;
    if (user.role === Role.ADMIN || user.role === Role.SUPERVISOR) {
      if (q.technicianId) where.technicianId = q.technicianId;
      if (q.customerId) where.customerId = q.customerId;
      if (q.supervisor === 'any') where.supervisorId = { not: null };
      else if (q.supervisor === 'none') where.supervisorId = null;
      else if (q.supervisor && /^\d+$/.test(q.supervisor)) where.supervisorId = Number(q.supervisor);
    }
    if (q.machineId) where.machineId = q.machineId;
    if (q.search) {
      const s = q.search.trim();
      const or: Prisma.TicketWhereInput[] = [
        { machine: { serialNumber: { contains: s, mode: 'insensitive' } } },
        { customer: { name: { contains: s, mode: 'insensitive' } } },
        { customer: { phone: { contains: s } } },
        { description: { contains: s, mode: 'insensitive' } },
      ];
      if (/^\d+$/.test(s)) or.push({ id: Number(s) });
      where.OR = or;
    }
    const [items, total] = await Promise.all([
      this.prisma.ticket.findMany({ where, include: ticketInclude, orderBy: q.sort === 'created' ? { createdAt: 'desc' } : { updatedAt: 'desc' }, skip, take }),
      this.prisma.ticket.count({ where }),
    ]);
    return paged(items, total, page, pageSize);
  }

  async get(user: AuthUser, id: number) {
    const t = await this.prisma.ticket.findUnique({
      where: { id },
      include: {
        ...ticketInclude,
        events: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { id: true, name: true, role: true } } } },
        invoices: { include: { lines: true }, orderBy: { createdAt: 'desc' } },
        meterReadings: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!t) throw new NotFoundException('البلاغ غير موجود');
    if (user.role === Role.CUSTOMER && t.customerId !== user.id) throw new ForbiddenException();
    if (user.role === Role.TECHNICIAN && t.technicianId !== user.id) throw new ForbiddenException('البلاغ مش متعيّن لك');
    if (user.role === Role.SUPERVISOR && (t.supervisorId ? t.supervisorId !== user.id : t.createdBy.role === Role.SUPERVISOR && t.createdById !== user.id)) {
      throw new ForbiddenException('البلاغ ده تبع مدير فنيين تاني');
    }
    return { ...t, underWarranty: isUnderWarranty(t.machine) };
  }

  private async load(id: number) {
    const t = await this.prisma.ticket.findUnique({ where: { id }, include: { machine: true } });
    if (!t) throw new NotFoundException('البلاغ غير موجود');
    return t;
  }

  private async assertTechnician(id: number) {
    const tech = await this.prisma.user.findFirst({ where: { id, role: Role.TECHNICIAN, deletedAt: null } });
    if (!tech) throw new BadRequestException('الفني غير موجود');
    if (!tech.active) throw new BadRequestException('حساب الفني موقوف');
    return tech;
  }

  /** تغيير الحالة + تسجيل الحدث في سجل البلاغ */
  private async transition(
    ticket: Ticket,
    actor: AuthUser,
    to: TicketStatus | null,
    note: string | undefined,
    extra: Prisma.TicketUncheckedUpdateInput = {},
  ) {
    const [updated] = await this.prisma.$transaction([
      this.prisma.ticket.update({
        where: { id: ticket.id },
        data: { ...(to ? { status: to } : {}), ...extra },
        include: ticketInclude,
      }),
      this.prisma.ticketEvent.create({
        data: { ticketId: ticket.id, actorId: actor.id, fromStatus: ticket.status, toStatus: to ?? ticket.status, note },
      }),
    ]);
    return updated;
  }

  async create(user: AuthUser, dto: CreateTicketDto) {
    let machine;
    if (dto.machineId) machine = await this.prisma.machine.findUnique({ where: { id: dto.machineId } });
    else if (normalizeSerial(dto.serialNumber)) {
      machine = await this.prisma.machine.findUnique({ where: { serialNumber: normalizeSerial(dto.serialNumber)! } });
    } else throw new BadRequestException('حدد الماكينة أو رقم الشاسيه');
    if (!machine) throw new NotFoundException('الماكينة غير موجودة');

    if (user.role === Role.CUSTOMER) {
      if (machine.customerId !== user.id) throw new ForbiddenException('الماكينة دي مش مسجلة باسمك');
      if (machine.status !== MachineStatus.ACTIVE) {
        throw new BadRequestException('الماكينة لسه مش مفعّلة، استنى موافقة الإدارة');
      }
      const open = await this.prisma.ticket.findFirst({
        where: { machineId: machine.id, type: TicketType.MAINTENANCE, status: { in: OPEN_STATUSES } },
      });
      if (open) throw new BadRequestException(`في ${this.label(open)} مفتوح بالفعل على الماكينة دي`);
    } else if (machine.status === MachineStatus.REJECTED || machine.status === MachineStatus.INACTIVE) {
      throw new BadRequestException('الماكينة غير مفعّلة');
    }

    if (dto.counter !== undefined) await assertCounterNotBack(this.prisma, machine.id, dto.counter);

    // العنوان مطلوب لعمل البلاغ: لو العميل ملوش عنوان لازم يتبعت في الطلب
    const cust = await this.prisma.user.findUnique({ where: { id: machine.customerId }, select: { address: true } });
    const newAddress = dto.address?.trim();
    if (!cust?.address?.trim() && !newAddress) throw new BadRequestException('العنوان مطلوب لعمل البلاغ');

    let technicianId: number | null = null;
    if (user.role === Role.TECHNICIAN) technicianId = user.id;
    else if (user.role === Role.ADMIN && dto.technicianId) technicianId = (await this.assertTechnician(dto.technicianId)).id;
    else if (user.role === Role.SUPERVISOR && dto.technicianId) {
      await this.assertTechnician(dto.technicianId);
      technicianId = (await teamMember(this.prisma, user.id, dto.technicianId)).id;
    }
    const status = technicianId ? TicketStatus.ASSIGNED : TicketStatus.NEW;

    const ticket = await this.prisma.$transaction(async (tx) => {
      if (newAddress && newAddress !== cust?.address) {
        await tx.user.update({ where: { id: machine.customerId }, data: { address: newAddress } });
      }
      const t = await tx.ticket.create({
        data: {
          type: TicketType.MAINTENANCE,
          status,
          machineId: machine.id,
          customerId: machine.customerId,
          createdById: user.id,
          supervisorId: isSupervisor(user) ? user.id : null,
          technicianId,
          assignedAt: technicianId ? new Date() : null,
          description: dto.description.trim(),
          images: dto.images ?? [],
          testSheetUrl: dto.testSheetUrl,
        },
      });
      await tx.ticketEvent.create({
        data: { ticketId: t.id, actorId: user.id, toStatus: status, note: 'تم إنشاء البلاغ' },
      });
      if (dto.counter !== undefined) {
        await tx.meterReading.create({
          data: { machineId: machine.id, counter: dto.counter, imageUrl: dto.testSheetUrl, uploadedById: user.id, ticketId: t.id },
        });
      }
      return t;
    });

    const data = { type: 'ticket', id: String(ticket.id) };
    if (user.role !== Role.ADMIN) {
      await this.notifications.notifyAdmins({
        title: `${this.label(ticket)} جديد`,
        body: `${machineName(machine)}: ${ticket.description}`.slice(0, 200),
        data,
      });
    }
    if (user.role !== Role.CUSTOMER) {
      await this.notifications.notifyUsers([machine.customerId], {
        title: `تم فتح ${this.label(ticket)}`,
        body: `على ماكينة ${machineName(machine)}`,
        data,
      });
    }
    if (user.role === Role.CUSTOMER) {
      await this.notifications.notifySupervisors({
        title: `${this.label(ticket)} جديد محتاج فني`,
        body: `${machineName(machine)}: ${ticket.description}`.slice(0, 200),
        data,
      });
    }
    if (technicianId && (user.role === Role.ADMIN || user.role === Role.SUPERVISOR)) {
      await this.notifications.notifyUsers([technicianId], {
        title: `تم تعيين ${this.label(ticket)} لك`,
        body: `${machineName(machine)}: ${ticket.description}`.slice(0, 200),
        data,
      });
    }
    return this.get(user, ticket.id);
  }

  /**
   * المدير يفتح بلاغ لعميل جديد أو ماكينة جديدة. العميل والماكينة والبلاغ بيتحفظوا
   * في transaction واحدة: لو أي جزء فشل (رقم شاسيه مكرر مثلاً) مفيش حاجة بتتسجل.
   */
  async quickCreate(user: AuthUser, dto: QuickTicketDto) {
    // العنوان مطلوب لعمل البلاغ
    const quickAddr = dto.address?.trim() || dto.newCustomer?.address?.trim();
    if (dto.newCustomer) {
      if (!quickAddr) throw new BadRequestException('العنوان مطلوب لعمل البلاغ');
      dto.newCustomer.address = quickAddr; // يتسجّل مع العميل الجديد
    } else {
      const c = await this.prisma.user.findUnique({ where: { id: dto.customerId }, select: { address: true } });
      if (!c?.address?.trim() && !quickAddr) throw new BadRequestException('العنوان مطلوب لعمل البلاغ');
    }
    const prep = await prepareQuick(this.prisma, dto);
    // الفني بيفتح البلاغ على نفسه، زي البلاغ العادي
    let technicianId: number | null = null;
    if (user.role === Role.TECHNICIAN) technicianId = user.id;
    else if (dto.technicianId) {
      technicianId = (await this.assertTechnician(dto.technicianId)).id;
      if (isSupervisor(user)) await teamMember(this.prisma, user.id, technicianId);
    }
    const status = technicianId ? TicketStatus.ASSIGNED : TicketStatus.NEW;
    const { phone, password } = prep;

    const { ticket, machine } = await this.prisma.$transaction(async (tx) => {
      const { customerId, machine: m } = await createQuick(tx, dto, prep);
      const t = await tx.ticket.create({
        data: {
          type: TicketType.MAINTENANCE, status, machineId: m.id, customerId, createdById: user.id, technicianId,
          supervisorId: isSupervisor(user) ? user.id : null,
          assignedAt: technicianId ? new Date() : null, description: dto.description.trim(),
        },
      });
      await tx.ticketEvent.create({ data: { ticketId: t.id, actorId: user.id, toStatus: status, note: 'تم إنشاء البلاغ' } });
      return { ticket: t, machine: m };
    });

    const data = { type: 'ticket', id: String(ticket.id) };
    if (!dto.newCustomer) {
      await this.notifications.notifyUsers([machine.customerId], { title: `تم فتح ${this.label(ticket)}`, body: `على ماكينة ${machineName(machine)}`, data });
    }
    if (technicianId) {
      await this.notifications.notifyUsers([technicianId], {
        title: `تم تعيين ${this.label(ticket)} لك`, body: `${machineName(machine)}: ${ticket.description}`.slice(0, 200), data,
      });
    }
    return { ticketId: ticket.id, phone: dto.newCustomer ? phone : null, password };
  }

  /** الإدارة تحوّل البلاغ لمدير فنيين معيّن (يظهر عنده هو بس ويوزّعه على فريقه)، أو تشيل التحويل */
  async route(user: AuthUser, id: number, supervisorId: number | null) {
    const t = await this.load(id);
    if (!OPEN_STATUSES.includes(t.status)) throw new BadRequestException('البلاغ مغلق');
    if (supervisorId === t.supervisorId) return this.get(user, id);
    let sup: { id: number; name: string } | null = null;
    if (supervisorId) {
      sup = await this.prisma.user.findFirst({ where: { id: supervisorId, role: Role.SUPERVISOR, active: true, deletedAt: null }, select: { id: true, name: true } });
      if (!sup) throw new BadRequestException('مدير الفنيين غير موجود أو موقوف');
    }
    const previous = t.supervisorId;
    await this.transition(t, user, null, sup ? `تم تحويل البلاغ لمدير الفنيين ${sup.name}` : 'تم إلغاء تحويل البلاغ لمدير الفنيين', { supervisorId: sup?.id ?? null });
    const data = { type: 'ticket', id: String(id) };
    if (sup) {
      await this.notifications.notifyUsers([sup.id], {
        title: `تم تحويل ${this.label(t)} لك`,
        body: `${machineName(t.machine)}: ${t.description}`.slice(0, 200),
        data,
      });
    }
    if (previous && previous !== sup?.id) {
      await this.notifications.notifyUsers([previous], { title: `تم سحب ${this.label(t)} منك`, body: 'الإدارة حوّلت البلاغ', data });
    }
    return this.get(user, id);
  }

  async update(user: AuthUser, id: number, dto: UpdateTicketDto) {
    const t = await this.load(id);
    return this.transition(t, user, null, 'تعديل بيانات البلاغ', dto);
  }

  /** المدير يعيّن أو يغيّر الفني */
  async assign(user: AuthUser, id: number, dto: AssignDto) {
    const t = await this.load(id);
    if (!OPEN_STATUSES.includes(t.status)) throw new BadRequestException('البلاغ مغلق');
    await this.assertSupervisorCan(user, t);
    const tech = await this.assertTechnician(dto.technicianId);
    if (isSupervisor(user)) await teamMember(this.prisma, user.id, tech.id);
    const previous = t.technicianId;
    const to = t.status === TicketStatus.NEW ? TicketStatus.ASSIGNED : t.status;
    const updated = await this.transition(t, user, to, dto.note ?? `تم التعيين للفني ${tech.name}`, {
      technicianId: tech.id,
      assignedAt: new Date(),
      // مدير الفنيين لما يوزّع بلاغ بيبقى مسئول عنه
      ...(isSupervisor(user) ? { supervisorId: user.id } : {}),
    });
    const data = { type: 'ticket', id: String(id) };
    await this.notifications.notifyUsers([tech.id], {
      title: `تم تعيين ${this.label(t)} لك`,
      body: `${machineName(t.machine)}: ${t.description}`.slice(0, 200),
      data,
    });
    if (previous && previous !== tech.id) {
      await this.notifications.notifyUsers([previous], {
        title: `تم سحب ${this.label(t)}`,
        body: 'البلاغ اتحوّل لفني تاني',
        data,
      });
    }
    await this.notifications.notifyUsers([t.customerId], {
      title: `تم تحديد فني لـ ${this.label(t)}`,
      body: `الفني ${tech.name} هيتواصل معاك`,
      data,
    });
    return updated;
  }

  private assertOwnTechnician(user: AuthUser, t: Ticket) {
    if (t.technicianId !== user.id) throw new ForbiddenException('البلاغ مش متعيّن لك');
  }

  async start(user: AuthUser, id: number, note?: string) {
    const t = await this.load(id);
    this.assertOwnTechnician(user, t);
    if (t.status !== TicketStatus.ASSIGNED) throw new BadRequestException('لا يمكن بدء العمل في هذه الحالة');
    const updated = await this.transition(t, user, TicketStatus.IN_PROGRESS, note ?? 'بدء العمل');
    await this.notifications.notifyUsers([t.customerId], {
      title: `جاري العمل على ${this.label(t)}`,
      body: `الفني ${user.name} بدأ الشغل`,
      data: { type: 'ticket', id: String(id) },
    });
    return updated;
  }

  /** الفني ينهي العمل - البلاغ مش هيتقفل غير بتأكيد العميل أو المدير */
  async complete(user: AuthUser, id: number, note?: string) {
    const t = await this.load(id);
    this.assertOwnTechnician(user, t);
    // الموبايل بيعيد الطلب وقت المزامنة بعد انقطاع النت: لو خلص قبل كده منكررش الإشعارات
    if (t.status === TicketStatus.DONE) return t;
    if (t.status !== TicketStatus.IN_PROGRESS && t.status !== TicketStatus.ASSIGNED) {
      throw new BadRequestException('لا يمكن إنهاء العمل في هذه الحالة');
    }
    // الفني لازم يبعت فاتورة للعميل قبل إنهاء العمل (حتى لو بصفر للضمان)
    const invoices = await this.prisma.invoice.findMany({
      where: { ticketId: id, type: InvoiceType.SERVICE, status: { not: InvoiceStatus.CANCELLED } },
      select: { id: true, total: true },
    });
    if (invoices.length === 0) {
      throw new BadRequestException('اعمل الفاتورة الأول عشان تتبعت للعميل مع إنهاء العمل');
    }
    const total = invoices.reduce((s, i) => s + Number(i.total), 0);
    const updated = await this.transition(t, user, TicketStatus.DONE, note ?? 'تم التنفيذ وإرسال الفاتورة للعميل', { completedAt: new Date() });
    const data = { type: 'ticket', id: String(id) };
    await this.notifications.notifyUsers([t.customerId], {
      title: `تم تنفيذ ${this.label(t)}`,
      body: `الفاتورة: ${total.toLocaleString('en-US')} ج.م. راجعها واضغط "إتمام وموافقة"، أو بلّغنا لو عندك اعتراض`,
      data,
    });
    const done = { title: `الفني أنهى ${this.label(t)}`, body: `${user.name} - في انتظار تأكيد العميل`, data };
    await this.notifications.notifyAdmins(done);
    // البلاغ المتحوّل لمدير معيّن بيبلّغه هو بس، غير كده كل مديرين الفني
    if (t.supervisorId) await this.notifications.notifyUsers([t.supervisorId], done);
    else await this.notifications.notifySupervisorOf(user.id, done);
    return updated;
  }

  /** العميل يؤكد الإتمام فيتقفل البلاغ */
  async confirm(user: AuthUser, id: number, note?: string) {
    const t = await this.load(id);
    if (t.customerId !== user.id) throw new ForbiddenException();
    if (t.status !== TicketStatus.DONE) throw new BadRequestException('الفني لسه منهاش الطلب');
    // الموافقة على الإتمام = موافقة على فواتير البلاغ
    const now = new Date();
    await this.prisma.invoice.updateMany({
      where: { ticketId: id, status: { not: InvoiceStatus.CANCELLED }, customerApprovedAt: null },
      data: { customerApprovedAt: now },
    });
    const unpaid = await this.prisma.invoice.aggregate({
      where: { ticketId: id, status: InvoiceStatus.UNPAID },
      _sum: { total: true },
    });
    const due = Number(unpaid._sum.total ?? 0);
    const updated = await this.transition(t, user, TicketStatus.CLOSED, note ?? 'العميل أكّد الإتمام ووافق على الفاتورة', { closedAt: now });
    const data = { type: 'ticket', id: String(id) };
    if (t.technicianId) {
      await this.notifications.notifyUsers([t.technicianId], {
        title: `العميل وافق على ${this.label(t)}`,
        body: due > 0 ? `حصّل ${due.toLocaleString('en-US')} ج.م وسجّل التحصيل من التطبيق` : 'تم إغلاق البلاغ',
        data,
      });
    }
    await this.notifications.notifyAdmins({ title: `تم إغلاق ${this.label(t)}`, body: 'العميل أكّد الإتمام ووافق على الفاتورة', data });
    return updated;
  }

  /** العميل يرفض: المشكلة لسه موجودة، البلاغ يرجع للفني */
  async reopen(user: AuthUser, id: number, reason: string) {
    const t = await this.load(id);
    if (t.customerId !== user.id) throw new ForbiddenException();
    if (t.status !== TicketStatus.DONE) throw new BadRequestException('لا يمكن إعادة فتح البلاغ في هذه الحالة');
    const updated = await this.transition(t, user, TicketStatus.IN_PROGRESS, `اعتراض العميل: ${reason}`, { completedAt: null });
    const data = { type: 'ticket', id: String(id) };
    if (t.technicianId) {
      await this.notifications.notifyUsers([t.technicianId], { title: `العميل أعاد فتح ${this.label(t)}`, body: reason, data });
    }
    await this.notifications.notifyAdmins({ title: `العميل أعاد فتح ${this.label(t)}`, body: reason, data });
    const reopened = { title: `العميل أعاد فتح ${this.label(t)}`, body: reason, data };
    if (t.supervisorId) await this.notifications.notifyUsers([t.supervisorId], reopened);
    else await this.notifications.notifySupervisorOf(t.technicianId, reopened);
    return updated;
  }

  /** المدير يقفل البلاغ يدوياً */
  async close(user: AuthUser, id: number, reason: string) {
    const t = await this.load(id);
    if (!OPEN_STATUSES.includes(t.status)) throw new BadRequestException('البلاغ مغلق بالفعل');
    await this.assertSupervisorCan(user, t);
    const updated = await this.transition(t, user, TicketStatus.CLOSED, `إغلاق يدوي من ${isSupervisor(user) ? `مدير الفنيين ${user.name}` : 'الإدارة'}: ${reason}`, {
      closedAt: new Date(),
      closeReason: reason,
    });
    const data = { type: 'ticket', id: String(id) };
    await this.notifications.notifyUsers([t.customerId, ...(t.technicianId ? [t.technicianId] : [])], {
      title: `تم إغلاق ${this.label(t)}`,
      body: reason,
      data,
    });
    return updated;
  }

  /** إلغاء: المدير في أي وقت، والعميل لو البلاغ لسه جديد */
  async cancel(user: AuthUser, id: number, reason: string) {
    const t = await this.load(id);
    if (user.role === Role.CUSTOMER) {
      if (t.customerId !== user.id) throw new ForbiddenException();
      if (t.status !== TicketStatus.NEW) throw new BadRequestException('لا يمكن الإلغاء بعد تعيين فني، تواصل مع الإدارة');
    } else if (!OPEN_STATUSES.includes(t.status)) {
      throw new BadRequestException('البلاغ مغلق بالفعل');
    }
    await this.assertSupervisorCan(user, t);
    const updated = await this.transition(t, user, TicketStatus.CANCELLED, `إلغاء: ${reason}`, {
      closedAt: new Date(),
      closeReason: reason,
    });
    const data = { type: 'ticket', id: String(id) };
    if (user.role === Role.CUSTOMER) {
      await this.notifications.notifyAdmins({ title: `العميل ألغى ${this.label(t)}`, body: reason, data });
    } else {
      await this.notifications.notifyUsers([t.customerId, ...(t.technicianId ? [t.technicianId] : [])], {
        title: `تم إلغاء ${this.label(t)}`,
        body: reason,
        data,
      });
    }
    return updated;
  }

  /** ملاحظة على البلاغ بدون تغيير الحالة */
  async addNote(user: AuthUser, id: number, note: string) {
    await this.get(user, id); // التحقق من الصلاحية
    const t = await this.load(id);
    return this.transition(t, user, null, note);
  }

  /**
   * حذف بلاغ نهائياً (المدير بس). لو عليه فواتير (حتى الملغية) مينفعش يتمسح عشان الحسابات:
   * يتلغي أو يتقفل بدل كده.
   */
  async remove(id: number) {
    const t = await this.prisma.ticket.findUnique({ where: { id }, include: { invoices: { select: { number: true } } } });
    if (!t) throw new NotFoundException('البلاغ غير موجود');
    if (t.invoices.length > 0) {
      const nums = t.invoices.map((i) => `#${i.number}`).join('، ');
      throw new ConflictException(`البلاغ عليه فواتير (${nums})، فمينفعش يتمسح عشان الحسابات تفضل مظبوطة. قفّله أو الغيه بدل الحذف.`);
    }
    await this.prisma.$transaction(async (tx) => {
      // قراءات العداد بتفضل على الماكينة، بس من غير ربط بالبلاغ
      await tx.meterReading.updateMany({ where: { ticketId: id }, data: { ticketId: null } });
      await tx.ticket.delete({ where: { id } });
    });
    return { deleted: true };
  }

}
