# حساب‌کده — پروژه اندروید (Capacitor + SQLite)

## وضعیت صادقانه
- **APK در این محیط ساخته نشده است** (دسترسی شبکه و Android SDK نبود). این پوشه سورس کامل و دستور ساخت است.
- لایه SQLite (`src/js/hk-store.js`) با SQLite واقعی (node:sqlite) آزمایش شده، ولی اتصال به افزونه `@capacitor-community/sqlite` و رفتار روی گوشی **آزمایش نشده**؛ پس از ساخت APK حتماً روی دستگاه تست کنید.
- `db/postgres-schema.sql` روی PostgreSQL اجرا نشده است (psql در دسترس نبود). قبل از استفاده روی یک دیتابیس تست اجرا کنید.
- اتصال ابری فعال نیست؛ سرور نداریم. فقط صف Outbox آماده است.

## پیش‌نیاز
Node.js ‏18+، JDK 17، Android Studio (با Android SDK)، اینترنت برای نصب بسته‌ها (فقط هنگام ساخت).

## ساخت APK
```
npm install
npm run android:add          # یک‌بار: ساخت پروژه android
npm run android:sync         # ساخت www از pwa-source و همگام‌سازی
npx capacitor-assets generate --android   # آیکون از assets/icon-only.png
npm run apk:debug            # خروجی: android/app/build/outputs/apk/debug/app-debug.apk
```
یا `npm run android:open` و در Android Studio: Build ▸ Build APK. برای انتشار، APK/AAB را با keystore خودتان امضا کنید (کلید را گم نکنید).
هر بار برنامه (`pwa-source/index.html`) عوض شد فقط `npm run android:sync` و ساخت دوباره.

## مجوزها
فقط `INTERNET` (پیش‌فرض Capacitor، برای همگام‌سازی آینده). مجوز حافظه لازم نیست؛ پشتیبان با برگه اشتراک‌گذاری ارسال می‌شود.

## نحوه ذخیره‌سازی
- منبع اصلی داده: SQLite روی گوشی (جدول‌های `db/sqlite-schema.sql`). `localStorage` فقط آینه سریع برنامه است.
- هر تغییر پس از ≤۰٫۳ ثانیه (و هنگام رفتن برنامه به پس‌زمینه) در یک تراکنش اتمیک نوشته می‌شود؛ نوشتن نامعتبر کامل برگشت می‌خورد.
- اگر برنامه قبل از نوشتن در SQLite بسته شود، در اجرای بعد آینه جلوتر شناسایی و ذخیره می‌شود.
- هر تغییر یک ردیف در `outbox` با `op_id` یکتا می‌سازد (برای جلوگیری از ثبت تکراری در سرور آینده). داده قدیمی هنگام مهاجرت وارد Outbox نمی‌شود؛ برای اولین همگام‌سازی، ارسال کامل لازم است.

## مهاجرت از نسخه قبلی
داده نسخه وب/PWA روی مرورگر است و به اپ اندروید منتقل نمی‌شود. در نسخه قبلی «دریافت پشتیبان (JSON)» بزنید، فایل را به گوشی بفرستید و در اپ جدید «بازیابی از پشتیبان» را بزنید؛ داده‌ها خودکار وارد SQLite می‌شوند.

## آزمون
`npm test` — ۱۲ آزمون روی SQLite (مهاجرت، بستن/بازکردن، تغییر، حذف، Outbox، توازن اسناد، rollback).

## محدودیت‌های شناخته‌شده
- جدول‌ها علاوه بر ستون‌های کلیدی، کل رکورد را در `data` (JSON) نگه می‌دارند؛ برنامه هنوز با همین ساختار کار می‌کند و گزارش‌گیری مستقیم SQL مرحله بعد است.
- رمزگذاری دیتابیس روی دستگاه فعال نیست (`androidIsEncryption:false`).


## اتصال Google Drive در APK (ورود بومی اندروید)

- روش Google Drive نسخه مرورگر حفظ شده است؛ در APK نیز همان موتور `hk-gdrive.js` اجرا می‌شود.
- ورود اندروید با افزونه `@capgo/capacitor-social-login` و Android Credential Manager انجام می‌شود؛ صفحه ورود داخل WebView باز نمی‌شود.
- وابستگی افزونه با Capacitor 6 هم‌نسخه است. پس از نصب وابستگی‌ها، `npm run android:sync` فایل `MainActivity.java` را به‌صورت idempotent برای تحویل نتیجه مجوزهای Drive تنظیم می‌کند. نسخه ۶ افزونه با Capacitor 6 سازگار است، اما طبق جدول سازگاری منتشرشده فعلاً نگهداری فعال نمی‌شود؛ ارتقای Capacitor برای استفاده از شاخه نگهداری‌شده افزونه، تغییر جداگانه و خارج از این اصلاح محدود است.
- برای اولین بار: `npm install`، سپس `npm run android:add` و بعد `npm run android:sync`.
- در Google Cloud Console باید Google Drive API فعال باشد و دو OAuth Client در یک پروژه ساخته شود: (۱) Web application که Client ID آن در تنظیمات Google Drive حساب‌کده وارد می‌شود؛ (۲) Android با package name برابر `ir.webaidev.hesabkade` و SHA-1 کلید امضای همان APK. برای گرفتن SHA-1 نسخه Debug دستور `cd android && ./gradlew signingReport` را اجرا کنید.
- همه دستگاه‌ها باید با همان Web Client ID و همان حساب Google وارد شوند. رمز جیمیل در برنامه دریافت یا ذخیره نمی‌شود.
- پس از تغییر افزونه یا کد بومی، APK باید دوباره ساخته شود. این اتصال در این محیط روی دستگاه واقعی آزمایش نشده و پس از تنظیم OAuth باید با گوشی آزمایش شود.
