# الرفع على Hostinger

فيه نوعين من الاستضافة عند Hostinger. اتأكد من نوعك من **hPanel**:
- **VPS** (قسم VPS في القائمة، وليه IP وزرار Manage): الطريقة أ ✅ الأفضل.
- **Web Hosting / Business** (تحت Websites): الطريقة ب.

---

## الطريقة أ: Hostinger VPS (كل حاجة أوتوماتيك)

بتشغّل: قاعدة البيانات، والسيرفر ولوحة الإدارة، وHTTPS تلقائي، وتحديث تلقائي من GitHub كل 5 دقائق، ونسخة احتياطية يومية من قاعدة البيانات.

### 1. جهّز الـ VPS
1. hPanel ← **VPS** ← **Manage**.
2. لو لسه مختارتش نظام: **OS & Panel** ← **Operating System** ← **Ubuntu 24.04** (أو **Ubuntu 24.04 with Docker** لو موجود).
3. حدّد **Root password** وخلّيه معاك.
4. خد **عنوان الـ IP** من صفحة الـ VPS.

### 2. اربط الدومين (لو عندك دومين)
1. hPanel ← **Domains** ← دومينك ← **DNS / Nameservers**.
2. ضيف سجل **A**:
   - **Name:** `maintenance` (أو `@` للدومين نفسه)
   - **Points to:** عنوان الـ IP بتاع الـ VPS
3. الرابط هيبقى مثلاً `maintenance.yourcompany.com`. التفعيل بياخد من دقائق لساعات.

السيستم شغال على https://maintenance.wecanegypt.cloud . لتغيير الدومين بعدين: `sudo bash deploy/hostinger/change-domain.sh الدومين-الجديد`

مفيش دومين؟ الـ VPS ليه اسم جاهز من Hostinger (زي `srv123456.hstgr.cloud`) تقدر تستخدمه بدل الدومين.

### 3. شغّل السكريبت
1. افتح الـ Terminal: من صفحة الـ VPS ← **Browser terminal**، أو من الكمبيوتر: `ssh root@IP_السيرفر`.
2. الصق الأمر ده:
```
curl -fsSL https://raw.githubusercontent.com/AshrafA7man/AshrafA7man/claude/maintenance-rental-system-4qeugb/deploy/hostinger/install.sh -o install.sh && sudo bash install.sh
```
3. هيسألك: **الدومين**، و**إيميل المدير**، و**كلمة سر المدير**، و**البيانات التجريبية** (اكتب `y` للتجربة).
4. استنى كام دقيقة، وفي الآخر هيطبعلك الروابط.

لو السيرفر عليه **nginx** شغال أصلاً (البورتين 80 و443 مستخدمين)، السكريبت بيضيف للـ nginx إعدادات الدومين بتاعنا بس (`/etc/nginx/sites-available/wecan.conf`) ويعمل شهادة HTTPS بـ certbot، من غير ما يلمس أي موقع تاني عليه.

### 4. جرّب
- افتح `https://الدومين` وادخل لوحة الإدارة.
- في التطبيقات: **إعدادات السيرفر** ← `https://الدومين`.
- عشان التطبيقات تتبني بالرابط ده على طول: GitHub ← Settings ← Secrets and variables ← Actions ← Variables ← `API_URL` = `https://الدومين`، وبعدين شغّل **Build Android APKs** من تبويب Actions.

### أوامر مفيدة
```
cd /opt/wecan
docker compose ps                # حالة الخدمات
docker compose logs api --tail 50
docker compose logs caddy        # لو HTTPS مشتغلش (غالباً الدومين لسه مش موجّه للـ IP)
ls backups/                      # النسخ الاحتياطية اليومية
```

---

## الطريقة ب: Web Hosting / Business (تطبيق Node.js)

الباقة دي مفيهاش PostgreSQL، فقاعدة البيانات هتكون على **Neon** المجانية. ⚠️ الطريقة دي **مش متجربة** على Hostinger، ممكن تحتاج تعديلات.

1. **قاعدة البيانات:** اعمل حساب على **neon.com** ← مشروع جديد (Frankfurt) ← **Connect** ← اقفل **Connection pooling** ← انسخ الرابط.
2. **التطبيق:** hPanel ← **Websites** ← **Add website** ← **Node.js app** (أو **Node.js** من الأدوات).
3. **المصدر:** اربط GitHub واختار الريبو والفرع `claude/maintenance-rental-system-4qeugb`.
4. **Node version:** 22.
5. **Build command:** `npm run build`
6. **Start command:** `npm start`
7. **Environment variables:** `DATABASE_URL` (رابط Neon)، `JWT_SECRET`، `ADMIN_EMAIL`، `ADMIN_PASSWORD`، `SEED_DEMO=true`.
8. **Deploy**، ولو فشل ابعت الـ Logs.

ملاحظة: في الباقة دي التطبيق بيقف لو مفيش زيارات لفترة، وبيصحى مع أول طلب.
