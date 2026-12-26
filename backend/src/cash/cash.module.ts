import {
  BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseIntPipe, Post, Query,
} from '@nestjs/common';
import { CashMovementType, Prisma, Role } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { CASH_SIGN } from '../common/cash';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { PageQuery, pageArgs, paged } from '../common/pagination';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { HOLDER_ROLES, isSupervisor, teamMember } from '../common/team';

class HandoverDto {
  @Type(() => Number) @IsInt() technicianId!: number;
  @Type(() => Number) @IsNumber() @Min(0.01, { message: 'المبلغ لازم يكون أكبر من صفر' }) amount!: number;
  @IsOptional() @IsString() note?: string;
}

/** عهدة نقدية من الإدارة للفني، أو مصروف الفني صرفه منها. الوصف إجباري */
class AdvanceDto {
  @Type(() => Number) @IsInt() technicianId!: number;
  @Type(() => Number) @IsNumber() @Min(0.01, { message: 'المبلغ لازم يكون أكبر من صفر' }) amount!: number;
  @IsString() @MinLength(3, { message: 'اكتب وصف (مثلاً: مواصلات لبلاغ في السويس)' }) @MaxLength(500) note!: string;
  @IsOptional() @Type(() => Number) @IsInt() ticketId?: number;
}

class ExpenseDto {
  /** المدير بس هو اللي بيحدد الفني؛ الفني بيسجّل على نفسه */
  @IsOptional() @Type(() => Number) @IsInt() technicianId?: number;
  @Type(() => Number) @IsNumber() @Min(0.01, { message: 'المبلغ لازم يكون أكبر من صفر' }) amount!: number;
  @IsString() @MinLength(3, { message: 'اكتب وصف المصروف (مثلاً: مواصلات رايح وجاي)' }) @MaxLength(500) note!: string;
  @IsOptional() @Type(() => Number) @IsInt() ticketId?: number;
  @IsOptional() @IsString() receiptUrl?: string;
}

class MovementsQuery extends PageQuery {
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() technicianId?: string;
}

const SIGN = CASH_SIGN;

/** النقدية مع الفني: اللي حصّله + العهدة اللي خدها − اللي سلّمه − اللي صرفه */
@Injectable()
export class CashService {
  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  async balance(technicianId: number, tx: Prisma.TransactionClient = this.prisma) {
    const rows = await tx.cashMovement.groupBy({ by: ['type'], where: { technicianId }, _sum: { amount: true } });
    return rows.reduce((s, r) => s.add(new Prisma.Decimal(r._sum.amount ?? 0).mul(SIGN[r.type])), new Prisma.Decimal(0));
  }

