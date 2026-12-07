import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { AuthUser } from '../common/auth.decorators';
import { readCookie, SESSION_COOKIE } from '../common/session';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private prisma: PrismaService) {
    super({
      // التطبيقات: Authorization: Bearer — لوحة الإدارة: كوكي httpOnly
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (req: Request) => readCookie(req, SESSION_COOKIE),
      ]),
      secretOrKey: process.env.JWT_SECRET,
    });
  }

  /** التحقق إن الحساب لسه شغال مع كل طلب (عشان إيقاف الحساب يأثر فوراً) */
  async validate(payload: { sub: number }): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, name: true, active: true },
    });
    if (!user || !user.active) throw new UnauthorizedException('الحساب غير متاح');
    return { id: user.id, role: user.role, name: user.name };
  }
}
