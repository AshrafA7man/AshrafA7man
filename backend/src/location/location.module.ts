import { Body, Controller, ForbiddenException, Get, Module, NotFoundException, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { Prisma, Role, TicketStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { teamMember } from '../common/team';
import { supervisorTicketScope } from '../tickets/tickets.service';

class LocationDto {
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng!: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) accuracy?: number;
}

class TrackingDto {
  @IsBoolean() enabled!: boolean;
}

class TrailQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(72) hours?: number;
}

// نفس تعريف "مفتوح" في صفحة الفنيين: متعيّن + جاري + بانتظار موافقة العميل
const OPEN = [TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS, TicketStatus.DONE];

/**
 * الموقع المباشر للفني: بيتبعت من تطبيق الفني بس لو المدير فعّل التتبع له،
 * وطول ما التطبيق مفتوح.
 */
@Controller('location')
class LocationController {
  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  /** مدير الفنيين بيشوف فريقه بس، والإدارة كل الفنيين */
  private async techFor(user: AuthUser, id: number) {
    if (user.role === Role.SUPERVISOR) return teamMember(this.prisma, user.id, id);
    const tech = await this.prisma.user.findFirst({ where: { id, role: Role.TECHNICIAN, deletedAt: null } });
    if (!tech) throw new NotFoundException('الفني غير موجود');
    return tech;
  }

  /** الفني يبعت موقعه. لو التتبع مش مفعّل بيرجع tracking=false والتطبيق بيوقف الإرسال */
  @Roles(Role.TECHNICIAN)
  @Post()
  async report(@CurrentUser() user: AuthUser, @Body() dto: LocationDto) {
    const tech = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { trackLocation: true } });
    if (!tech.trackLocation) return { tracking: false };
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { lastLat: dto.lat, lastLng: dto.lng, lastAccuracy: dto.accuracy ?? null, lastLocationAt: now },
      }),
      this.prisma.locationPoint.create({
        data: { technicianId: user.id, lat: dto.lat, lng: dto.lng, accuracy: dto.accuracy },
      }),
    ]);
    // الاحتفاظ بآخر 3 أيام بس
    await this.prisma.locationPoint.deleteMany({
      where: { technicianId: user.id, createdAt: { lt: new Date(now.getTime() - 3 * 24 * 3600 * 1000) } },
    });
    return { tracking: true };
  }

  /** المدير: كل الفنيين وآخر موقع. مدير الفنيين: فريقه بس */
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  @Get('technicians')
  async technicians(@CurrentUser() user: AuthUser) {
    const techs = await this.prisma.user.findMany({
      where: { role: Role.TECHNICIAN, active: true, deletedAt: null, ...(user.role === Role.SUPERVISOR ? { supervisors: { some: { id: user.id } } } : {}) },
      select: {
        id: true, name: true, phone: true, trackLocation: true,
        lastLat: true, lastLng: true, lastAccuracy: true, lastLocationAt: true,
        technicianTickets: {
          where: { status: { in: OPEN } },
          select: {
            id: true, type: true, status: true,
            customer: { select: { name: true, companyName: true, address: true } },
            machine: { select: { lat: true, lng: true } },
          },
        },
      },
      orderBy: { name: 'asc' },
    });
    return techs;
  }

  /**
   * أماكن الصيانة (البلاغات المفتوحة اللي ماكينتها متحدد موقعها على الخريطة).
   * الفني: بلاغاته بس. مدير الفنيين: كل البلاغات ما عدا اللي عملها مدير تاني.
   */
  @Roles(Role.ADMIN, Role.SUPERVISOR, Role.TECHNICIAN)
  @Get('sites')
  async sites(@CurrentUser() user: AuthUser) {
    const open = [TicketStatus.NEW, ...OPEN];
    const scope: Prisma.TicketWhereInput =
      user.role === Role.TECHNICIAN ? { technicianId: user.id, status: { in: OPEN } }
      : user.role === Role.SUPERVISOR ? { status: { in: open }, ...supervisorTicketScope(user.id) }
      : { status: { in: open } };
    const [items, missing] = await Promise.all([
      this.prisma.ticket.findMany({
        where: { ...scope, machine: { lat: { not: null }, lng: { not: null } } },
        select: {
          id: true, type: true, status: true, createdAt: true, description: true,
          customer: { select: { id: true, name: true, companyName: true, phone: true, address: true } },
          technician: { select: { id: true, name: true } },
          machine: { select: { id: true, brand: true, model: true, serialNumber: true, location: true, lat: true, lng: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
      this.prisma.ticket.count({ where: { ...scope, machine: { OR: [{ lat: null }, { lng: null }] } } }),
    ]);
    return { items, missing };
  }

  /** المدير: مسار فني خلال آخر ساعات */
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  @Get('technicians/:id/trail')
  async trail(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Query() q: TrailQuery) {
    await this.techFor(user, id);
    const since = new Date(Date.now() - (q.hours ?? 8) * 3600 * 1000);
    return this.prisma.locationPoint.findMany({
      where: { technicianId: id, createdAt: { gte: since } },
      orderBy: { createdAt: 'asc' },
      select: { lat: true, lng: true, accuracy: true, createdAt: true },
    });
  }

  /** تشغيل أو إيقاف تتبع موقع فني (الإدارة لأي فني، ومدير الفنيين لفريقه) */
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  @Post('technicians/:id/tracking')
  async tracking(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: TrackingDto) {
    const tech = await this.techFor(user, id);
    if (!tech.active) throw new ForbiddenException('الحساب ده موقوف');
    if (tech.trackLocation !== dto.enabled) {
      await this.prisma.user.update({ where: { id }, data: { trackLocation: dto.enabled } });
      const who = user.role === Role.SUPERVISOR ? `مدير الفنيين (${user.name})` : 'الإدارة';
      await this.notifications.notifyUsers([id], {
        title: dto.enabled ? 'تم تفعيل مشاركة الموقع' : 'تم إيقاف مشاركة الموقع',
        body: dto.enabled ? `${who} هيشوف موقعك طول ما التطبيق مفتوح` : `${who} مبقاش بيتابع موقعك`,
        data: { type: 'location' },
      });
    }
    return { id, trackLocation: dto.enabled };
  }
}

@Module({ controllers: [LocationController] })
export class LocationModule {}
