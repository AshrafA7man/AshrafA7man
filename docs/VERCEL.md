# الرفع على Vercel (مجاناً للتجربة)

السيستم بيترفع على Vercel كمشروعين من نفس الريبو:

| المشروع | Root Directory | بيعمل إيه |
|---|---|---|
| السيرفر (API) | `backend` | NestJS، وقاعدة البيانات Neon، والصور على Vercel Blob |
| لوحة الإدارة | `admin-web` | موقع ثابت (Vite) بيكلّم السيرفر |

## مشروع السيرفر
- **Framework Preset:** NestJS
- **Root Directory:** `backend`
- **Build Command (Override):** `npm run vercel-build`
  (بيعمل جداول قاعدة البيانات وحساب المدير وقت البناء)
- **Storage:** قاعدة بيانات **Neon** (بتضيف `DATABASE_URL` و `DATABASE_URL_UNPOOLED` تلقائياً)، و **Blob** للصور (بيضيف مفتاحه تلقائياً)
- **Environment Variables:**

| المتغير | القيمة |
|---|---|
| `JWT_SECRET` | أي كلام عشوائي طويل |
| `ADMIN_EMAIL` | إيميل حساب المدير |
| `ADMIN_PASSWORD` | كلمة سر المدير |
| `SEED_DEMO` | `true` للتجربة، و `false` في الاستخدام الفعلي |

## مشروع لوحة الإدارة
- **Framework Preset:** Vite
- **Root Directory:** `admin-web`
- **Environment Variable:** `VITE_API_URL` = رابط مشروع السيرفر (مثلاً `https://maintenance-api.vercel.app`)

## ملاحظات
- خطة Vercel المجانية (Hobby) للاستخدام الشخصي غير التجاري. للشغل الفعلي في الشركة: خطة Pro أو VPS.
- بعد أي تعديل في متغيرات البيئة لازم **Redeploy** عشان يتطبق.
