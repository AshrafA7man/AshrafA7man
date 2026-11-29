# Backend - نظام الصيانة والتأجير

API بـ NestJS + PostgreSQL (Prisma) بيخدم لوحة الإدارة وتطبيق العميل وتطبيق الفني.

## التشغيل للتطوير

```bash
cd backend
cp .env.example .env          # عدّل DATABASE_URL و JWT_SECRET
npm install
npx prisma migrate dev        # إنشاء الجداول
SEED_DEMO=true npm run seed   # حساب المدير + بيانات تجريبية (اختياري)
npm run start:dev             # http://localhost:3000/api
```

بيانات الدخول التجريبية (لو شغّلت `SEED_DEMO=true`):

| الحساب | الدخول | كلمة السر |
|---|---|---|
| مدير | `ADMIN_EMAIL` من `.env` | `ADMIN_PASSWORD` من `.env` |
| فني | `tech@example.com` | `123456` |
| عميل | `01100000000` | `123456` |

## الاختبارات

```bash
npm test             # اختبارات حساب الفواتير والإيجار
npm run test:e2e     # اختبار دورة العمل كاملة على قاعدة بيانات maintenance_test
```

قبل `test:e2e` لازم تعمل قاعدة بيانات اسمها `maintenance_test` وتطبّق عليها الجداول:
```bash
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/maintenance_test" npx prisma migrate deploy
```

## التشغيل بـ Docker
من المجلد الرئيسي للمشروع: `cp .env.example .env` ثم `docker compose up -d --build`.

## الإشعارات (Firebase)
1. اعمل مشروع على [Firebase Console](https://console.firebase.google.com)
2. Project settings ← Service accounts ← Generate new private key
3. حط الملف في مكان آمن (مش في الريبو) واكتب مساره في `FIREBASE_SERVICE_ACCOUNT_PATH`

لو المتغير ده فاضي، الإشعارات بتتحفظ في قاعدة البيانات وبتظهر في التطبيقات، بس من غير Push.

## هيكل الكود
```
src/
  auth/           تسجيل الدخول، تسجيل العميل، تغيير كلمة السر
  users/          إدارة الفنيين والعملاء (للمدير)
  machines/       الماكينات، الموافقة/الرفض، قراءات العداد (ورقة التست)
  tickets/        البلاغات ودورة حالاتها
  items/          أصناف المخزن
  custody/        عهدة الفنيين (صرف، مرتجع، خصم)
  invoices/       فواتير الصيانة والحبر والإيجار + billing.ts (الحسابات)
  cash/           العهدة النقدية وتسليم الفلوس
  notifications/  الإشعارات + Firebase Push
  dashboard/      إحصائيات لوحة الإدارة
  uploads/        رفع الصور
prisma/schema.prisma   تصميم قاعدة البيانات
```

شرح الـ API بالتفصيل في [`docs/API.md`](../docs/API.md)، والرفع على سيرفر في [`docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md).
