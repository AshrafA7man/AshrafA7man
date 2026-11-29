# تطبيقات الموبايل (Android)

## تنزيل ملفات APK

ملفات الـ APK بتتبني أوتوماتيك على GitHub Actions مع كل تعديل في مجلد `mobile/`:

1. افتح الريبو على GitHub ← تبويب **Actions** ← **Build Android APKs**
2. افتح آخر run ناجح (علامة ✓ خضرا)
3. تحت **Artifacts** نزّل `customer_app-apk` و `technician_app-apk`
4. فك الضغط وابعت ملف الـ APK للموبايل، وسطّبه (هتحتاج تسمح بالتسطيب من مصادر غير معروفة)

### عنوان السيرفر
التطبيق محتاج يعرف عنوان السيرفر. عندك طريقتين:
- **وقت البناء (أحسن):** في GitHub افتح Settings ← Secrets and variables ← Actions ← Variables، وضيف `API_URL` = `https://الدومين`. بعدها شغّل الـ workflow تاني (Actions ← Build Android APKs ← Run workflow).
- **من جوه التطبيق:** في شاشة الدخول اضغط **إعدادات السيرفر** واكتب العنوان. مفيد للتجربة.

## إشعارات Push
من غير Firebase، الإشعارات بتظهر جوه التطبيق في تبويب "الإشعارات" بس. عشان توصل Push على الموبايل:

1. في [Firebase Console](https://console.firebase.google.com): ضيف تطبيقين Android للمشروع:
   - `com.maintenance.customer_app`
   - `com.maintenance.technician_app`
2. من ملف `google-services.json` لكل تطبيق، خد القيم دي وحطها في GitHub Variables:

| المتغير | مكانه في google-services.json |
|---|---|
| `FIREBASE_API_KEY` | `client[].api_key[0].current_key` |
| `FIREBASE_APP_ID_CUSTOMER` | `mobilesdk_app_id` بتاع customer_app |
| `FIREBASE_APP_ID_TECHNICIAN` | `mobilesdk_app_id` بتاع technician_app |
| `FIREBASE_SENDER_ID` | `project_info.project_number` |
| `FIREBASE_PROJECT_ID` | `project_info.project_id` |

3. شغّل الـ workflow تاني عشان يطلّع APK جديد
4. جهّز السيرفر بملف حساب الخدمة (موجود في [DEPLOYMENT.md](DEPLOYMENT.md))

## البناء على جهازك (اختياري)
محتاج Flutter 3.50 و Android SDK:
```bash
cd mobile/customer_app
flutter pub get
flutter build apk --release --dart-define=API_URL=https://الدومين
# الملف: build/app/outputs/flutter-apk/app-release.apk
```

## قبل النشر على Google Play
- اعمل مفتاح توقيع خاص (keystore) واضبطه في `android/app/build.gradle.kts`. الإعداد الحالي بيوقّع بمفتاح الـ debug، وده كويس للتسطيب المباشر بس.
- غيّر `applicationId` لاسم الشركة (مثلاً `com.yourcompany.customer`)
- غيّر أيقونة التطبيق في `android/app/src/main/res/mipmap-*`
- اقفل `usesCleartextTraffic` في `AndroidManifest.xml` بعد ما السيرفر يشتغل بـ HTTPS
