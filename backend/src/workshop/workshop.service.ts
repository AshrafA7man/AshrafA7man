import { isSupervisor, supervisorLocation, teamMember } from '../common/team';
import { createQuick, prepareQuick } from '../common/quick-customer';
import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { DepositStatus, InvoiceStatus, MachineStatus, PaymentMethod, Prisma, Role, WorkshopStatus } from '@prisma/client';
import { AuthUser } from '../common/auth.decorators';
import { pageArgs, paged } from '../common/pagination';
import { briefUserSelect } from '../common/user-select';
import { InvoicesService } from '../invoices/invoices.service';
import { machineName } from '../machines/machine.helpers';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AcceptWorkshopDto, AdminWorkshopDto, DepositDto, DepositQuery, LocationDto, RequestWorkshopDto,
  UpdateLocationDto, UpdateWorkshopDto, WorkshopQuery, WorkshopStatusDto,
} from './workshop.dto';

export const STATUS_AR: Record<WorkshopStatus, string> = {
  REQUESTED: 'في انتظار الموافقة',
  ACCEPTED: 'في انتظار تسليم الماكينة',
  RECEIVED: 'الماكينة اتسلمت',
  IN_REPAIR: 'جاري الإصلاح',
  READY: 'جاهزة للاستلام',
  DELIVERED: 'اتسلمت للعميل',
  REJECTED: 'مرفوض',
  CANCELLED: 'ملغي',
};

/** ترتيب المراحل بعد الموافقة (المدير يقدر يقفز لقدام، بس مبيرجعش لورا) */
const FLOW: WorkshopStatus[] = ['ACCEPTED', 'RECEIVED', 'IN_REPAIR', 'READY', 'DELIVERED'];
const CLOSED: WorkshopStatus[] = ['DELIVERED', 'REJECTED', 'CANCELLED'];
const OPEN: WorkshopStatus[] = ['REQUESTED', 'ACCEPTED', 'RECEIVED', 'IN_REPAIR', 'READY'];

const METHOD_AR: Record<PaymentMethod, string> = {
  CASH: 'كاش', VODAFONE_CASH: 'فودافون كاش', INSTAPAY: 'إنستاباي', BANK_TRANSFER: 'تحويل بنكي', OTHER: 'أخرى',
};
const money = (d: Prisma.Decimal | number) => `${Number(d).toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م`;

const listInclude = {
  customer: { select: { ...briefUserSelect, address: true, companyName: true } },
  machine: { select: { id: true, brand: true, model: true, kind: true, serialNumber: true, ownership: true, warrantyStart: true, warrantyEnd: true } },
  location: true,
  technician: { select: briefUserSelect },
  deposits: { select: { id: true, amount: true, status: true, appliedAmount: true } },
} satisfies Prisma.WorkshopOrderInclude;

const detailInclude = {
  ...listInclude,
  createdBy: { select: { id: true, name: true, role: true } },
  events: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { id: true, name: true, role: true } } } },
  deposits: {
    orderBy: { createdAt: 'asc' },
    include: { createdBy: { select: { id: true, name: true, role: true } }, reviewedBy: { select: { id: true, name: true } } },
  },
  invoices: { orderBy: { createdAt: 'desc' }, include: { lines: true } },
} satisfies Prisma.WorkshopOrderInclude;