  async statement(technicianId: number, q: PageQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where = { technicianId };
    const [items, total, balance] = await Promise.all([
      this.prisma.cashMovement.findMany({
        where,
        include: {
          invoice: { select: { id: true, number: true, ticketId: true, customer: { select: { id: true, name: true, companyName: true } } } },
          ticket: { select: { id: true, customer: { select: { name: true, companyName: true } } } },
          createdBy: { select: { id: true, name: true } },
          peer: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.cashMovement.count({ where }),
      this.balance(technicianId),
    ]);
    return { ...paged(items, total, page, pageSize), balance };
  }

  /** كل المصروفات والعُهد (للمراجعة في صفحة النقدية) */
  async movements(q: MovementsQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const types = (q.type ?? 'EXPENSE,ADVANCE').split(',').filter((t): t is CashMovementType => t in CashMovementType);
    const where: Prisma.CashMovementWhereInput = {
      type: { in: types },
      ...(q.technicianId ? { technicianId: Number(q.technicianId) } : {}),
    };
    const [items, total, sum] = await Promise.all([
      this.prisma.cashMovement.findMany({
        where,
        include: {
          technician: { select: { id: true, name: true } },
          ticket: { select: { id: true, customer: { select: { name: true, companyName: true } } } },
          createdBy: { select: { id: true, name: true } },
          peer: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.cashMovement.count({ where }),
      this.prisma.cashMovement.groupBy({ by: ['type'], where, _sum: { amount: true } }),
    ]);
    return { ...paged(items, total, page, pageSize), totals: Object.fromEntries(sum.map((r) => [r.type, r._sum.amount ?? 0])) };
  }

  /** الإدارة: كل الفنيين ومديرين الفنيين. مدير الفنيين: فريقه بس */
  async technicians(supervisorId?: number) {
    const techs = await this.prisma.user.findMany({
      where: supervisorId ? { supervisors: { some: { id: supervisorId } }, role: Role.TECHNICIAN, deletedAt: null } : { role: { in: HOLDER_ROLES }, deletedAt: null },
      select: { id: true, name: true, active: true, role: true, supervisors: { where: { deletedAt: null }, select: { id: true, name: true } } },
      orderBy: [{ role: 'desc' }, { name: 'asc' }],
    });
    return Promise.all(techs.map(async (t) => ({ ...t, balance: await this.balance(t.id) })));
  }

  /** كشف حساب فني: الإدارة لأي حد، ومدير الفنيين لفريقه */
  async statementFor(user: AuthUser, technicianId: number, q: PageQuery) {
    if (isSupervisor(user)) await teamMember(this.prisma, user.id, technicianId);
    return this.statement(technicianId, q);
  }

  private lock(tx: Prisma.TransactionClient, ...ids: number[]) {
    // بنقفل بالترتيب عشان عمليتين متعاكستين ميقفلوش بعض
    return tx.$queryRaw`SELECT id FROM "User" WHERE id = ANY(${[...ids].sort((a, b) => a - b)}::int[]) ORDER BY id FOR UPDATE`;
  }

  private async findTech(id: number) {
    const tech = await this.prisma.user.findFirst({ where: { id, role: { in: HOLDER_ROLES }, deletedAt: null } });
    if (!tech) throw new NotFoundException('الفني غير موجود');
    return tech;
  }

  private async checkTicket(ticketId: number | undefined, technicianId: number, byTech: boolean) {
    if (!ticketId) return;
    const t = await this.prisma.ticket.findUnique({ where: { id: ticketId }, select: { technicianId: true } });
    if (!t) throw new BadRequestException('البلاغ غير موجود');
    if (byTech && t.technicianId !== technicianId) throw new BadRequestException('البلاغ ده مش متعيّن ليك');
  }

  /**
   * عهدة نقدية للفني (مثلاً قبل بلاغ بعيد). من الإدارة لأي فني أو مدير فنيين،
   * أو من مدير الفنيين لفني في فريقه: بتتخصم من النقدية اللي معاه.
   */
  async advance(user: AuthUser, dto: AdvanceDto) {
    const bySup = isSupervisor(user);
    const tech = bySup ? await teamMember(this.prisma, user.id, dto.technicianId) : await this.findTech(dto.technicianId);
    await this.checkTicket(dto.ticketId, tech.id, false);
    const note = dto.note.trim();
    const movement = await this.prisma.$transaction(async (tx) => {
      if (!bySup) {
        return tx.cashMovement.create({
          data: { technicianId: tech.id, type: CashMovementType.ADVANCE, amount: dto.amount, note, ticketId: dto.ticketId, createdById: user.id },
        });
      }
      await this.lock(tx, user.id, tech.id);
      const mine = await this.balance(user.id, tx);
      if (mine.lessThan(dto.amount)) throw new BadRequestException(`النقدية اللي معاك (${mine.toFixed(2)} ج.م) أقل من العهدة`);
      const give = await tx.cashMovement.create({
        data: { technicianId: user.id, type: CashMovementType.GIVE, amount: dto.amount, note, ticketId: dto.ticketId, peerId: tech.id, createdById: user.id },
      });
      const adv = await tx.cashMovement.create({
        data: { technicianId: tech.id, type: CashMovementType.ADVANCE, amount: dto.amount, note, ticketId: dto.ticketId, peerId: user.id, pairId: give.id, createdById: user.id },
      });
      await tx.cashMovement.update({ where: { id: give.id }, data: { pairId: adv.id } });
      return adv;
    });
    await this.notifications.notifyUsers([tech.id], {
      title: 'استلمت عهدة نقدية',
      body: `${dto.amount} ج.م${bySup ? ` من ${user.name}` : ''}: ${note}`,
      data: { type: 'cash' },
    });
    return { movement, balance: await this.balance(tech.id), myBalance: bySup ? await this.balance(user.id) : undefined };
  }

  /** مدير الفنيين يستلم نقدية من فني في فريقه: بتنزل من الفني وتتسجل عليه هو */
  async receive(user: AuthUser, dto: HandoverDto) {
    const tech = await teamMember(this.prisma, user.id, dto.technicianId);
    const note = dto.note?.trim() || null;
    const movement = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, user.id, tech.id);
      const balance = await this.balance(tech.id, tx);
      if (balance.lessThan(dto.amount)) throw new BadRequestException(`المبلغ أكبر من النقدية اللي مع الفني (${balance.toFixed(2)} ج.م)`);
      const out = await tx.cashMovement.create({
        data: { technicianId: tech.id, type: CashMovementType.HANDOVER, amount: dto.amount, note, peerId: user.id, createdById: user.id },
      });
      const inn = await tx.cashMovement.create({
        data: { technicianId: user.id, type: CashMovementType.RECEIVE, amount: dto.amount, note, peerId: tech.id, pairId: out.id, createdById: user.id },
      });
      await tx.cashMovement.update({ where: { id: out.id }, data: { pairId: inn.id } });
      return out;
    });
    await this.notifications.notifyUsers([tech.id], {
      title: 'تم استلام مبلغ منك',
      body: `${user.name} استلم ${dto.amount} ج.م`,
      data: { type: 'cash' },
    });
    return { movement, balance: await this.balance(tech.id), myBalance: await this.balance(user.id) };
  }

  /** مصروف من النقدية اللي مع الفني. الفني بيسجّله من التطبيق، أو المدير نيابة عنه */
  async expense(user: AuthUser, dto: ExpenseDto) {
    // الفني ومدير الفنيين بيسجّلوا على نفسهم، ومدير الفنيين كمان يقدر يسجّل لفني في فريقه
    const self = user.role === Role.TECHNICIAN || (isSupervisor(user) && (!dto.technicianId || dto.technicianId === user.id));
    const byTech = self;
    if (!self && !dto.technicianId) throw new BadRequestException('اختار الفني');
    const tech = self ? await this.findTech(user.id) : isSupervisor(user) ? await teamMember(this.prisma, user.id, dto.technicianId!) : await this.findTech(dto.technicianId!);
    await this.checkTicket(dto.ticketId, tech.id, user.role === Role.TECHNICIAN);
    const movement = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${tech.id} FOR UPDATE`;
      const balance = await this.balance(tech.id, tx);
      if (balance.lessThan(dto.amount)) {
        throw new BadRequestException(`المصروف أكبر من النقدية اللي ${byTech ? 'معاك' : 'مع الفني'} (${balance.toFixed(2)} ج.م)`);
      }
      return tx.cashMovement.create({
        data: {
          technicianId: tech.id, type: CashMovementType.EXPENSE, amount: dto.amount, note: dto.note.trim(),
          ticketId: dto.ticketId, receiptUrl: dto.receiptUrl, createdById: user.id,
        },
      });
    });
    if (user.role !== Role.ADMIN) {
      const msg = { title: `${user.name} سجّل مصروف${self ? '' : ` لـ ${tech.name}`}`, body: `${dto.amount} ج.م: ${dto.note.trim()}`, data: { type: 'technician', id: String(tech.id) } };
      await this.notifications.notifyAdmins(msg);
      if (user.role === Role.TECHNICIAN) await this.notifications.notifySupervisorOf(tech.id, msg);
    }
    return { movement, balance: await this.balance(tech.id) };
  }

  /** المدير يمسح عهدة أو مصروف اتسجّل غلط (الحركات التانية مربوطة بفواتير ومينفعش) */
  async removeMovement(id: number) {
    const m = await this.prisma.cashMovement.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('الحركة غير موجودة');
    if (m.type !== CashMovementType.ADVANCE && m.type !== CashMovementType.EXPENSE) {
      throw new ForbiddenException('ينفع تمسح العهدة النقدية أو المصروف بس');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${m.technicianId} FOR UPDATE`;
      // عهدة من مدير الفنيين: بترجع له تاني
      if (m.pairId) await tx.cashMovement.deleteMany({ where: { id: m.pairId } });
      if (m.type === CashMovementType.ADVANCE) {
        const balance = await this.balance(m.technicianId, tx);
        if (balance.lessThan(m.amount)) {
          throw new BadRequestException(`مينفعش تمسح العهدة: الفني معاه ${balance.toFixed(2)} ج.م بس، والباقي اتصرف أو اتسلّم`);
        }
      }
      await tx.cashMovement.delete({ where: { id } });
    });
    return { deleted: true, balance: await this.balance(m.technicianId) };
  }

  /** المدير يسجّل استلام فلوس من الفني */
  async handover(admin: AuthUser, dto: HandoverDto) {
    const tech = await this.prisma.user.findFirst({ where: { id: dto.technicianId, role: { in: HOLDER_ROLES } } });
    if (!tech) throw new NotFoundException('الفني غير موجود');
    const movement = await this.prisma.$transaction(async (tx) => {
      // قفل صف الفني عشان عمليتين تسليم في نفس اللحظة ميعدّوش الرصيد
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${tech.id} FOR UPDATE`;
      const balance = await this.balance(tech.id, tx);
      if (balance.lessThan(dto.amount)) {
        throw new BadRequestException(`المبلغ أكبر من رصيد الفني (${balance.toFixed(2)})`);
      }
      return tx.cashMovement.create({
        data: { technicianId: tech.id, type: CashMovementType.HANDOVER, amount: dto.amount, note: dto.note, createdById: admin.id },
      });
    });
    await this.notifications.notifyUsers([tech.id], {
      title: 'تم استلام مبلغ منك',
      body: `الإدارة استلمت ${dto.amount} ج.م`,
      data: { type: 'cash' },
    });
    return { movement, balance: await this.balance(tech.id) };
  }
}

@Controller('cash')
class CashController {
  constructor(private cash: CashService) {}

  @Roles(Role.TECHNICIAN, Role.SUPERVISOR) @Get('me')
  mine(@CurrentUser() u: AuthUser, @Query() q: PageQuery) { return this.cash.statement(u.id, q); }

  @Roles(Role.ADMIN) @Get('technicians')
  technicians() { return this.cash.technicians(); }

  /** مدير الفنيين: فريقه والنقدية اللي مع كل فني */
  @Roles(Role.SUPERVISOR) @Get('team')
  team(@CurrentUser() u: AuthUser) { return this.cash.technicians(u.id); }

  @Roles(Role.ADMIN, Role.SUPERVISOR) @Get('technicians/:id')
  statement(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Query() q: PageQuery) { return this.cash.statementFor(u, id, q); }

  @Roles(Role.SUPERVISOR) @Post('receive')
  receive(@CurrentUser() u: AuthUser, @Body() dto: HandoverDto) { return this.cash.receive(u, dto); }

  @Roles(Role.ADMIN) @Get('movements')
  movements(@Query() q: MovementsQuery) { return this.cash.movements(q); }

  @Roles(Role.ADMIN, Role.SUPERVISOR) @Post('advance')
  advance(@CurrentUser() u: AuthUser, @Body() dto: AdvanceDto) { return this.cash.advance(u, dto); }

  @Roles(Role.ADMIN, Role.TECHNICIAN, Role.SUPERVISOR) @Post('expense')
  expense(@CurrentUser() u: AuthUser, @Body() dto: ExpenseDto) { return this.cash.expense(u, dto); }

  @Roles(Role.ADMIN) @Delete('movements/:id')
  remove(@Param('id', ParseIntPipe) id: number) { return this.cash.removeMovement(id); }

  @Roles(Role.ADMIN) @Post('handover')
  handover(@CurrentUser() u: AuthUser, @Body() dto: HandoverDto) { return this.cash.handover(u, dto); }
}

@Module({ controllers: [CashController], providers: [CashService] })
export class CashModule {}
