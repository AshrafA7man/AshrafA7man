import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * حماية من تخمين كلمة السر: بنعدّ المحاولات الغلط بس.
 * - 5 محاولات غلط على نفس الحساب في 15 دقيقة = الحساب يتقفل مؤقتاً للدخول
 * - 10 محاولات غلط من نفس الـ IP في 15 دقيقة (أعلى شوية عشان مكتب فيه كذا حد على نفس النت)
 * الدخول الصح بيصفّر عدّاد الحساب.
 */
const WINDOW_MS = 15 * 60 * 1000;
export const LIMITS = { account: 5, ip: 10 };

type Entry = { count: number; first: number };

export class LoginLimiter {
  private hits = new Map<string, Entry>();

  private get(key: string, now: number) {
    const e = this.hits.get(key);
    if (!e || now - e.first > WINDOW_MS) return null;
    return e;
  }

  /** بيرمي 429 لو الحساب أو الـ IP متقفلين */
  check(ip: string, account: string, now = Date.now()) {
    for (const [key, limit] of [[`ip:${ip}`, LIMITS.ip], [`acc:${account}`, LIMITS.account]] as const) {
      const e = this.get(key, now);
      if (e && e.count >= limit) {
        const mins = Math.max(1, Math.ceil((e.first + WINDOW_MS - now) / 60000));
        throw new HttpException(`محاولات دخول غلط كتير. جرّب تاني بعد ${mins} دقيقة`, HttpStatus.TOO_MANY_REQUESTS);
      }
    }
  }

  fail(ip: string, account: string, now = Date.now()) {
    for (const key of [`ip:${ip}`, `acc:${account}`]) {
      const e = this.get(key, now);
      this.hits.set(key, e ? { ...e, count: e.count + 1 } : { count: 1, first: now });
    }
    if (this.hits.size > 50_000) this.prune(now);
  }

  success(account: string) {
    this.hits.delete(`acc:${account}`);
  }

  private prune(now: number) {
    for (const [k, e] of this.hits) if (now - e.first > WINDOW_MS) this.hits.delete(k);
  }
}
