import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { NotificationAudience, Prisma, Role } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsInt, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { NotificationsService } from './notifications.service';
import { PageQuery, pageArgs, paged } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';

class DeviceTokenDto {
  @IsString() @MinLength(10)
  token!: string;
}

class SendNotificationDto {
  @IsEnum(NotificationAudience, { message: 'اختار مين هيستلم الإشعار' })
  audience!: NotificationAudience;

  /** لو audience = SELECTED */
  @IsOptional() @IsArray() @ArrayMaxSize(1000) @Type(() => Number) @IsInt({ each: true })
  userIds?: number[];

  @IsString() @MinLength(2, { message: 'العنوان مطلوب' }) @MaxLength(120)
  title!: string;

  @IsString() @MinLength(2, { message: 'نص الإشعار مطلوب' }) @MaxLength(1000)
  body!: string;
}

class TeamNotificationDto {
  /** فاضي = كل الفريق */
  @IsOptional() @IsArray() @ArrayMaxSize(200) @Type(() => Number) @IsInt({ each: true })
  userIds?: number[];

  @IsString() @MinLength(2, { message: 'العنوان مطلوب' }) @MaxLength(120)
  title!: string;

  @IsString() @MinLength(2, { message: 'نص الإشعار مطلوب' }) @MaxLength(1000)
  body!: string;
}

@Controller('notifications')
export class NotificationsController {
  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  /** المدير يبعت إشعار للفنيين أو العملاء أو الكل أو ناس معينين */
  @Roles(Role.ADMIN)
  @Post('send')
  async send(@CurrentUser() admin: AuthUser, @Body() dto: SendNotificationDto) {
    const where: Prisma.UserWhereInput = { active: true };
    switch (dto.audience) {
      case NotificationAudience.ALL_TECHNICIANS: where.role = { in: [Role.TECHNICIAN, Role.SUPERVISOR] }; break;
      case NotificationAudience.ALL_CUSTOMERS: where.role = Role.CUSTOMER; break;
      case NotificationAudience.EVERYONE: where.role = { in: [Role.TECHNICIAN, Role.SUPERVISOR, Role.CUSTOMER] }; break;
      case NotificationAudience.SELECTED:
        if (!dto.userIds?.length) throw new BadRequestException('اختار شخص واحد على الأقل');
        where.id = { in: dto.userIds };
        where.role = { in: [Role.TECHNICIAN, Role.SUPERVISOR, Role.CUSTOMER] };
        break;
    }
    const users = await this.prisma.user.findMany({ where, select: { id: true } });
    if (users.length === 0) throw new BadRequestException('مفيش مستلمين');
    const broadcast = await this.prisma.broadcast.create({
      data: { title: dto.title.trim(), body: dto.body.trim(), audience: dto.audience, recipients: users.length, createdById: admin.id },
    });
    // رقم الرسالة بيتحفظ مع كل إشعار عشان لو المدير مسحها تتمسح من عند الناس كمان
    const push = await this.notifications.notifyUsers(users.map((u) => u.id), {
      title: broadcast.title,
      body: broadcast.body,
      data: { type: 'broadcast', broadcastId: String(broadcast.id) },
    });
    return { ...broadcast, recipients: users.length, push };
  }

  /** مدير الفنيين يبعت إشعار لفريقه كله أو لفنيين معينين منه */
  @Roles(Role.SUPERVISOR)
  @Post('team')
  async sendTeam(@CurrentUser() sup: AuthUser, @Body() dto: TeamNotificationDto) {
    const where: Prisma.UserWhereInput = { role: Role.TECHNICIAN, active: true, deletedAt: null, supervisors: { some: { id: sup.id } } };
    if (dto.userIds?.length) where.id = { in: dto.userIds };
    const users = await this.prisma.user.findMany({ where, select: { id: true } });
    if (dto.userIds?.length && users.length !== new Set(dto.userIds).size) throw new BadRequestException('فيه فني مش في فريقك');
    if (users.length === 0) throw new BadRequestException('مفيش فنيين في فريقك');
    // بتتسجل في رسائل الإدارة كمان عشان الإدارة تشوف المديرين بعتوا إيه
    const broadcast = await this.prisma.broadcast.create({
      data: { title: dto.title.trim(), body: dto.body.trim(), audience: NotificationAudience.SELECTED, recipients: users.length, createdById: sup.id },
    });
    const push = await this.notifications.notifyUsers(users.map((u) => u.id), {
      title: broadcast.title,
      body: `${broadcast.body}\n— ${sup.name}`,
      data: { type: 'broadcast', broadcastId: String(broadcast.id) },
    });
    return { ...broadcast, recipients: users.length, push };
  }

