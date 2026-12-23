import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { LoginLimiter } from '../auth/login-limiter';
import { normalizePhone } from '../common/phone';
import { PrismaService } from '../prisma/prisma.service';
import { JwtClaims, randomToken, safeEqual, sha256, signJwt, verifyJwt } from './crypto.util';

/** الصلاحية الوحيدة: استخدام أدوات النظام بصلاحية الحساب نفسه */
export const MCP_SCOPE = 'wecan.mcp';
const CODE_TTL_SEC = 60;
const ACCESS_TTL_SEC = 60 * 60; // ساعة
const REFRESH_TTL_SEC = 60 * 24 * 3600; // 60 يوم
const INTERNAL_TTL_SEC = 120; // توكن داخلي قصير جداً لنداء الـ API

export interface McpUser {
  id: number;
  role: Role;
  name: string;
  sessionVersion: number;
}

@Injectable()
export class OAuthService {
  constructor(private prisma: PrismaService) {}

  private limiter = new LoginLimiter();

  // ---- عملاء OAuth (تسجيل تلقائي) ----

  async registerClient(name: string | undefined, redirectUris: string[]) {
    const clean = [...new Set(redirectUris.map((u) => u.trim()).filter(Boolean))];
    if (!clean.length) throw new BadRequestException('redirect_uris مطلوب');
    for (const u of clean) this.assertValidRedirect(u);
    if (clean.length > 10) throw new BadRequestException('redirect_uris كتير');
    const id = `mcp_${randomToken(18)}`;
    await this.prisma.oAuthClient.create({ data: { id, name: name?.slice(0, 200) || null, redirectUris: clean } });
    return { client_id: id, redirect_uris: clean, token_endpoint_auth_method: 'none' as const };
  }

  getClient(id: string) {
    return this.prisma.oAuthClient.findUnique({ where: { id } });
  }

