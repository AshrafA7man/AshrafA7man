import { INTERNAL_HEADER, INTERNAL_SECRET } from './internal-secret';

export interface ApiResult {
  ok: boolean;
  status: number;
  data: any;
}

/**
 * نداء الـ API الداخلي (نفس السيرفر) بتوكن المستخدم. كده أدوات الـ MCP بتمرّ
 * بكل الحماية والصلاحيات الموجودة بالظبط - مستحيل تتخطى أي تحقق.
 */
export async function callApi(opts: {
  token: string;
  method: string;
  path: string;
  query?: Record<string, unknown>;
  body?: unknown;
}): Promise<ApiResult> {
  const port = process.env.PORT || '3000';
  const url = new URL(`http://127.0.0.1:${port}/api${opts.path}`);
  if (opts.query) {
    for (const [k, v] of Object.entries(opts.query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
  }
  const headers: Record<string, string> = {
    authorization: `Bearer ${opts.token}`,
    accept: 'application/json',
    [INTERNAL_HEADER]: INTERNAL_SECRET,
  };
  const hasBody = opts.body !== undefined && opts.method !== 'GET';
  if (hasBody) headers['content-type'] = 'application/json';
  let res: globalThis.Response;
  try {
    res = await fetch(url, {
      method: opts.method,
      headers,
      body: hasBody ? JSON.stringify(opts.body) : undefined,
    });
  } catch (e: any) {
    return { ok: false, status: 0, data: { message: `تعذّر الاتصال بالـ API: ${e?.message || e}` } };
  }
  const text = await res.text();
  let data: any = text;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      /* نص عادي */
    }
  }
  return { ok: res.ok, status: res.status, data };
}