  /** تشخيص الـ Push: Firebase شغال؟ وكام جهاز مسجّل لكل نوع مستخدم؟ */
  @Roles(Role.ADMIN)
  @Get('push-status')
  async pushStatus() {
    const rows = await this.prisma.deviceToken.findMany({ select: { userId: true, user: { select: { role: true } } } });
    const byRole: Record<string, { devices: number; users: number }> = {};
    const seen = new Set<string>();
    for (const r of rows) {
      const k = r.user.role;
      byRole[k] ??= { devices: 0, users: 0 };
      byRole[k].devices++;
      if (!seen.has(`${k}:${r.userId}`)) { seen.add(`${k}:${r.userId}`); byRole[k].users++; }
    }
    return {
      firebase: this.notifications.pushEnabled,
      projectId: this.notifications.projectId,
      initError: this.notifications.initError,
      byRole,
    };
  }

  /** أي مستخدم يبعت إشعار تجريبي لنفسه ويشوف النتيجة */
  @Post('test')
  async test(@CurrentUser() user: AuthUser) {
    const push = await this.notifications.sendPush([user.id], {
      title: 'إشعار تجريبي',
      body: 'لو شايف الرسالة دي، الإشعارات شغالة ✓',
      data: { type: 'test' },
    });
    return { ...push, projectId: this.notifications.projectId };
  }

  /** سجل الإشعارات اللي المدير بعتها */
  @Roles(Role.ADMIN)
  @Get('broadcasts')
  broadcasts() {
    return this.prisma.broadcast.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { createdBy: { select: { id: true, name: true } } },
    });
  }

  /**
   * مسح رسالة اتبعتت: بتتشال من السجل ومن صندوق إشعارات كل اللي وصلتهم.
   * (الإشعار اللي ظهر فعلاً على الموبايل مينفعش يترجع)
   */
  @Roles(Role.ADMIN)
  @Delete('broadcasts/:id')
  async removeBroadcast(@Param('id', ParseIntPipe) id: number) {
    const b = await this.prisma.broadcast.findUnique({ where: { id } });
    if (!b) throw new NotFoundException('الرسالة غير موجودة');
    return this.prisma.$transaction(async (tx) => {
      const linked = await tx.notification.deleteMany({ where: { data: { path: ['broadcastId'], equals: String(id) } } });
      // الرسايل القديمة قبل ما نحفظ رقمها: بنطابق العنوان والنص ووقت الإرسال
      const near = 5 * 60 * 1000;
      const candidates = await tx.notification.findMany({
        where: {
          title: b.title, body: b.body,
          createdAt: { gte: new Date(b.createdAt.getTime() - near), lte: new Date(b.createdAt.getTime() + near) },
        },
        select: { id: true, data: true },
      });
      const oldIds = candidates
        .filter((n) => { const d = n.data as Record<string, unknown> | null; return d?.type === 'broadcast' && d.broadcastId == null; })
        .map((n) => n.id);
      const old = await tx.notification.deleteMany({ where: { id: { in: oldIds } } });
      await tx.broadcast.delete({ where: { id } });
      return { deleted: true, removedFromInboxes: linked.count + old.count };
    });
  }

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() q: PageQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where = { userId: user.id };
    const [items, total, unread] = await Promise.all([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { ...where, read: false } }),
    ]);
    return { ...paged(items, total, page, pageSize), unread };
  }

  @Post(':id/read')
  async markRead(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    await this.prisma.notification.updateMany({ where: { id, userId: user.id }, data: { read: true } });
    return { ok: true };
  }

  @Post('read-all')
  async markAllRead(@CurrentUser() user: AuthUser) {
    await this.prisma.notification.updateMany({ where: { userId: user.id, read: false }, data: { read: true } });
    return { ok: true };
  }

  /** حذف إشعار من عند المستخدم نفسه بس */
  @Delete(':id')
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    await this.prisma.notification.deleteMany({ where: { id, userId: user.id } });
    return { ok: true };
  }

  /** حذف كل الإشعارات (أو المقروءة بس لو ?read=true) */
  @Delete()
  async removeAll(@CurrentUser() user: AuthUser, @Query('read') read?: string) {
    const { count } = await this.prisma.notification.deleteMany({
      where: { userId: user.id, ...(read === 'true' ? { read: true } : {}) },
    });
    return { deleted: count };
  }

  /** تسجيل توكن الجهاز لاستقبال إشعارات Push */
  @Post('device-token')
  async registerToken(@CurrentUser() user: AuthUser, @Body() dto: DeviceTokenDto) {
    await this.prisma.deviceToken.upsert({
      where: { token: dto.token },
      create: { token: dto.token, userId: user.id },
      update: { userId: user.id },
    });
    return { ok: true };
  }

  @Delete('device-token/:token')
  async removeToken(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    await this.prisma.deviceToken.deleteMany({ where: { token, userId: user.id } });
    return { ok: true };
  }
}
