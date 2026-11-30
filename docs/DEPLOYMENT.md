# رفع السيستم على سيرفر

السيرفر بيشغّل الـ API ولوحة الإدارة مع بعض في خدمة واحدة. قاعدة البيانات PostgreSQL، والصور بتتحفظ على السيرفر.

## الطريقة المنصوح بيها: سيرفر VPS (حوالي 5 دولار في الشهر)

مثلاً Hetzner (CX22) أو DigitalOcean أو Contabo، بنظام Ubuntu 24.04.

### 1. تجهيز السيرفر (مرة واحدة)
```bash
ssh root@IP_السيرفر
curl -fsSL https://get.docker.com | sh
git clone https://github.com/<حسابك>/<الريبو>.git maintenance
cd maintenance
git checkout claude/maintenance-rental-system-4qeugb   # أو main بعد الدمج
```

### 2. الإعدادات
```bash
cp .env.example .env
nano .env
```
غيّر القيم دي:

| المتغير | المعنى |
|---|---|
| `POSTGRES_PASSWORD` | كلمة سر قاعدة البيانات (أي قيمة طويلة عشوائية) |
| `JWT_SECRET` | مفتاح التوكن (قيمة طويلة عشوائية، اعملها بـ `openssl rand -hex 32`) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | حساب المدير الأول |
| `DOMAIN` | الدومين (لو هتستخدم HTTPS) |

### 3. التشغيل
بدون دومين (للتجربة، على البورت 3000):
```bash
docker compose up -d --build
```
افتح `http://IP_السيرفر:3000`

بدومين و HTTPS تلقائي (لازم الدومين يكون موجّه لـ IP السيرفر بـ A record):
```bash
docker compose --profile https up -d --build
```
افتح `https://الدومين`

### 4. التحديث بعد أي تعديل
```bash
git pull && docker compose up -d --build
```
تحديثات قاعدة البيانات بتتطبق تلقائياً مع كل تشغيل.

### 5. نسخة احتياطية من قاعدة البيانات
```bash
docker compose exec db pg_dump -U maintenance maintenance > backup-$(date +%F).sql
```
الصور محفوظة في Docker volume اسمه `uploads`.

## طريقة مجانية (للتجربة بس)

| الجزء | الخدمة |
|---|---|
| قاعدة البيانات | [Neon](https://neon.tech): اعمل مشروع وخد الـ Connection string |
| السيرفر + لوحة الإدارة | [Render](https://render.com): New → Web Service → من الريبو → Docker |

الريبو فيه ملف `render.yaml` جاهز، فمن Render اختار **New → Blueprint** واختار الريبو، والإعدادات هتتملي لوحدها. هيطلب منك بس:
- `DATABASE_URL`: رابط Neon. انسخه **وزرار Connection pooling مقفول** (الرابط اللي مفيهوش `-pooler`).
- `ADMIN_EMAIL` و `ADMIN_PASSWORD`: حساب المدير.

`SEED_DEMO=true` بيضيف بيانات تجريبية (فني `tech@example.com` وعميل `01100000000`، وكلمة السر `123456`). اقفله (`false`) قبل الاستخدام الفعلي.

عيوب الطريقة المجانية:
- السيرفر بينام بعد 15 دقيقة من غير استخدام، وأول طلب بعدها بياخد حوالي دقيقة
- **الصور المرفوعة (ورقة التست) بتتمسح** مع كل إعادة تشغيل، لأن الخطة المجانية مفيهاش تخزين دائم

عشان كده الطريقة دي للتجربة بس، وللاستخدام الفعلي استخدم الـ VPS.

## إشعارات Push (Firebase)
1. اعمل مشروع على [Firebase Console](https://console.firebase.google.com)
2. Project settings ← Service accounts ← Generate new private key، فينزل ملف JSON
3. حط الملف على السيرفر في `maintenance/secrets/firebase-service-account.json` (المجلد ده متجاهل في git)
4. في `.env` ضيف: `FIREBASE_SERVICE_ACCOUNT_PATH=/secrets/firebase-service-account.json`
5. `docker compose up -d`

وبعدها جهّز التطبيقات زي ما هو مشروح في [APPS.md](APPS.md).
