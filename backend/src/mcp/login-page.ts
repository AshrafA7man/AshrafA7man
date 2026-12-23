function esc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * صفحة تسجيل الدخول للـ MCP (OAuth). من غير أي جافاسكريبت (script-src 'none')،
 * وبتبعت حالة موقّعة (login_state) تمنع التزوير (CSRF) من غير كوكي.
 */
export function renderLoginPage(o: {
  action: string;
  state: string;
  clientName: string;
  error?: string;
  identifier?: string;
}): string {
  const err = o.error
    ? `<div class="err" role="alert">${esc(o.error)}</div>`
    : '';
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>تسجيل الدخول — wecan</title>
<style>
  :root { --brand:#0b5fff; --ink:#0f172a; --mute:#64748b; --line:#e2e8f0; --bg:#f1f5f9; --danger:#dc2626; }
  * { box-sizing:border-box; }
  body { margin:0; font-family: system-ui,-apple-system,"Segoe UI",Tahoma,Arial,sans-serif; background:var(--bg); color:var(--ink); display:flex; min-height:100vh; align-items:center; justify-content:center; padding:16px; }
  .card { background:#fff; width:100%; max-width:380px; border:1px solid var(--line); border-radius:16px; padding:28px 24px; box-shadow:0 10px 30px rgba(15,23,42,.06); }
  .logo { font-weight:800; font-size:22px; letter-spacing:-.5px; }
  .logo span { color:var(--brand); }
  h1 { font-size:17px; margin:14px 0 2px; }
  p.sub { color:var(--mute); font-size:13px; margin:0 0 18px; line-height:1.6; }
  label { display:block; font-size:13px; font-weight:600; margin:12px 0 6px; }
  input { width:100%; padding:11px 12px; border:1px solid var(--line); border-radius:10px; font-size:15px; font-family:inherit; }
  input:focus { outline:2px solid var(--brand); border-color:var(--brand); }
  button { width:100%; margin-top:20px; padding:12px; background:var(--brand); color:#fff; border:0; border-radius:10px; font-size:15px; font-weight:700; cursor:pointer; font-family:inherit; }
  button:hover { background:#0a52db; }
  .err { background:#fef2f2; color:var(--danger); border:1px solid #fecaca; border-radius:10px; padding:10px 12px; font-size:13px; margin-bottom:14px; }
  .foot { color:var(--mute); font-size:12px; margin-top:16px; line-height:1.7; text-align:center; }
  .cx { background:#f8fafc; border:1px solid var(--line); border-radius:10px; padding:10px 12px; font-size:12.5px; color:var(--mute); margin-bottom:16px; }
  .cx b { color:var(--ink); }
</style>
</head>
<body>
  <main class="card">
    <div class="logo">we<span>can</span></div>
    <h1>تسجيل الدخول</h1>
    <p class="sub">سجّل دخولك بحساب النظام عشان تربط <b>${esc(o.clientName)}</b> بأدوات الصيانة. الربط هيشتغل بصلاحياتك إنت بس.</p>
    ${err}
    <form method="post" action="${esc(o.action)}" autocomplete="on">
      <input type="hidden" name="login_state" value="${esc(o.state)}">
      <label for="identifier">الإيميل أو رقم التليفون</label>
      <input id="identifier" name="identifier" type="text" inputmode="email" required autofocus value="${esc(o.identifier || '')}">
      <label for="password">كلمة السر</label>
      <input id="password" name="password" type="password" required autocomplete="current-password">
      <button type="submit">تسجيل الدخول والموافقة</button>
    </form>
    <div class="foot">اتصال آمن • الدخول محمي ضد المحاولات المتكررة</div>
  </main>
</body>
</html>`;
}
