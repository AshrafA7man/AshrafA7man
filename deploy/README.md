# تشغيل السيستم بـ Docker مع تحديث تلقائي

الطريقة دي بتشغّل السيستم من **نسخة جاهزة** بيبنيها GitHub مع كل تعديل. الجهاز بيشيّك كل 5 دقائق، ولو فيه نسخة جديدة بيحدّث نفسه لوحده، والبيانات بتفضل محفوظة.

بتشتغل على أي جهاز عليه Docker: كمبيوتر Windows أو Mac، أو سيرفر VPS.

## الخطوات على Windows

### 1. سطّب Docker Desktop (مرة واحدة)
1. نزّله من https://www.docker.com/products/docker-desktop
2. سطّبه بالإعدادات الافتراضية، ووافق لو طلب يسطّب WSL أو يعيد تشغيل الكمبيوتر.
3. افتحه واستنى لحد ما يكتب **Engine running**.

### 2. اعمل مجلد ونزّل ملفات التشغيل
1. اعمل مجلد جديد، مثلاً `C:\maintenance`، وادخل جواه.
2. اضغط على شريط العنوان فوق واكتب `powershell` واضغط Enter.
3. انسخ الأوامر دي والصقها:
```
curl.exe -L -o docker-compose.yml https://raw.githubusercontent.com/AshrafA7man/AshrafA7man/claude/maintenance-rental-system-4qeugb/deploy/docker-compose.yml
curl.exe -L -o .env https://raw.githubusercontent.com/AshrafA7man/AshrafA7man/claude/maintenance-rental-system-4qeugb/deploy/.env.example
notepad .env
```

### 3. عدّل الإعدادات
في Notepad غيّر القيم دي، واحفظ بـ Ctrl+S:
- `POSTGRES_PASSWORD`: أي كلمة سر طويلة
- `JWT_SECRET`: أي كلام طويل عشوائي
- `ADMIN_EMAIL` و `ADMIN_PASSWORD`: حساب لوحة الإدارة

### 4. شغّل
```
docker compose up -d
```
أول مرة بتاخد كام دقيقة عشان تنزّل النسخة. بعدها افتح **http://localhost:3000**

### 5. رابط الموبايلات
```
docker compose logs tunnel
```
دوّر على سطر فيه `https://....trycloudflare.com`. ده الرابط اللي تحطه في **إعدادات السيرفر** في التطبيقات.
الرابط ده بيتغير لو الكمبيوتر اتقفل أو Docker اتقفل، فلو الموبايل مبقاش يوصل، شغّل الأمر ده تاني وخد الرابط الجديد.

## أوامر مفيدة (من نفس المجلد)
| الأمر | بيعمل إيه |
|---|---|
| `docker compose ps` | يعرض الخدمات شغالة ولا لأ |
| `docker compose logs tunnel` | رابط الموبايلات |
| `docker compose logs updater` | آخر التحديثات التلقائية |
| `docker compose logs api --tail 50` | أخطاء السيرفر لو فيه مشكلة |
| `docker compose down` | إيقاف (البيانات بتفضل محفوظة) |
| `docker compose up -d` | تشغيل تاني |

## على سيرفر VPS (Linux)
نفس الخطوات بالظبط، مع فرق واحد: بدل Docker Desktop:
```
curl -fsSL https://get.docker.com | sh
```
وبدل `curl.exe` اكتب `curl`، وبدل `notepad` اكتب `nano`.
ولو عندك دومين، تقدر تشيل خدمة `tunnel` وتستخدم HTTPS من الدومين (شوف `docs/DEPLOYMENT.md`).
