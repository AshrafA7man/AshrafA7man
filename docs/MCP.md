# خادم الـ MCP (ربط Claude بنظام الصيانة)

النظام بيوفّر **MCP server عن بُعد** مدمج مع الـ backend، محمي بـ **OAuth 2.1 + PKCE**
وصفحة تسجيل دخول آمنة. أي أداة (زي Claude) تقدر تتوصّل بالنظام وتشتغل **بصلاحيات
الحساب اللي سجّل دخوله بس** — مفيش أي تخطّي للصلاحيات، لأن كل أداة بتمرّ على نفس
الـ API والحماية الموجودة.

## الربط في Claude

1. من Claude: **Settings → Connectors → Add custom connector**.
2. حطّ رابط الخادم:
   ```
   https://maintenance.wecanegypt.cloud/api/mcp
   ```
3. Claude هيفتح صفحة تسجيل الدخول تلقائياً — سجّل بالإيميل/التليفون وكلمة السر
   بتاعة حسابك في النظام (إدارة / مدير فنيين / فني / عميل).
4. بعد الدخول هيتربط، وكل الأدوات هتبقى متاحة حسب دورك.

## الأمان

- **OAuth 2.1 + PKCE (S256)** إجباري، مع Dynamic Client Registration.
- صفحة الدخول **من غير أي جافاسكريبت** (`Content-Security-Policy: default-src 'none'`)
  وبحالة موقّعة (HMAC) تمنع التزوير (CSRF) من غير كوكي.
- نفس حماية الدخول العادية: تشفير bcrypt + قفل المحاولات المتكررة (brute-force) + حد
  عام لعدد الطلبات.
- **access token** قصير العمر (ساعة) على هيئة JWT، و**refresh token** مجزّأ في قاعدة
  البيانات مع تدوير عند كل استخدام.
- أكواد التفويض صالحة **مرة واحدة** ولثوانٍ معدودة، ومربوطة بالـ redirect_uri بالظبط.
- **تغيير كلمة السر بيبطّل كل توكنات الـ MCP فوراً** (sessionVersion).
- توكن الـ MCP **مينفعش يُستخدم على الـ API العادي**، والعكس.

## الأدوات المتاحة

كل ميزات النظام مغطّاة (قراءة + كتابة)، وكل أداة محكومة بدور الحساب:

- **whoami** — بيانات حسابك ودورك.
- **البلاغات**: `ticket_list` / `ticket_get` / `ticket_create` / `ticket_quick_create` /
  `ticket_assign` / `ticket_route` / `ticket_action` (بدء/إنهاء/تأكيد/إعادة فتح/غلق/إلغاء) /
  `ticket_add_note` / `ticket_update`.
- **العملاء**: `customer_list` / `customer_get` / `customer_create` / `customer_update`.
- **الفنيين ومديري الفنيين**: `technician_list` / `technician_get` / `technician_create` /
  `technician_update`.
- **الماكينات**: `machine_list` / `machine_get` / `machine_create_admin` / `machine_update` /
  `machine_approve` / `machine_reject` / `machine_readings` / `machine_add_reading` /
  وكتالوج الموديلات `machine_model_*`.
- **المخزن**: `item_list` / `item_get` / `item_create` / `item_update` / `item_adjust_stock` /
  `item_movements`.
- **العهدة**: `custody_me` / `custody_summary` / `custody_technician` / `custody_movements` /
  `custody_issue` / `custody_return` / `custody_purchase`.
- **الفواتير**: `invoice_list` / `invoice_get` / `invoice_create_service` / `invoice_pay` /
  `invoice_cancel`.
- **النقدية**: `cash_me` / `cash_technicians` / `cash_technician` / `cash_movements` /
  `cash_receive` / `cash_expense` / `cash_handover`.
- **الصيانة الداخلية (الورشة)**: `workshop_list` / `workshop_get` / `workshop_create_admin` /
  `workshop_action` / `workshop_add_note` / `workshop_invoice`.
- **نقاط الاستلام**: `location_list` / `location_create`.
- **مخازن مديري الفنيين**: `supstock_summary` / `supstock_balances` / `supstock_movements` /
  `supstock_from_main` / `supstock_to_main` / `supstock_adjust`.
- **الخريطة**: `map_technicians` / `map_sites` / `map_trail` / `map_set_tracking`.
- **التقارير**: `dashboard_stats` / `report_technicians` / `report_finance` / `report_tickets` /
  `stock_value`.
- **الإشعارات**: `notifications_list` / `notification_send` / `notification_team`.

## اكتشاف الخادم (للمطوّرين)

- `GET /.well-known/oauth-authorization-server` — بيانات خادم التفويض.
- `GET /.well-known/oauth-protected-resource` — بيانات المورد المحمي.
- `POST /api/oauth/register` — تسجيل عميل (DCR).
- `GET|POST /api/oauth/authorize` — صفحة الدخول وإصدار الكود.
- `POST /api/oauth/token` — استبدال الكود/التجديد بتوكن.
- `POST /api/mcp` — نقطة الـ MCP (JSON-RPC، تحتاج `Authorization: Bearer`).

مفيش متغيرات بيئة جديدة مطلوبة — الخادم بيستخدم `JWT_SECRET` الموجود، وبيبني روابطه
من دومين الطلب تلقائياً.
