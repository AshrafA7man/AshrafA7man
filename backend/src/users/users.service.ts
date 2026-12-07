import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role, TicketStatus } from '@prisma/client';
import { hashPassword } from '../auth/auth.service';
import { pageArgs, paged } from '../common/pagination';
import { normalizePhone, PHONE_REGEX } from '../common/phone';
import { publicUserSelect } from '../common/user-select';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCustomerDto, CreateTechnicianDto, UpdateUserDto, UserQuery } from './users.dto';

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

  private searchWhere(role: Role, search?: string): Prisma.UserWhereInput {
    const where: Prisma.UserWhereInput = { role };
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
    return this.prisma.user.create({
      data: {
        role: Role.TECHNICIAN,
        name: dto.name.trim(),
        email,
        phone,
        passwordHash: await hashPassword(dto.password),
        mustChangePassword: true,
      },
      select: publicUserSelect,
    });
  }

  async listTechnicians(q: UserQuery) {
    const techs = await this.prisma.user.findMany({
      where: this.searchWhere(Role.TECHNICIAN, q.search),
      select: {
        ...publicUserSelect,
        _count: { select: { technicianTickets: { where: { status: { in: OPEN_STATUSES } } } } },
        technicianTickets: { where: { status: 'DONE' }, select: { id: true } },
      },
      orderBy: { name: 'asc' },
    });
    const cash = await this.cashBalances(techs.map((t) => t.id));
    return techs.map(({ _count, technicianTickets, ...t }) => ({
      ...t,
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
      const sign = r.type === 'COLLECT' ? 1 : -1;
      map.set(r.technicianId, (map.get(r.technicianId) ?? 0) + sign * amt);
    }
    return map;
  }

  async getTechnician(id: number) {
    const tech = await this.prisma.user.findFirst({ where: { id, role: Role.TECHNICIAN }, select: publicUserSelect });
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
        customerType: dto.customerType,
        customerTypeOther: dto.customerType === 'OTHER' ? dto.customerTypeOther : null,
        passwordHash: await hashPassword(dto.password),
      },
      select: publicUserSelect,
    });
  }

  async listCustomers(q: UserQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where = this.searchWhere(Role.CUSTOMER, q.search);
    if (q.customerType) where.customerType = q.customerType;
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
        machines: { include: { contract: true }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!c) throw new NotFoundException('العميل غير موجود');
    return c;
  }

  // ---------- مشترك ----------
  async update(id: number, role: Role, dto: UpdateUserDto) {
    const user = await this.prisma.user.findFirst({ where: { id, role } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    const email = dto.email ? dto.email.trim().toLowerCase() : undefined;
    const phone = dto.phone ? normalizePhone(dto.phone) : undefined;
    if (phone && phone !== user.phone && !PHONE_REGEX.test(phone)) throw new BadRequestException('رقم التليفون لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015');
    await this.assertUnique(email, phone, id);
    const data: Prisma.UserUpdateInput = { ...dto, email, phone };
    if (role !== Role.TECHNICIAN) delete data.trackLocation;
    if (dto.customerType && dto.customerType !== 'OTHER') data.customerTypeOther = null;
    const updated = await this.prisma.user.update({ where: { id }, data, select: publicUserSelect });
    if (role === Role.TECHNICIAN && dto.trackLocation !== undefined && dto.trackLocation !== user.trackLocation) {
      await this.notifications.notifyUsers([id], {
        title: dto.trackLocation ? 'تم تفعيل مشاركة الموقع' : 'تم إيقاف مشاركة الموقع',
        body: dto.trackLocation ? 'الإدارة هتشوف موقعك طول ما التطبيق مفتوح' : 'الإدارة مبقتش بتتابع موقعك',
        data: { type: 'location' },
      });
    }
    return updated;
  }

  async resetPassword(id: number, role: Role, password: string) {
    const user = await this.prisma.user.findFirst({ where: { id, role } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash: await hashPassword(password), mustChangePassword: true },
    });
    return { ok: true };
  }
}