@Injectable()
export class WorkshopService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private invoices: InvoicesService,
  ) {}

  // ---------- أماكن الصيانة ----------
  locations(user: AuthUser, all: boolean) {
    return this.prisma.serviceLocation.findMany({
      where: user.role === Role.ADMIN && all ? {} : { active: true },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      include: user.role === Role.ADMIN ? { _count: { select: { orders: { where: { status: { in: OPEN } } } } } } : undefined,
    });
  }

  async createLocation(dto: LocationDto) {
    await this.assertLocationName(dto.name);
    const last = await this.prisma.serviceLocation.aggregate({ _max: { sortOrder: true } });
    return this.prisma.serviceLocation.create({ data: { ...dto, sortOrder: dto.sortOrder ?? (last._max.sortOrder ?? 0) + 1 } });
  }

  async updateLocation(id: number, dto: UpdateLocationDto) {
    const loc = await this.prisma.serviceLocation.findUnique({ where: { id } });
    if (!loc) throw new NotFoundException('المكان غير موجود');
    if (dto.name && dto.name !== loc.name) await this.assertLocationName(dto.name, id);
    return this.prisma.serviceLocation.update({ where: { id }, data: dto });
  }

  /** المكان اللي عليه طلبات مبيتمسحش (عشان السجل): بيتوقف بدل كده */
  async removeLocation(id: number) {
    const loc = await this.prisma.serviceLocation.findUnique({ where: { id }, include: { _count: { select: { orders: true } } } });
    if (!loc) throw new NotFoundException('المكان غير موجود');
    if (loc._count.orders > 0) {
      throw new ConflictException(`المكان عليه ${loc._count.orders} طلب صيانة، فمينفعش يتمسح. اقفله (إيقاف) بدل الحذف وهيختفي من اختيارات العملاء.`);
    }
    await this.prisma.serviceLocation.delete({ where: { id } });
    return { deleted: true };
  }

  private async assertLocationName(name: string, exceptId?: number) {
    const dup = await this.prisma.serviceLocation.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
    if (dup && dup.id !== exceptId) throw new ConflictException('فيه مكان بنفس الاسم');
  }

  private async activeLocation(id: number) {
    const loc = await this.prisma.serviceLocation.findUnique({ where: { id } });
    if (!loc || !loc.active) throw new BadRequestException('مكان الصيانة غير متاح، اختار مكان تاني');
    return loc;
  }

  // ---------- الطلبات ----------
  async list(user: AuthUser, q: WorkshopQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.WorkshopOrderWhereInput = {};
    if (user.role === Role.CUSTOMER) where.customerId = user.id;
    else if (user.role === Role.TECHNICIAN) where.technicianId = user.id;
    else if (q.customerId) where.customerId = q.customerId;
    // مدير الفنيين بيشوف طلبات نقطة الاستلام بتاعته بس
    const myLoc = isSupervisor(user) ? ((await supervisorLocation(this.prisma, user.id)) ?? -1) : null;
    if (myLoc !== null) where.locationId = myLoc;
    if (q.status) where.status = q.status;
    else if (q.scope === 'open') where.status = { in: OPEN };
    if (q.locationId && myLoc === null) where.locationId = q.locationId;
    if (q.machineId) where.machineId = q.machineId;
    const s = q.search?.trim();
    if (s) {
      const id = Number(s.replace(/^#/, ''));
      where.OR = [
        ...(Number.isInteger(id) && id > 0 ? [{ id }] : []),
        { customer: { name: { contains: s, mode: 'insensitive' } } },
        { customer: { phone: { contains: s } } },
        { machine: { serialNumber: { contains: s, mode: 'insensitive' } } },
        { machine: { model: { contains: s, mode: 'insensitive' } } },
      ];
    }
    const [items, total, counts] = await Promise.all([
      this.prisma.workshopOrder.findMany({ where, include: listInclude, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.workshopOrder.count({ where }),
      this.prisma.workshopOrder.groupBy({
        by: ['status'],
        where: user.role === Role.CUSTOMER ? { customerId: user.id } : user.role === Role.TECHNICIAN ? { technicianId: user.id } : myLoc !== null ? { locationId: myLoc } : {},
        _count: true,
      }),
    ]);
    return { ...paged(items, total, page, pageSize), counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) };
  }

  async get(user: AuthUser, id: number) {
    const o = await this.prisma.workshopOrder.findUnique({ where: { id }, include: detailInclude });
    if (!o) throw new NotFoundException('الطلب غير موجود');
    if (user.role === Role.CUSTOMER && o.customerId !== user.id) throw new ForbiddenException();
    if (user.role === Role.TECHNICIAN && o.technicianId !== user.id) throw new ForbiddenException();
    await this.assertMyLocation(user, o.locationId);
    return o;
  }

  /** مدير الفنيين بيتصرف في طلبات نقطة الاستلام بتاعته بس */
  private async assertMyLocation(user: AuthUser, locationId: number) {
    if (!isSupervisor(user)) return;
    const myLoc = await supervisorLocation(this.prisma, user.id);
    if (!myLoc) throw new ForbiddenException('مفيش نقطة استلام متحددة لك، كلّم الإدارة');
    if (myLoc !== locationId) throw new ForbiddenException('الطلب ده في نقطة استلام تانية');
  }

  /** الفني اللي هيتعيّن: مدير الفنيين يختار من فريقه بس */
  private async checkAssignee(user: AuthUser, technicianId: number) {
    const t = await this.assertTechnician(technicianId);
    if (isSupervisor(user)) await teamMember(this.prisma, user.id, technicianId);
    return t;
  }

  /** العميل بيبعت طلب يسلّم ماكينته في مكان صيانة: الإدارة توافق أو ترفض */
  async request(user: AuthUser, dto: RequestWorkshopDto) {
    const machine = await this.prisma.machine.findUnique({ where: { id: dto.machineId } });
    if (!machine || machine.customerId !== user.id) throw new NotFoundException('الماكينة غير موجودة');
    if (machine.status !== MachineStatus.ACTIVE) throw new BadRequestException('الماكينة لسه مش مفعّلة');
    const loc = await this.activeLocation(dto.locationId);
    const open = await this.prisma.workshopOrder.findFirst({ where: { machineId: machine.id, status: { in: OPEN } } });
    if (open) throw new ConflictException(`فيه طلب صيانة داخلية مفتوح على الماكينة دي (#${open.id})`);
    const order = await this.prisma.workshopOrder.create({
      data: {
        customerId: user.id, machineId: machine.id, locationId: loc.id, createdById: user.id,
        description: dto.description, images: dto.images ?? [], dropOffAt: dto.dropOffAt ? new Date(dto.dropOffAt) : null,
        events: { create: { actorId: user.id, toStatus: WorkshopStatus.REQUESTED, note: 'تم إرسال الطلب' } },
      },
    });
    const reqMsg = {
      title: `طلب صيانة داخلية #${order.id}`,
      body: `${user.name} عايز يسلّم ${machineName(machine)} في ${loc.name}`,
      data: { type: 'workshop', id: String(order.id) },
    };
    await this.notifications.notifyAdmins(reqMsg);
    await this.notifications.notifyLocationSupervisors(loc.id, reqMsg);
    return this.get(user, order.id);
  }

  /** المدير بيسجّل ماكينة استلمها (أو هيستلمها) على طول من غير طلب من العميل */
  async adminCreate(user: AuthUser, dto: AdminWorkshopDto) {
    // ماكينة جديدة (ومعاها ممكن عميل جديد) بتتسجل مع الطلب في نفس العملية
    const quick = dto.newMachine ? { customerId: dto.customerId, newCustomer: dto.newCustomer, newMachine: dto.newMachine } : null;
    const prep = quick ? await prepareQuick(this.prisma, quick) : null;
    let existing: { id: number; customerId: number } | null = null;
    if (!quick) {
      if (!dto.machineId) throw new BadRequestException('اختار الماكينة أو سجّل ماكينة جديدة');
      existing = await this.prisma.machine.findUnique({ where: { id: dto.machineId } });
      if (!existing || existing.customerId !== dto.customerId) throw new BadRequestException('الماكينة مش بتاعة العميل ده');
    }
    if (isSupervisor(user)) await this.assertMyLocation(user, dto.locationId);
    const loc = await this.activeLocation(dto.locationId);
    if (dto.technicianId) await this.checkAssignee(user, dto.technicianId);
    if (existing) {
      const open = await this.prisma.workshopOrder.findFirst({ where: { machineId: existing.id, status: { in: OPEN } } });
      if (open) throw new ConflictException(`فيه طلب صيانة داخلية مفتوح على الماكينة دي (#${open.id})`);
    }
    const status = dto.status ?? WorkshopStatus.RECEIVED;
    const now = new Date();
    const { order, machine, customerId } = await this.prisma.$transaction(async (tx) => {
      const created = quick ? await createQuick(tx, quick, prep!) : null;
      const machine = created ? created.machine : await tx.machine.findUniqueOrThrow({ where: { id: existing!.id } });
      const customerId = created ? created.customerId : existing!.customerId;
      const order = await tx.workshopOrder.create({
      data: {
        status, customerId, machineId: machine.id, locationId: loc.id, createdById: user.id,
        description: dto.description, images: dto.images ?? [], accessories: dto.accessories || null,
        technicianId: dto.technicianId ?? null, estimatedCost: dto.estimatedCost ?? null,
        dropOffAt: dto.dropOffAt ? new Date(dto.dropOffAt) : null,
        acceptedAt: now, receivedAt: status === WorkshopStatus.RECEIVED ? now : null,
        events: {
          create: {
            actorId: user.id, toStatus: status,
            note: status === WorkshopStatus.RECEIVED ? `تم استلام الماكينة في ${loc.name}${dto.accessories ? ` ومعاها: ${dto.accessories}` : ''}` : `تم تسجيل الطلب في ${loc.name}`,
          },
        },
      },
      });
      return { order, machine, customerId };
    });
    // العميل الجديد لسه ملوش تطبيق، فمفيش داعي لإشعار
    if (!dto.newCustomer) await this.notifications.notifyUsers([customerId], {
      title: status === WorkshopStatus.RECEIVED ? `استلمنا ماكينتك - طلب #${order.id}` : `طلب صيانة داخلية #${order.id}`,
      body: status === WorkshopStatus.RECEIVED
        ? `${machineName(machine)} اتسلمت في ${loc.name}. هنبلغك أول ما تجهز`
        : `سلّم ${machineName(machine)} في ${loc.name}`,
      data: { type: 'workshop', id: String(order.id) },
    });
    if (dto.technicianId) await this.notifyTechnician(dto.technicianId, order.id, machineName(machine), loc.name);
    const full = await this.get(user, order.id);
    return prep?.password ? { ...full, newCustomer: { phone: prep.phone, password: prep.password } } : full;
  }

  async update(user: AuthUser, id: number, dto: UpdateWorkshopDto) {
    const o = await this.mustGet(id);
    await this.assertMyLocation(user, o.locationId);
    if (CLOSED.includes(o.status)) throw new BadRequestException('الطلب مقفول');
    if (isSupervisor(user) && dto.locationId !== undefined && dto.locationId !== o.locationId) throw new ForbiddenException('نقل الطلب لمكان تاني من الإدارة بس');
    const notes: string[] = [];
    const data: Prisma.WorkshopOrderUncheckedUpdateInput = {};
    if (dto.locationId !== undefined && dto.locationId !== o.locationId) {
      const loc = await this.activeLocation(dto.locationId);
      data.locationId = loc.id;
      notes.push(`المكان اتغير لـ ${loc.name}`);
    }
    if (dto.technicianId !== undefined && dto.technicianId !== o.technicianId) {
      if (dto.technicianId) {
        const t = await this.checkAssignee(user, dto.technicianId);
        notes.push(`الفني: ${t.name}`);
      } else notes.push('تم إلغاء تعيين الفني');
      data.technicianId = dto.technicianId;
    }
    if (dto.estimatedCost !== undefined) {
      data.estimatedCost = dto.estimatedCost;
      notes.push(dto.estimatedCost == null ? 'تم مسح التكلفة التقريبية' : `التكلفة التقريبية: ${money(dto.estimatedCost)}`);
    }
    if (dto.accessories !== undefined) data.accessories = dto.accessories || null;
    if (dto.description !== undefined) data.description = dto.description;
    await this.prisma.workshopOrder.update({
      where: { id },
      data: { ...data, ...(notes.length ? { events: { create: { actorId: user.id, note: notes.join(' · ') } } } : {}) },
    });
    if (dto.technicianId) {
      const full = await this.prisma.workshopOrder.findUniqueOrThrow({ where: { id }, include: { machine: true, location: true } });
      await this.notifyTechnician(dto.technicianId, id, machineName(full.machine), full.location.name);
    }
    if (dto.estimatedCost != null) {
      await this.notifications.notifyUsers([o.customerId], {
        title: `طلب صيانة #${id}`,
        body: `التكلفة التقريبية للإصلاح ${money(dto.estimatedCost)}`,
        data: { type: 'workshop', id: String(id) },
      });
    }
    return this.get(user, id);
  }

  async accept(user: AuthUser, id: number, dto: AcceptWorkshopDto) {
    const o = await this.mustGet(id);
    await this.assertMyLocation(user, o.locationId);
    if (o.status !== WorkshopStatus.REQUESTED) throw new BadRequestException('الطلب مش في انتظار الموافقة');
    if (isSupervisor(user) && dto.locationId && dto.locationId !== o.locationId) throw new ForbiddenException('نقل الطلب لمكان تاني من الإدارة بس');
    const loc = dto.locationId ? await this.activeLocation(dto.locationId) : o.location;
    await this.prisma.workshopOrder.update({
      where: { id },
      data: {
        status: WorkshopStatus.ACCEPTED, acceptedAt: new Date(), locationId: loc.id,
        ...(dto.estimatedCost !== undefined ? { estimatedCost: dto.estimatedCost } : {}),
        events: { create: { actorId: user.id, fromStatus: o.status, toStatus: WorkshopStatus.ACCEPTED, note: dto.note || null } },
      },
    });
    await this.notifications.notifyUsers([o.customerId], {
      title: `تمت الموافقة على طلب الصيانة #${id}`,
      body: [`سلّم ${machineName(o.machine)} في ${loc.name}${loc.address ? ` (${loc.address})` : ''}`, dto.estimatedCost != null ? `التكلفة التقريبية ${money(dto.estimatedCost)}` : '', dto.note ?? '']
        .filter(Boolean).join('. '),
      data: { type: 'workshop', id: String(id) },
    });
    return this.get(user, id);
  }

  async reject(user: AuthUser, id: number, reason: string) {
    const o = await this.mustGet(id);
    await this.assertMyLocation(user, o.locationId);
    if (!['REQUESTED', 'ACCEPTED'].includes(o.status)) throw new BadRequestException('مينفعش ترفض طلب الماكينة فيه اتسلمت بالفعل، الغيه بدل كده');
    await this.prisma.workshopOrder.update({
      where: { id },
      data: { status: WorkshopStatus.REJECTED, rejectReason: reason, events: { create: { actorId: user.id, fromStatus: o.status, toStatus: WorkshopStatus.REJECTED, note: reason } } },
    });
    await this.notifications.notifyUsers([o.customerId], {
      title: `تم رفض طلب الصيانة #${id}`,
      body: reason,
      data: { type: 'workshop', id: String(id) },
    });
    return this.get(user, id);
  }

  /** نقل الطلب للمرحلة اللي بعدها: استلام ← جاري الإصلاح ← جاهزة ← اتسلمت للعميل */
  async setStatus(user: AuthUser, id: number, dto: WorkshopStatusDto) {
    const o = await this.mustGet(id);
    await this.assertMyLocation(user, o.locationId);
    if (user.role === Role.TECHNICIAN) {
      // الفني يحرّك طلباته هو بس: جاري الإصلاح ← جاهزة. الاستلام والتسليم عند الإدارة
      if (o.technicianId !== user.id) throw new ForbiddenException();
      if (dto.status !== WorkshopStatus.IN_REPAIR && dto.status !== WorkshopStatus.READY) throw new ForbiddenException('الفني يقدر يحوّل الطلب لـ "جاري الإصلاح" أو "جاهزة" بس');
      if (o.status === WorkshopStatus.ACCEPTED) throw new BadRequestException('الماكينة لسه ما اتسلمتش في المكان');
      dto.force = false; dto.accessories = undefined;
    }
    const from = FLOW.indexOf(o.status);
    const to = FLOW.indexOf(dto.status);
    if (o.status === WorkshopStatus.REQUESTED) throw new BadRequestException('وافق على الطلب الأول (أو سجّل الاستلام من "استلام ماكينة")');
    if (from === -1 || CLOSED.includes(o.status)) throw new BadRequestException('الطلب مقفول');
    if (to <= from) throw new BadRequestException(`الطلب بالفعل "${STATUS_AR[o.status]}"`);
    if (dto.status === WorkshopStatus.DELIVERED && !dto.force) {
      const unpaid = o.invoices.filter((i) => i.status === InvoiceStatus.UNPAID);
      if (unpaid.length) {
        const due = unpaid.reduce((s, i) => s.add(i.total).sub(i.paidAmount), new Prisma.Decimal(0));
        throw new ConflictException(`لسه على العميل ${money(due)} في فاتورة #${unpaid.map((i) => i.number).join('، #')}. سجّل الدفع الأول، أو أكّد التسليم من غير دفع.`);
      }
    }
    const now = new Date();
    const stamps: Prisma.WorkshopOrderUpdateInput = {};
    if (to >= FLOW.indexOf('RECEIVED') && !o.receivedAt) stamps.receivedAt = now;
    if (to >= FLOW.indexOf('READY') && !o.readyAt) stamps.readyAt = now;
    if (dto.status === WorkshopStatus.DELIVERED) stamps.deliveredAt = now;
    await this.prisma.workshopOrder.update({
      where: { id },
      data: {
        status: dto.status, ...stamps,
        ...(dto.accessories !== undefined ? { accessories: dto.accessories || null } : {}),
        events: {
          create: {
            actorId: user.id, fromStatus: o.status, toStatus: dto.status,
            note: [dto.note, dto.status === 'RECEIVED' && dto.accessories ? `اتسلم معاها: ${dto.accessories}` : null, dto.force ? 'اتسلمت والفاتورة لسه عليها فلوس' : null].filter(Boolean).join(' · ') || null,
          },
        },
      },
    });
    const msg: Partial<Record<WorkshopStatus, [string, string]>> = {
      RECEIVED: [`استلمنا ماكينتك - طلب #${id}`, `${machineName(o.machine)} اتسلمت في ${o.location.name}. هنبلغك أول ما تجهز`],
      IN_REPAIR: [`جاري إصلاح ماكينتك - طلب #${id}`, machineName(o.machine)],
      READY: [`ماكينتك جاهزة للاستلام 🎉`, `${machineName(o.machine)} جاهزة في ${o.location.name}${o.location.phone ? ` - ${o.location.phone}` : ''}`],
      DELIVERED: [`تم تسليم الماكينة - طلب #${id}`, `شكراً لتعاملك معانا`],
    };
    const m = msg[dto.status];
    if (m) await this.notifications.notifyUsers([o.customerId], { title: m[0], body: dto.note ? `${m[1]}. ${dto.note}` : m[1], data: { type: 'workshop', id: String(id) } });
    if (user.role !== Role.ADMIN) {
      const st = { title: `طلب الصيانة الداخلية #${id}: ${STATUS_AR[dto.status]}`, body: `${user.name} - ${machineName(o.machine)}${dto.note ? `. ${dto.note}` : ''}`, data: { type: 'workshop', id: String(id) } };
      await this.notifications.notifyAdmins(st);
      if (user.role === Role.TECHNICIAN) await this.notifications.notifyLocationSupervisors(o.locationId, st);
    }
    return this.get(user, id);
  }

  /** العميل يلغي قبل ما يسلّم الماكينة، والمدير يلغي في أي وقت قبل التسليم */
  async cancel(user: AuthUser, id: number, reason: string) {
    const o = await this.mustGet(id);
    if (user.role === Role.CUSTOMER) {
      if (o.customerId !== user.id) throw new ForbiddenException();
      if (!['REQUESTED', 'ACCEPTED'].includes(o.status)) throw new BadRequestException('الماكينة اتسلمت بالفعل، كلّم الإدارة لو عايز تلغي');
    }
    if (CLOSED.includes(o.status)) throw new BadRequestException('الطلب مقفول بالفعل');
    if (o.invoices.some((i) => i.status !== InvoiceStatus.CANCELLED)) {
      throw new BadRequestException('الطلب عليه فاتورة، الغي الفاتورة الأول');
    }
    await this.prisma.workshopOrder.update({
      where: { id },
      data: { status: WorkshopStatus.CANCELLED, events: { create: { actorId: user.id, fromStatus: o.status, toStatus: WorkshopStatus.CANCELLED, note: reason } } },
    });
    const held = o.deposits.filter((d) => d.status === DepositStatus.APPROVED);
    if (user.role === Role.CUSTOMER) {
      await this.notifications.notifyAdmins({
        title: `العميل لغى طلب الصيانة #${id}`,
        body: `${reason}${held.length ? ` — عليه عربون ${money(held.reduce((s, d) => s.add(d.amount), new Prisma.Decimal(0)))} محتاج يترد` : ''}`,
        data: { type: 'workshop', id: String(id) },
      });
    } else {
      await this.notifications.notifyUsers([o.customerId], { title: `تم إلغاء طلب الصيانة #${id}`, body: reason, data: { type: 'workshop', id: String(id) } });
    }
    return this.get(user, id);
  }

  async addNote(user: AuthUser, id: number, note: string) {
    const o = await this.get(user, id);
    await this.prisma.workshopEvent.create({ data: { orderId: id, actorId: user.id, note } });
    if (user.role === Role.ADMIN || user.role === Role.SUPERVISOR) {
      await this.notifications.notifyUsers([o.customerId], { title: `ملاحظة على طلب الصيانة #${id}`, body: note, data: { type: 'workshop', id: String(id) } });
    } else {
      await this.notifications.notifyAdmins({ title: `ملاحظة على طلب الصيانة #${id}`, body: `${user.name}: ${note}`, data: { type: 'workshop', id: String(id) } });
    }
    return this.get(user, id);
  }

  // ---------- العربون ----------
  /**
   * العميل: بيبعت طلب دفع عربون (المبلغ + صورة التحويل) والإدارة تراجعه.
   * المدير: بيسجل عربون استلمه، فبيتأكد على طول ويتخصم من الفاتورة لو موجودة.
   */
  async addDeposit(user: AuthUser, orderId: number, dto: DepositDto) {
    const o = await this.mustGet(orderId);
    if (user.role === Role.CUSTOMER && o.customerId !== user.id) throw new ForbiddenException();
    if (CLOSED.includes(o.status)) throw new BadRequestException('الطلب مقفول، مينفعش تضيف عربون');
    if (user.role === Role.CUSTOMER && dto.method !== PaymentMethod.CASH && !dto.receiptUrl) {
      throw new BadRequestException('ارفع صورة إيصال التحويل');
    }
    const isAdmin = user.role === Role.ADMIN;
    const deposit = await this.prisma.$transaction(async (tx) => {
      const d = await tx.deposit.create({
        data: {
          orderId, customerId: o.customerId, amount: dto.amount, method: dto.method, receiptUrl: dto.receiptUrl, note: dto.note,
          createdById: user.id,
          status: isAdmin ? DepositStatus.APPROVED : DepositStatus.PENDING,
          reviewedById: isAdmin ? user.id : null, reviewedAt: isAdmin ? new Date() : null,
        },
      });
      await tx.workshopEvent.create({
        data: { orderId, actorId: user.id, note: isAdmin ? `تم تسجيل عربون ${money(dto.amount)} (${METHOD_AR[dto.method]})` : `طلب دفع عربون ${money(dto.amount)} (${METHOD_AR[dto.method]})` },
      });
      if (isAdmin) await this.applyToOpenInvoices(tx, orderId, user.id);
      return d;
    });
    if (isAdmin) {
      await this.notifications.notifyUsers([o.customerId], {
        title: `تم استلام العربون - طلب #${orderId}`,
        body: `${money(dto.amount)} (${METHOD_AR[dto.method]})، وهيتخصم من فاتورة الصيانة`,
        data: { type: 'workshop', id: String(orderId) },
      });
    } else {
      await this.notifications.notifyAdmins({
        title: `طلب دفع عربون - طلب صيانة #${orderId}`,
        body: `${user.name}: ${money(dto.amount)} (${METHOD_AR[dto.method]})`,
        data: { type: 'workshop', id: String(orderId) },
      });
    }
    return deposit;
  }

  async approveDeposit(user: AuthUser, id: number) {
    const d = await this.prisma.deposit.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('العربون غير موجود');
    if (d.status !== DepositStatus.PENDING) throw new BadRequestException('العربون اتراجع بالفعل');
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.deposit.updateMany({ where: { id, status: DepositStatus.PENDING }, data: { status: DepositStatus.APPROVED, reviewedById: user.id, reviewedAt: new Date() } });
      if (r.count === 0) throw new BadRequestException('العربون اتراجع بالفعل');
      await tx.workshopEvent.create({ data: { orderId: d.orderId, actorId: user.id, note: `تم تأكيد العربون ${money(d.amount)}` } });
      await this.applyToOpenInvoices(tx, d.orderId, user.id);
    });
    await this.notifications.notifyUsers([d.customerId], {
      title: `تم تأكيد العربون - طلب #${d.orderId}`,
      body: `${money(d.amount)} (${METHOD_AR[d.method]})، وهيتخصم من فاتورة الصيانة`,
      data: { type: 'workshop', id: String(d.orderId) },
    });
    return this.prisma.deposit.findUniqueOrThrow({ where: { id } });
  }

  async rejectDeposit(user: AuthUser, id: number, reason: string) {
    const d = await this.prisma.deposit.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('العربون غير موجود');
    if (d.status !== DepositStatus.PENDING) throw new BadRequestException('العربون اتراجع بالفعل');
    await this.prisma.deposit.update({
      where: { id },
      data: { status: DepositStatus.REJECTED, rejectReason: reason, reviewedById: user.id, reviewedAt: new Date() },
    });
    await this.prisma.workshopEvent.create({ data: { orderId: d.orderId, actorId: user.id, note: `تم رفض العربون ${money(d.amount)}: ${reason}` } });
    await this.notifications.notifyUsers([d.customerId], {
      title: `تم رفض طلب العربون - طلب #${d.orderId}`,
      body: reason,
      data: { type: 'workshop', id: String(d.orderId) },
    });
    return this.prisma.deposit.findUniqueOrThrow({ where: { id } });
  }

  /** رد العربون (أو اللي فاضل منه بعد الخصم) للعميل */
  async refundDeposit(user: AuthUser, id: number, reason: string) {
    const d = await this.prisma.deposit.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('العربون غير موجود');
    if (d.status !== DepositStatus.APPROVED) throw new BadRequestException('العربون مش مؤكَّد');
    const left = new Prisma.Decimal(d.amount).sub(d.appliedAmount);
    if (left.lte(0)) throw new BadRequestException('العربون اتخصم كله من الفاتورة');
    await this.prisma.deposit.update({ where: { id }, data: { status: DepositStatus.REFUNDED, note: [d.note, `رد ${money(left)}: ${reason}`].filter(Boolean).join('\n') } });
    await this.prisma.workshopEvent.create({ data: { orderId: d.orderId, actorId: user.id, note: `تم رد ${money(left)} من العربون للعميل: ${reason}` } });
    await this.notifications.notifyUsers([d.customerId], {
      title: `تم رد العربون - طلب #${d.orderId}`,
      body: `${money(left)}. ${reason}`,
      data: { type: 'workshop', id: String(d.orderId) },
    });
    return this.prisma.deposit.findUniqueOrThrow({ where: { id } });
  }

  /** كل طلبات العربون (للمدير: المستنية مراجعة) */
  async deposits(q: DepositQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.DepositWhereInput = q.status ? { status: q.status } : {};
    const [items, total] = await Promise.all([
      this.prisma.deposit.findMany({
        where, skip, take, orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: briefUserSelect },
          order: { select: { id: true, status: true, location: { select: { name: true } }, machine: { select: { brand: true, model: true, serialNumber: true } } } },
        },
      }),
      this.prisma.deposit.count({ where }),
    ]);
    return paged(items, total, page, pageSize);
  }

  createInvoice(user: AuthUser, id: number, dto: Parameters<InvoicesService['createWorkshop']>[2]) {
    return this.invoices.createWorkshop(user, id, dto);
  }

  // ---------- مساعدات ----------
  private async applyToOpenInvoices(tx: Prisma.TransactionClient, orderId: number, userId: number) {
    const open = await tx.invoice.findMany({ where: { workshopOrderId: orderId, status: InvoiceStatus.UNPAID }, orderBy: { createdAt: 'asc' } });
    for (const inv of open) await this.invoices.applyDeposits(tx, inv.id, userId);
  }

  private async mustGet(id: number) {
    const o = await this.prisma.workshopOrder.findUnique({ where: { id }, include: { machine: true, location: true, invoices: true, deposits: true } });
    if (!o) throw new NotFoundException('الطلب غير موجود');
    return o;
  }

  private async assertTechnician(id: number) {
    const t = await this.prisma.user.findFirst({ where: { id, role: Role.TECHNICIAN, active: true, deletedAt: null } });
    if (!t) throw new BadRequestException('الفني غير موجود أو موقوف');
    return t;
  }

  private notifyTechnician(technicianId: number, orderId: number, machine: string, location: string) {
    return this.notifications.notifyUsers([technicianId], {
      title: `صيانة داخلية #${orderId}`,
      body: `اتعيّن لك إصلاح ${machine} في ${location}`,
      data: { type: 'workshop', id: String(orderId) },
    });
  }
}
