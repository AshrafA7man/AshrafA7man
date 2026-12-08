import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { PrismaService } from '../prisma/prisma.service';

export interface GoogleProfile {
  sub: string;
  email?: string;
  name?: string;
}

export const GOOGLE_CLIENT_KEY = 'googleClientId';

/**
 * التحقق من توكن "الدخول بجوجل" اللي التطبيق بيبعته.
 * رقم تعريف عميل الويب (OAuth Web client) من Google Cloud / Firebase: مش سري.
 * المدير بيحطه من صفحة الإعدادات في اللوحة، أو في GOOGLE_CLIENT_ID على السيرفر.
 */
@Injectable()
export class GoogleVerifier {
  constructor(private prisma: PrismaService) {}
  private client = new OAuth2Client();
  private cached: { ids: string[]; at: number } | null = null;

  invalidate() {
    this.cached = null;
  }

  async clientIds(): Promise<string[]> {
    if (this.cached && Date.now() - this.cached.at < 60_000) return this.cached.ids;
    const row = await this.prisma.appSetting.findUnique({ where: { key: GOOGLE_CLIENT_KEY } });
    const raw = [row?.value, process.env.GOOGLE_CLIENT_ID].filter(Boolean).join(',');
    const ids = [...new Set(raw.split(',').map((s) => s.trim()).filter(Boolean))];
    this.cached = { ids, at: Date.now() };
    return ids;
  }

  async verify(idToken: string): Promise<GoogleProfile> {
    const audience = await this.clientIds();
    if (!audience.length) throw new BadRequestException('الدخول بحساب جوجل مش متفعّل لسه');
    try {
      const ticket = await this.client.verifyIdToken({ idToken, audience });
      const p = ticket.getPayload();
      if (!p?.sub) throw new Error('no sub');
      return { sub: p.sub, email: p.email_verified ? p.email : undefined, name: p.name };
    } catch {
      throw new UnauthorizedException('تعذّر التحقق من حساب جوجل، حاول تاني');
    }
  }
}