  /** redirect_uri لازم يكون https (أو localhost للتطوير) - ضد إعادة التوجيه المفتوح */
  assertValidRedirect(uri: string) {
    let u: URL;
    try {
      u = new URL(uri);
    } catch {
      throw new BadRequestException('redirect_uri غير صحيح');
    }
    const localhost = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol === 'https:' || (u.protocol === 'http:' && localhost)) return;
    throw new BadRequestException('redirect_uri لازم يكون https');
  }

  // ---- التحقق من بيانات الدخول (نفس أمان تسجيل دخول التطبيق) ----

  async verifyCredentials(identifier: string, password: string, ip: string): Promise<McpUser> {
    const id = (identifier || '').trim();
    const account = id.includes('@') ? id.toLowerCase() : normalizePhone(id);
    this.limiter.check(ip, account);
    const user = id.includes('@')
      ? await this.prisma.user.findUnique({ where: { email: account } })
      : await this.prisma.user.findUnique({ where: { phone: account } });
    if (!user || !user.passwordHash || !(await bcrypt.compare(password || '', user.passwordHash))) {
      this.limiter.fail(ip, account);
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }
    this.limiter.success(account);
    if (!user.active || user.deletedAt) throw new UnauthorizedException('الحساب موقوف، تواصل مع الإدارة');
    return { id: user.id, role: user.role, name: user.name, sessionVersion: user.sessionVersion };
  }

  async loadActiveUser(id: number): Promise<McpUser | null> {
    const u = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, name: true, active: true, deletedAt: true, sessionVersion: true },
    });
    if (!u || !u.active || u.deletedAt) return null;
    return { id: u.id, role: u.role, name: u.name, sessionVersion: u.sessionVersion };
  }

  // ---- كود التفويض ----

  async issueCode(d: { clientId: string; userId: number; redirectUri: string; codeChallenge: string; scope: string }) {
    const code = randomToken(32);
    await this.prisma.oAuthCode.create({
      data: {
        id: randomUUID(),
        codeHash: sha256(code),
        clientId: d.clientId,
        userId: d.userId,
        redirectUri: d.redirectUri,
        codeChallenge: d.codeChallenge,
        scope: d.scope,
        expiresAt: new Date(Date.now() + CODE_TTL_SEC * 1000),
      },
    });
    return code;
  }

  /** استبدال الكود بتوكن - مع تحقق PKCE وصلاحية مرة واحدة */
  async exchangeCode(d: { code: string; clientId: string; redirectUri: string; codeVerifier: string }) {
    const row = await this.prisma.oAuthCode.findUnique({ where: { codeHash: sha256(d.code) } });
    if (!row || row.used || row.expiresAt < new Date()) throw new BadRequestException('كود التفويض غير صالح أو منتهي');
    if (row.clientId !== d.clientId) throw new BadRequestException('العميل غير مطابق');
    if (row.redirectUri !== d.redirectUri) throw new BadRequestException('redirect_uri غير مطابق');
    // PKCE S256: sha256(code_verifier) == code_challenge
    if (!d.codeVerifier || !safeEqual(sha256(d.codeVerifier), row.codeChallenge)) {
      throw new BadRequestException('فشل التحقق من PKCE');
    }
    // صلاحية مرة واحدة فقط (ذرّي)
    const claimed = await this.prisma.oAuthCode.updateMany({ where: { id: row.id, used: false }, data: { used: true } });
    if (claimed.count === 0) throw new BadRequestException('كود التفويض اتستخدم قبل كده');
    const user = await this.loadActiveUser(row.userId);
    if (!user) throw new UnauthorizedException('الحساب غير متاح');
    return this.issueTokens(user, row.clientId, row.scope || MCP_SCOPE);
  }

  // ---- توكن التجديد (refresh) مع تدوير ----

  async refresh(d: { refreshToken: string; clientId: string }) {
    const row = await this.prisma.oAuthRefreshToken.findUnique({ where: { tokenHash: sha256(d.refreshToken) } });
    if (!row || row.revoked || row.expiresAt < new Date()) throw new BadRequestException('توكن التجديد غير صالح');
    if (row.clientId !== d.clientId) throw new BadRequestException('العميل غير مطابق');
    // تدوير: إبطال القديم (ذرّي) قبل إصدار الجديد
    const used = await this.prisma.oAuthRefreshToken.updateMany({ where: { id: row.id, revoked: false }, data: { revoked: true } });
    if (used.count === 0) throw new BadRequestException('توكن التجديد اتستخدم قبل كده');
    const user = await this.loadActiveUser(row.userId);
    if (!user) throw new UnauthorizedException('الحساب غير متاح');
    return this.issueTokens(user, row.clientId, row.scope || MCP_SCOPE);
  }

  private async issueTokens(user: McpUser, clientId: string, scope: string) {
    const access = signJwt(
      { sub: user.id, role: user.role, name: user.name, v: user.sessionVersion, typ: 'mcp', aud: 'mcp', jti: randomToken(8), scope },
      ACCESS_TTL_SEC,
    );
    const refresh = randomToken(32);
    await this.prisma.oAuthRefreshToken.create({
      data: {
        id: randomUUID(),
        tokenHash: sha256(refresh),
        clientId,
        userId: user.id,
        scope,
        expiresAt: new Date(Date.now() + REFRESH_TTL_SEC * 1000),
      },
    });
    return { access_token: access, refresh_token: refresh, token_type: 'Bearer', expires_in: ACCESS_TTL_SEC, scope };
  }

  // ---- توكنات للاستخدام الداخلي / حارس الـ MCP ----

  /** يتحقق من توكن وصول الـ MCP ويرجّع المستخدم (مع التأكد إن الحساب لسه شغال) */
  async verifyAccessToken(token: string): Promise<McpUser | null> {
    const claims = verifyJwt(token);
    if (!claims || claims.typ !== 'mcp' || claims.aud !== 'mcp' || !claims.sub) return null;
    const user = await this.loadActiveUser(claims.sub);
    if (!user) return null;
    // تغيير كلمة السر بيبطّل التوكن
    if ((claims.v ?? -1) !== user.sessionVersion) return null;
    return user;
  }

  /** توكن تطبيق داخلي قصير جداً لنداء الـ API بصلاحية نفس المستخدم */
  mintInternalToken(user: McpUser): string {
    const claims: JwtClaims = { sub: user.id, role: user.role, name: user.name, v: user.sessionVersion };
    return signJwt(claims, INTERNAL_TTL_SEC);
  }
}
