import { Body, Controller, Get, Post, Query, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Public } from '../common/auth.decorators';
import { signPayload, verifyPayload } from './crypto.util';
import { renderLoginPage } from './login-page';
import { MCP_SCOPE, OAuthService } from './oauth.service';

const LOGIN_STATE_TTL = 600; // 10 دقائق لإكمال تسجيل الدخول

function baseUrl(req: Request): string {
  // وراء nginx: نحترم X-Forwarded-Proto عشان الروابط تطلع https مش http
  const fwd = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const proto = fwd || req.protocol;
  return `${proto}://${req.get('host')}`;
}

/** مسار إرسال فورم الدخول - نسبي عشان يبقى نفس الأصل والـ scheme دايماً (CSP form-action 'self') */
const AUTHORIZE_PATH = '/api/oauth/authorize';

function clientIp(req: Request): string {
  return req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
}

interface LoginState {
  cid: string; // client_id
  ru: string; // redirect_uri
  cc: string; // code_challenge
  scope: string;
  st?: string; // client state
}

@Public()
@Controller()
export class OAuthController {
  constructor(private oauth: OAuthService) {}

  // ---- اكتشاف الخوادم (RFC 8414 / 9728) - على الجذر بدون بادئة /api ----

  @Get('.well-known/oauth-authorization-server')
  asMetadata(@Req() req: Request) {
    const base = baseUrl(req);
    return {
      issuer: base,
      authorization_endpoint: `${base}/api/oauth/authorize`,
      token_endpoint: `${base}/api/oauth/token`,
      registration_endpoint: `${base}/api/oauth/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: [MCP_SCOPE],
    };
  }

  @Get('.well-known/oauth-protected-resource')
  prMetadata(@Req() req: Request) {
    const base = baseUrl(req);
    return {
      resource: `${base}/api/mcp`,
      authorization_servers: [base],
      scopes_supported: [MCP_SCOPE],
      bearer_methods_supported: ['header'],
    };
  }

  // بعض العملاء بيطلبوا النسخة المرفقة بمسار المورد
  @Get('.well-known/oauth-protected-resource/*')
  prMetadataPath(@Req() req: Request) {
    return this.prMetadata(req);
  }

  // ---- تسجيل العميل تلقائياً (RFC 7591) ----

  @Throttle({ default: { limit: 15, ttl: 600_000 } })
  @Post('oauth/register')
  async register(@Body() body: any, @Res() res: Response) {
    const redirectUris: string[] = Array.isArray(body?.redirect_uris) ? body.redirect_uris : [];
    const result = await this.oauth.registerClient(body?.client_name, redirectUris);
    res.status(201).json({
      client_id: result.client_id,
      redirect_uris: result.redirect_uris,
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      client_name: body?.client_name,
    });
  }

  // ---- تفويض: عرض صفحة الدخول ----

  @Get('oauth/authorize')
  async authorize(@Query() q: any, @Req() req: Request, @Res() res: Response) {
    const client = q.client_id ? await this.oauth.getClient(q.client_id) : null;
    const redirectUri = typeof q.redirect_uri === 'string' ? q.redirect_uri : '';
    // تحقق العميل و redirect_uri أولاً - لو غلط منعرضش صفحة ولا نعيد توجيه (ضد إساءة الاستخدام)
    if (!client || !redirectUri || !client.redirectUris.includes(redirectUri)) {
      return res.status(400).type('html').send(errorPage('طلب تفويض غير صالح: العميل أو redirect_uri غير مسجّل.'));
    }
    // بعد التأكد من redirect_uri، أخطاء البارامترات بترجع للعميل عبر redirect
    const back = (error: string, desc: string) => {
      const u = new URL(redirectUri);
      u.searchParams.set('error', error);
      u.searchParams.set('error_description', desc);
      if (q.state) u.searchParams.set('state', q.state);
      return res.redirect(302, u.toString());
    };
    if (q.response_type !== 'code') return back('unsupported_response_type', 'response_type لازم يكون code');
    if (!q.code_challenge || q.code_challenge_method !== 'S256') {
      return back('invalid_request', 'PKCE (S256) مطلوب');
    }
    const scope = typeof q.scope === 'string' && q.scope.trim() ? q.scope.trim() : MCP_SCOPE;
    const state = signPayload(
      'login',
      { cid: client.id, ru: redirectUri, cc: q.code_challenge, scope, st: q.state } as unknown as Record<string, unknown>,
      LOGIN_STATE_TTL,
    );
    res.type('html');
    setLoginCsp(res, redirectUri);
    res.send(renderLoginPage({ action: AUTHORIZE_PATH, state, clientName: client.name || 'تطبيق خارجي' }));
  }

  // ---- تفويض: استقبال بيانات الدخول وإصدار الكود ----

  @Throttle({ default: { limit: 25, ttl: 600_000 } })
  @Post('oauth/authorize')
  async authorizeSubmit(@Body() body: any, @Req() req: Request, @Res() res: Response) {
    const st = verifyPayload<LoginState>('login', body?.login_state || '');
    if (!st) {
      return res.status(400).type('html').send(errorPage('انتهت صلاحية صفحة الدخول، ابدأ الربط من جديد.'));
    }
    const rerender = (error: string) => {
      setLoginCsp(res, st.ru);
      res.status(401).type('html').send(
        renderLoginPage({
          action: AUTHORIZE_PATH,
          state: body.login_state,
          clientName: 'تطبيق خارجي',
          error,
          identifier: typeof body?.identifier === 'string' ? body.identifier : '',
        }),
      );
    };
    let user;
    try {
      user = await this.oauth.verifyCredentials(body?.identifier || '', body?.password || '', clientIp(req));
    } catch (e: any) {
      return rerender(e?.response?.message || e?.message || 'بيانات الدخول غير صحيحة');
    }
    const code = await this.oauth.issueCode({
      clientId: st.cid,
      userId: user.id,
      redirectUri: st.ru,
      codeChallenge: st.cc,
      scope: st.scope,
    });
    const u = new URL(st.ru);
    u.searchParams.set('code', code);
    if (st.st) u.searchParams.set('state', st.st);
    res.redirect(302, u.toString());
  }

  // ---- استبدال الكود/التجديد بتوكن ----

  @Throttle({ default: { limit: 60, ttl: 600_000 } })
  @Post('oauth/token')
  async token(@Body() body: any, @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    try {
      if (body?.grant_type === 'authorization_code') {
        const out = await this.oauth.exchangeCode({
          code: body.code,
          clientId: body.client_id,
          redirectUri: body.redirect_uri,
          codeVerifier: body.code_verifier,
        });
        return res.json(out);
      }
      if (body?.grant_type === 'refresh_token') {
        const out = await this.oauth.refresh({ refreshToken: body.refresh_token, clientId: body.client_id });
        return res.json(out);
      }
      return res.status(400).json({ error: 'unsupported_grant_type' });
    } catch (e: any) {
      const msg = e?.response?.message || e?.message || 'invalid_grant';
      return res.status(400).json({ error: 'invalid_grant', error_description: msg });
    }
  }
}

/**
 * CSP صارم لصفحة الدخول: ممنوع أي جافاسكريبت.
 * form-action لازم يسمح بأصل الـ redirect بتاع العميل، لأن المتصفح بيطبّق
 * form-action على إعادة التوجيه اللي بتحصل بعد نجاح الدخول (302 لـ claude.ai).
 */
function setLoginCsp(res: Response, redirectUri?: string) {
  let formAction = "'self'";
  if (redirectUri) {
    try {
      formAction += ' ' + new URL(redirectUri).origin;
    } catch {
      /* تجاهل */
    }
  }
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'none'; style-src 'unsafe-inline'; form-action ${formAction}; base-uri 'none'; frame-ancestors 'none'`,
  );
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function errorPage(msg: string): string {
  const safe = msg.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c] as string));
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>خطأ</title>
<style>body{font-family:system-ui,Tahoma,sans-serif;background:#f1f5f9;color:#0f172a;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:16px}
.b{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:24px;max-width:360px;text-align:center}</style>
</head><body><div class="b"><h2>تعذّر إكمال الطلب</h2><p>${safe}</p></div></body></html>`;
}
