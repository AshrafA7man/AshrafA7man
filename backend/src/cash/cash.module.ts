import {
  BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, ParseIntPipe, Post, Query,
} from '@nestjs/common';
import { CashMovementType, Prisma, Role } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { PageQuery, pageArgs, paged } from '../common/pagination';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

class HandoverDto {
  @Type(() => Number) @IsInt() technicianId!: number;
  @Type(() => Number) @IsNumber() @Min(0.01, { message: 'المبلغ لازم يكون أكبر من صفر' }) amount!: number;
  @IsOptional() @IsString() note?: string;
}

const SIGN: Record<CashMovementType, number> = { COLLECT: 1, HANDOVER: -1, REVERSE: -1 };

/** العهدة النقدية: الفلوس اللي الفني حصّلها ولسه مسلّمهاش للإدارة */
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
        include: { invoice: { select: { id: true, number: true, ticketId: true, customer: { select: { id: true, name: true } } } }, createdBy: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.cashMovement.count({ where }),
      this.balance(technicianId),
    ]);
    return { ...paged(items, total, page, pageSize), balance };
  }

  async technicians() {
    const techs = await this.prisma.user.findMany({ where: { role: Role.TECHNICIAN, deletedAt: null }, select: { id: true, name: true, active: true }, orderBy: { name: 'asc' } });
    return Promise.all(techs.map(async (t) => ({ ...t, balance: await this.balance(t.id) })));
  }

  /** المدير يسجّل استلام فلوس من الفني */
  async handover(admin: AuthUser, dto: HandoverDto) {
    const tech = await this.prisma.user.findFirst({ where: { id: dto.technicianId, role: Role.TECHNICIAN } });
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

  @Roles(Role.TECHNICIAN) @Get('me')
  mine(@CurrentUser() u: AuthUser, @Query() q: PageQuery) { return this.cash.statement(u.id, q); }

  @Roles(Role.ADMIN) @Get('technicians')
  technicians() { return this.cash.technicians(); }

  @Roles(Role.ADMIN) @Get('technicians/:id')
  statement(@Param('id', ParseIntPipe) id: number, @Query() q: PageQuery) { return this.cash.statement(id, q); }

  @Roles(Role.ADMIN) @Post('handover')
  handover(@CurrentUser() u: AuthUser, @Body() dto: HandoverDto) { return this.cash.handover(u, dto); }
}

@Module({ controllers: [CashController], providers: [CashService] })
export class CashModule {}
