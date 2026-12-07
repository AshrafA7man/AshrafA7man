// الجلسة في كوكي httpOnly من السيرفر (مش في localStorage)، فأي سكريبت في الصفحة ميقدرش يوصلها.
// شيل التوكن القديم لو كان متخزن من نسخة قبل كده.
try { localStorage.removeItem('admin_token'); } catch { /* ignore */ }

/** عنوان الـ API: نفس الدومين افتراضياً، أو VITE_API_URL لو اللوحة مستضافة لوحدها */
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let onUnauthorized: () => void = () => {};
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; query?: Record<string, unknown> } = {}): Promise<T> {
  const url = new URL(`${BASE}/api${path}`, window.location.origin);
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  // X-Client: السيرفر يحط الجلسة في كوكي — X-Requested-With: حماية CSRF
  const headers: Record<string, string> = { 'X-Client': 'admin-web', 'X-Requested-With': 'wecan-admin' };
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) body = opts.body;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(url, { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body, credentials: BASE ? 'include' : 'same-origin' });
  } catch {
    throw new ApiError(0, 'تعذّر الاتصال بالسيرفر');
  }
  if (res.status === 401 && path !== '/auth/login') onUnauthorized();
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message[0] : data?.message;
    throw new ApiError(res.status, msg || 'حدث خطأ غير متوقع');
  }
  return data as T;
}

export async function uploadImage(file: File): Promise<string> {
  const fd = new FormData();
  fd.append('file', file);
  const r = await api<{ url: string }>('/uploads', { body: fd });
  return r.url;
}

/** رابط كامل للصور المرفوعة */
export const fileUrl = (u?: string | null) => (u ? (u.startsWith('http') ? u : `${BASE}${u}`) : '');
