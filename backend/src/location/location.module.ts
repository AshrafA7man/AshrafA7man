import { Body, Controller, Get, Module, NotFoundException, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { Role, TicketStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { PrismaService } from '../prisma/prisma.service';

class LocationDto {
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng!: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) accuracy?: number;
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
  constructor(private prisma: PrismaService) {}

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

  /** المدير: كل الفنيين اللي التتبع مفعّل لهم وآخر موقع */
  @Roles(Role.ADMIN)
  @Get('technicians')
  async technicians() {
    const techs = await this.prisma.user.findMany({
      where: { role: Role.TECHNICIAN, active: true },
      select: {
        id: true, name: true, phone: true, trackLocation: true,
        lastLat: true, lastLng: true, lastAccuracy: true, lastLocationAt: true,
        technicianTickets: {
          where: { status: { in: OPEN } },
          select: { id: true, type: true, status: true, customer: { select: { name: true, address: true } } },
        },
      },
      orderBy: { name: 'asc' },
    });
    return techs;
  }

  /** المدير: أماكن الصيانة (البلاغات المفتوحة اللي ماكينتها متحدد موقعها على الخريطة) */
  @Roles(Role.ADMIN)
  @Get('sites')
  async sites() {
    const open = [TicketStatus.NEW, ...OPEN];
    const [items, missing] = await Promise.all([
      this.prisma.ticket.findMany({
        where: { status: { in: open }, machine: { lat: { not: null }, lng: { not: null } } },
        select: {
          id: true, type: true, status: true, createdAt: true,
          customer: { select: { id: true, name: true, phone: true, address: true } },
          technician: { select: { id: true, name: true } },
          machine: { select: { id: true, brand: true, model: true, serialNumber: true, location: true, lat: true, lng: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
      this.prisma.ticket.count({ where: { status: { in: open }, machine: { OR: [{ lat: null }, { lng: null }] } } }),
    ]);
    return { items, missing };
  }

  /** المدير: مسار فني خلال آخر ساعات */
  @Roles(Role.ADMIN)
  @Get('technicians/:id/trail')
  async trail(@Param('id', ParseIntPipe) id: number, @Query() q: TrailQuery) {
    const tech = await this.prisma.user.findFirst({ where: { id, role: Role.TECHNICIAN }, select: { id: true } });
    if (!tech) throw new NotFoundException('الفني غير موجود');
    const since = new Date(Date.now() - (q.hours ?? 8) * 3600 * 1000);
    return this.prisma.locationPoint.findMany({
      where: { technicianId: id, createdAt: { gte: since } },
      orderBy: { createdAt: 'asc' },
      select: { lat: true, lng: true, accuracy: true, createdAt: true },
    });
  }
}

@Module({ controllers: [LocationController] })
export class LocationModule {}
