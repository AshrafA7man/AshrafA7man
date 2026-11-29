import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { IsString, MinLength } from 'class-validator';
import { AuthUser, CurrentUser } from '../common/auth.decorators';
import { PageQuery, pageArgs, paged } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';

class DeviceTokenDto {
  @IsString() @MinLength(10)
  token!: string;
}

@Controller('notifications')
export class NotificationsController {
  constructor(private prisma: PrismaService) {}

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
