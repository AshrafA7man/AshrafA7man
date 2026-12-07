import type { Request, Response } from 'express';

/** كوكي جلسة لوحة الإدارة: httpOnly عشان أي سكريبت في الصفحة ميقدرش يقراها */
export const SESSION_COOKIE = 'wecan_session';
/** هيدر لازم يتبعت مع أي تعديل بالكوكي (مينفعش يتبعت من موقع تاني من غير إذن CORS) */
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'wecan-admin';

export function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function isHttps(req: Request) {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function maxAgeMs() {
  const v = process.env.JWT_EXPIRES_IN || '30d';
  const m = /^(\d+)([smhd]?)$/.exec(v);
  if (!m) return 30 * 86400000;
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000, '': 1000 }[m[2] as 's' | 'm' | 'h' | 'd' | ''];
  return Number(m[1]) * mult;
}

export function setSessionCookie(req: Request, res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isHttps(req),
    sameSite: 'strict',
    path: '/',
    maxAge: maxAgeMs(),
  });
}

export function clearSessionCookie(req: Request, res: Response) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: isHttps(req), sameSite: 'strict', path: '/' });
}
