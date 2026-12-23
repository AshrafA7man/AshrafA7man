import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { AuthUser } from '../common/auth.decorators';
import { CSRF_HEADER, CSRF_VALUE, readCookie, SESSION_COOKIE } from '../common/session';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private prisma: PrismaService) {
    super({
      // التطبيقات: Authorization: Bearer — لوحة الإدارة: كوكي httpOnly.
      // الكوكي بيتقري بس لو معاه هيدر لوحة الإدارة: تطبيقات العميل/الفني (PWA) على نفس الدومين
      // بيتبعت معاها كوكي المدير أوتوماتيك، ومينفعش تتحسب طلباتها على حساب المدير.
      // وده كمان حماية CSRF: موقع تاني ميقدرش يبعت الهيدر ده، فالكوكي بيتجاهل.
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (req: Request) => (req.headers[CSRF_HEADER] === CSRF_VALUE ? readCookie(req, SESSION_COOKIE) : null),
      ]),
      secretOrKey: process.env.JWT_SECRET,
    });
  }

  /** التحقق إن الحساب لسه شغال مع كل طلب (عشان إيقاف الحساب يأثر فوراً) */
  async validate(payload: { sub: number; v?: number; typ?: string }): Promise<AuthUser> {
    // توكنات الـ MCP (typ=mcp) تُستخدم على /mcp فقط، مش على الـ API العادي
    if (payload.typ) throw new UnauthorizedException('نوع التوكن غير مسموح');
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, name: true, active: true, sessionVersion: true },
    });
    if (!user || !user.active) throw new UnauthorizedException('الحساب غير متاح');
    // كلمة السر اتغيرت من الإدارة: الجلسات القديمة تبطل
    if ((payload.v ?? 0) !== user.sessionVersion) throw new UnauthorizedException('انتهت الجلسة، سجّل دخول تاني');
    return { id: user.id, role: user.role, name: user.name };
  }
}
