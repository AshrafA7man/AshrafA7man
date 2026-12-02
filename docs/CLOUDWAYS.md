# الرفع على Cloudways (Velocity) كتطبيق Node.js

السيستم بيترفع كتطبيق Node.js واحد (السيرفر + لوحة الإدارة)، وقاعدة البيانات PostgreSQL من لوحة Cloudways.
الإعدادات جاهزة في ملف `package.json` اللي في أول الريبو.

| الإعداد | القيمة |
|---|---|
| المصدر | GitHub: `AshrafA7man/AshrafA7man` |
| الفرع (Branch) | `claude/maintenance-rental-system-4qeugb` |
| المجلد (Root directory) | `/` (أول الريبو) |
| نسخة Node.js | 22 |
| أمر البناء (Build command) | `npm run build` |
| أمر التشغيل (Start command) | `npm start` |
| البورت | سيبه زي ما هو (السيستم بيقرا `PORT` من المنصة) |

## متغيرات البيئة (Environment variables)
| المتغير | القيمة |
|---|---|
| `DATABASE_URL` | `postgresql://USER:PASSWORD@HOST:PORT/DBNAME?schema=public` (لو المنصة طالبة SSL ضيف في الآخر `&sslmode=require`) |
| `JWT_SECRET` | أي كلام عشوائي طويل |
| `ADMIN_EMAIL` | إيميل حساب المدير |
| `ADMIN_PASSWORD` | كلمة سر المدير |
| `SEED_DEMO` | `true` للبيانات التجريبية، و `false` في الاستخدام الفعلي |

## ملاحظات
- أول تشغيل بيعمل جداول قاعدة البيانات وحساب المدير تلقائياً.
- التجربة المجانية مدتها محدودة (حوالي 3 أيام)، وبعدها لازم تشترك وإلا السيرفر والبيانات هيتمسحوا.
- لو التطبيق مشتغلش، افتح **Logs** في لوحة Cloudways وابعت آخر سطور فيها.
