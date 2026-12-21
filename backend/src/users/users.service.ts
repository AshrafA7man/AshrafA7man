import { CASH_SIGN } from '../common/cash';
import { randomBytes } from 'crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role, TicketStatus } from '@prisma/client';
import { hashPassword } from '../auth/auth.service';
import { pageArgs, paged } from '../common/pagination';
import { normalizePhone, PHONE_REGEX } from '../common/phone';
import { publicUserSelect } from '../common/user-select';
import { HOLDER_ROLES } from '../common/team';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCustomerDto, CreateTechnicianDto, UpdateUserDto, UserQuery } from './users.dto';

const teamSelect = {
  supervisors: { where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } },
  location: { select: { id: true, name: true } },
  _count: { select: { team: { where: { deletedAt: null } } } },
} as const;

const OPEN_STATUSES = [TicketStatus.NEW, TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS, TicketStatus.DONE];

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  private async assertUnique(email?: string | null, phone?: string | null, exceptId?: number) {
    if (email) {
      const u = await this.prisma.user.findUnique({ where: { email } });
      if (u && u.id !== exceptId) throw new ConflictException('الإيميل مستخدم بالفعل');
    }
    if (phone) {
      const u = await this.prisma.user.findUnique({ where: { phone } });
      if (u && u.id !== exceptId) throw new ConflictException('رقم التليفون مستخدم بالفعل');
    }
  }

  private searchWhere(role: Role | Role[], search?: string): Prisma.UserWhereInput {
    const where: Prisma.UserWhereInput = { role: Array.isArray(role) ? { in: role } : role, deletedAt: null };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { email: { contains: search, mode: 'insensitive' } },
        { companyName: { contains: search, mode: 'insensitive' } },
      ];
    }
    return where;
  }

  // ---------- الفنيين ----------
  async createTechnician(dto: CreateTechnicianDto) {
    const email = dto.email.trim().toLowerCase();
    const phone = dto.phone ? normalizePhone(dto.phone) : null;
    if (phone && !PHONE_REGEX.test(phone)) throw new BadRequestException('رقم التليفون لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015');
    await this.assertUnique(email, phone);
    const role = dto.role === 'SUPERVISOR' ? Role.SUPERVISOR : Role.TECHNICIAN;
    const { supervisorIds, ...links } = await this.teamLinks(role, { supervisorIds: dto.supervisorIds, locationId: dto.locationId });
    return this.prisma.user.create({
      data: {
        role,
        name: dto.name.trim(),
        email,
        phone,
        passwordHash: await hashPassword(dto.password),
        mustChangePassword: true,
        ...links,
        ...(supervisorIds?.length ? { supervisors: { connect: supervisorIds.map((id) => ({ id })) } } : {}),
      },
      select: publicUserSelect,
    });
  }

  /** الفني ليه مدير فنيين أو أكتر، ومدير الفنيين ليه نقطة استلام. بيتأكد إنهم موجودين */
  private async teamLinks(role: Role, dto: { supervisorIds?: number[]; locationId?: number | null }) {
    const out: { supervisorIds?: number[]; locationId?: number | null } = {};
    if (role === Role.TECHNICIAN && dto.supervisorIds !== undefined) {
      const ids = [...new Set(dto.supervisorIds)];
      if (ids.length) {
        const n = await this.prisma.user.count({ where: { id: { in: ids }, role: Role.SUPERVISOR, deletedAt: null } });
        if (n !== ids.length) throw new BadRequestException('مدير الفنيين غير موجود');
      }
      out.supervisorIds = ids;
    }
    if (role === Role.SUPERVISOR && dto.locationId !== undefined) {
      if (dto.locationId) {
        const loc = await this.prisma.serviceLocation.findUnique({ where: { id: dto.locationId } });
        if (!loc) throw new BadRequestException('نقطة الاستلام غير موجودة');
      }
      out.locationId = dto.locationId || null;
    }
    return out;
  }

  async listTechnicians(q: UserQuery) {
    const techs = await this.prisma.user.findMany({
      where: {
        ...this.searchWhere(q.role === 'all' ? HOLDER_ROLES : q.role === 'SUPERVISOR' ? Role.SUPERVISOR : Role.TECHNICIAN, q.search),
        ...(q.supervisorId ? { supervisors: { some: { id: q.supervisorId } } } : {}),
      },
      select: {
        ...publicUserSelect,
        ...teamSelect,
        _count: { select: { team: { where: { deletedAt: null } }, technicianTickets: { where: { status: { in: OPEN_STATUSES } } } } },
        technicianTickets: { where: { status: 'DONE' }, select: { id: true } },
      },
      orderBy: { name: 'asc' },
    });
    const cash = await this.cashBalances(techs.map((t) => t.id));
    return techs.map(({ _count, technicianTickets, ...t }) => ({
      ...t,
      teamCount: _count.team,
      openTickets: _count.technicianTickets,
      waitingCustomer: technicianTickets.length,
      cashBalance: cash.get(t.id) ?? 0,
    }));
  }

  /** رصيد العهدة النقدية لكل فني = المحصّل − المسلّم − الملغي */
  async cashBalances(ids: number[]) {
    const rows = await this.prisma.cashMovement.groupBy({
      by: ['technicianId', 'type'],
      where: { technicianId: { in: ids } },
      _sum: { amount: true },
    });
    const map = new Map<number, number>();
    for (const r of rows) {
      const amt = Number(r._sum.amount ?? 0);
      const sign = CASH_SIGN[r.type];
      map.set(r.technicianId, (map.get(r.technicianId) ?? 0) + sign * amt);
    }
    return map;
  }

  /**
   * حذف حساب فني. لازم ميكونش معاه شغل مفتوح ولا عهدة ولا فلوس.
   * لو ملوش أي تاريخ بيتمسح خالص. لو ليه بلاغات أو فواتير قديمة الحساب بيتقفل ويتخفى
   * (التليفون والإيميل بيتفكوا عشان ينفع يتسجلوا لحد تاني) والتاريخ يفضل باسمه.
   */
  async deleteTechnician(id: number) {
    const tech = await this.prisma.user.findFirst({ where: { id, role: { in: HOLDER_ROLES }, deletedAt: null } });
    if (!tech) throw new NotFoundException('الفني غير موجود');
    const [openTickets, openWorkshop, custody, cash, stock] = await Promise.all([
      this.prisma.ticket.count({ where: { technicianId: id, status: { in: OPEN_STATUSES } } }),
      this.prisma.workshopOrder.count({ where: { technicianId: id, status: { in: ['ACCEPTED', 'RECEIVED', 'IN_REPAIR', 'READY'] } } }),
      this.prisma.custodyBalance.aggregate({ where: { technicianId: id }, _sum: { qty: true } }),
      this.cashBalances([id]),
      this.prisma.supervisorStock.aggregate({ where: { supervisorId: id }, _sum: { qty: true } }),
    ]);
    if (openTickets) throw new BadRequestException(`الفني عليه ${openTickets} بلاغ مفتوح. انقلهم لفني تاني الأول`);
    if (openWorkshop) throw new BadRequestException(`الفني عليه ${openWorkshop} طلب صيانة داخلية مفتوح. انقلهم لفني تاني الأول`);
    if ((custody._sum.qty ?? 0) > 0) throw new BadRequestException('الفني معاه عهدة قطع غيار. استلمها منه الأول من صفحة العهد');
    if ((stock._sum.qty ?? 0) > 0) throw new BadRequestException('مخزن مدير الفنيين فيه أصناف. رجّعها للمخزن الرئيسي الأول من صفحته');
    const balance = cash.get(id) ?? 0;
    if (Math.abs(balance) >= 0.01) throw new BadRequestException(`الفني معاه ${balance.toFixed(2)} جنيه نقدية. استلمها منه الأول من صفحة النقدية`);

    const c = await this.prisma.user.findUnique({
      where: { id },
      select: {
        _count: {
          select: {
            technicianTickets: true, createdTickets: true, ticketEvents: true, meterReadings: true, custodyMovements: true,
            createdCustody: true, technicianInvoices: true, createdInvoices: true, cashMovements: true, collectedPayments: true,
            createdPayments: true, createdCash: true, workshopTechnician: true, workshopCreated: true, workshopEvents: true,
            depositsCreated: true, depositsReviewed: true, broadcasts: true, stockMoves: true, stockMovesTarget: true, stockMovesCreated: true, mainMovesTarget: true, mainMovesCreated: true,
          },
        },
      },
    });
    const hasHistory = Object.values(c!._count).some((n) => n > 0);
    await this.prisma.$transaction(async (tx) => {
      await tx.deviceToken.deleteMany({ where: { userId: id } });
      await tx.locationPoint.deleteMany({ where: { technicianId: id } });
      await tx.notification.deleteMany({ where: { userId: id } });
      // فريق مدير الفنيين بيتفك منه (ولو ليهم مديرين تانيين بيفضلوا معاهم)
      await tx.user.update({ where: { id }, data: { team: { set: [] }, supervisors: { set: [] } } });
      if (!hasHistory) {
        await tx.custodyBalance.deleteMany({ where: { technicianId: id } });
        await tx.supervisorStock.deleteMany({ where: { supervisorId: id } });
        await tx.user.delete({ where: { id } });
      } else {
        await tx.user.update({
          where: { id },
          data: {
            deletedAt: new Date(), active: false, email: null, phone: null, trackLocation: false,
            lastLat: null, lastLng: null, lastAccuracy: null, lastLocationAt: null,
            passwordHash: await hashPassword(randomBytes(24).toString('hex')),
          },
        });
      }
    });
    return { deleted: true, keptHistory: hasHistory };
  }

  async getTechnician(id: number) {
    const tech = await this.prisma.user.findFirst({
      where: { id, role: { in: HOLDER_ROLES } },
      select: { ...publicUserSelect, ...teamSelect, team: { where: { deletedAt: null }, select: { id: true, name: true, active: true }, orderBy: { name: 'asc' } } },
    });
    if (!tech) throw new NotFoundException('الفني غير موجود');
    const [custody, cash, openTickets, waitingCustomer] = await Promise.all([
      this.prisma.custodyBalance.findMany({ where: { technicianId: id, qty: { gt: 0 } }, include: { item: true } }),
      this.cashBalances([id]),
      this.prisma.ticket.count({ where: { technicianId: id, status: { in: OPEN_STATUSES } } }),
      this.prisma.ticket.count({ where: { technicianId: id, status: 'DONE' } }),
    ]);
    return { ...tech, custody, cashBalance: cash.get(id) ?? 0, openTickets, waitingCustomer };
  }

  // ---------- العملاء ----------
  async createCustomer(dto: CreateCustomerDto) {
    const phone = normalizePhone(dto.phone);
    if (!PHONE_REGEX.test(phone)) throw new BadRequestException('رقم التليفون لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015');
    await this.assertUnique(null, phone);
    return this.prisma.user.create({
      data: {
        role: Role.CUSTOMER,
        name: dto.name.trim(),
        phone,
        address: dto.address,
        companyName: dto.companyName,
        passwordHash: await hashPassword(dto.password),
      },
      select: publicUserSelect,
    });
  }

  async listCustomers(q: UserQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where = this.searchWhere(Role.CUSTOMER, q.search);
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          ...publicUserSelect,
          _count: { select: { machines: true, customerTickets: true } },
          machines: { select: { ownership: true, status: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.user.count({ where }),
    ]);
    return paged(items, total, page, pageSize);
  }

  async getCustomer(id: number) {
    const c = await this.prisma.user.findFirst({
      where: { id, role: Role.CUSTOMER },
      select: {
        ...publicUserSelect,
        machines: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!c) throw new NotFoundException('العميل غير موجود');
    return c;
  }

  // ---------- مشترك ----------
  async update(id: number, role: Role | Role[], dto: UpdateUserDto) {
    const user = await this.prisma.user.findFirst({ where: { id, role: Array.isArray(role) ? { in: role } : role, deletedAt: null } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    const { supervisorIds: rawIds, locationId, ...rest } = dto;
    const { supervisorIds, ...links } = await this.teamLinks(user.role, { supervisorIds: rawIds, locationId });
    const email = dto.email ? dto.email.trim().toLowerCase() : undefined;
    const phone = dto.phone ? normalizePhone(dto.phone) : undefined;
    if (phone && phone !== user.phone && !PHONE_REGEX.test(phone)) throw new BadRequestException('رقم التليفون لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015');
    await this.assertUnique(email, phone, id);
    const data: Prisma.UserUpdateInput = { ...rest, email, phone, ...(links.locationId !== undefined ? { location: links.locationId ? { connect: { id: links.locationId } } : { disconnect: true } } : {}) };
    if (supervisorIds) data.supervisors = { set: supervisorIds.map((sid) => ({ id: sid })) };
    if (user.role !== Role.TECHNICIAN) delete data.trackLocation;
    const updated = await this.prisma.user.update({ where: { id }, data, select: { ...publicUserSelect, ...teamSelect } });
    if (user.role === Role.TECHNICIAN && dto.trackLocation !== undefined && dto.trackLocation !== user.trackLocation) {
      await this.notifications.notifyUsers([id], {
        title: dto.trackLocation ? 'تم تفعيل مشاركة الموقع' : 'تم إيقاف مشاركة الموقع',
        body: dto.trackLocation ? 'الإدارة هتشوف موقعك طول ما التطبيق مفتوح' : 'الإدارة مبقتش بتتابع موقعك',
        data: { type: 'location' },
      });
    }
    return updated;
  }

  async resetPassword(id: number, role: Role | Role[], password: string) {
    const user = await this.prisma.user.findFirst({ where: { id, role: Array.isArray(role) ? { in: role } : role, deletedAt: null } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    await this.prisma.user.update({
      where: { id },
      // كل الأجهزة اللي داخلة بالحساب بتخرج (مثلاً موبايل اتسرق)
      data: { passwordHash: await hashPassword(password), mustChangePassword: true, sessionVersion: { increment: 1 } },
    });
    return { ok: true };
  }
}
