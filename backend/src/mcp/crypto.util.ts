import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

/** مفتاح الـ MCP مشتق من JWT_SECRET عشان يبقى منفصل عن توكن التطبيق */
function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET غير محدد');
  return s;
}

export const b64url = (b: Buffer): string =>
  b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const b64urlJson = (o: unknown): string => b64url(Buffer.from(JSON.stringify(o), 'utf8'));

export function b64urlDecodeJson<T = any>(s: string): T {
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
  const json = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64').toString('utf8');
  return JSON.parse(json) as T;
}

export const sha256 = (s: string): string => b64url(createHash('sha256').update(s).digest());

export const randomToken = (bytes = 32): string => b64url(randomBytes(bytes));

/** مقارنة ثابتة الزمن (ضد هجمات التوقيت) */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

function hmac(domain: string, data: string): string {
  return b64url(createHmac('sha256', `${secret()}:${domain}`).update(data).digest());
}

/**
 * توقيع حمولة موقّعة (HMAC) بصلاحية زمنية. تُستخدم لحالة تسجيل الدخول (CSRF)
 * من غير كوكي: المهاجم ميقدرش يزوّرها لأن المفتاح سري.
 */
export function signPayload(domain: string, payload: Record<string, unknown>, ttlSec: number): string {
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec };
  const data = b64urlJson(body);
  return `${data}.${hmac(domain, data)}`;
}

export function verifyPayload<T = any>(domain: string, token: string): T | null {
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!safeEqual(sig, hmac(domain, data))) return null;
  let body: any;
  try {
    body = b64urlDecodeJson(data);
  } catch {
    return null;
  }
  if (typeof body?.exp !== 'number' || body.exp < Math.floor(Date.now() / 1000)) return null;
  return body as T;
}

// ===== JWT (HS256) موقّع يدوياً - متوافق مع passport-jwt للتوكن الداخلي =====

export interface JwtClaims {
  sub: number;
  role?: string;
  name?: string;
  /** نسخة الجلسة - تغيير كلمة السر بيبطّل التوكن */
  v?: number;
  /** نوع التوكن: mcp لتوكن وصول الـ MCP، غير موجود لتوكن التطبيق الداخلي */
  typ?: string;
  aud?: string;
  scope?: string;
  jti?: string;
  iat?: number;
  exp?: number;
}

export function signJwt(claims: JwtClaims, expiresInSec: number): string {
  const header = b64urlJson({ alg: 'HS256', typ: 'JWT' });
  const now = Math.floor(Date.now() / 1000);
  const payload = b64urlJson({ ...claims, iat: now, exp: now + expiresInSec });
  const signing = `${header}.${payload}`;
  const sig = b64url(createHmac('sha256', secret()).update(signing).digest());
  return `${signing}.${sig}`;
}

export function verifyJwt(token: string): JwtClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, sig] = parts;
  const expected = b64url(createHmac('sha256', secret()).update(`${h}.${p}`).digest());
  if (!safeEqual(sig, expected)) return null;
  let claims: JwtClaims;
  try {
    claims = b64urlDecodeJson<JwtClaims>(p);
  } catch {
    return null;
  }
  if (typeof claims.exp !== 'number' || claims.exp < Math.floor(Date.now() / 1000)) return null;
  return claims;
}
