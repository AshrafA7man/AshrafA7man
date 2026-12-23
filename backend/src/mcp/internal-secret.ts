import { randomBytes } from 'crypto';

/**
 * ترويسة سرية (قيمة عشوائية لكل تشغيل) بتتحط على النداءات الداخلية من الـ MCP
 * للـ API، عشان الـ throttler العام ميعدّش النداءات الداخلية. المهاجم ميقدرش
 * يزوّرها لأن القيمة عشوائية ومش بتظهر لبرّه.
 */
export const INTERNAL_HEADER = 'x-internal-mcp';
export const INTERNAL_SECRET = randomBytes(24).toString('hex');
