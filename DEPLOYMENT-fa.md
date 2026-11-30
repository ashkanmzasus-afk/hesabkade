# راهنمای تحویل و بارگذاری حساب‌کده

این مخزن شامل سورس وب/PWA، سورس اندروید Capacitor، بک‌اند NestJS/PostgreSQL، اسکریپت‌های پایگاه داده و تست‌هاست.

## وضعیت این بسته
- ۱۹۸ تست خودکار با `node tests/run-all.js`: قبول.
- APK در این بسته ساخته نشده است؛ workflow گیت‌هاب برای ساخت APK آزمایشی در Actions وجود دارد.
- بک‌اند NestJS و PostgreSQL در این محیط به‌صورت واقعی اجرا و تست نشده‌اند.
- برای همگام‌سازی واقعی، ابتدا سرور را طبق `server/README-server-fa.md` مستقر کنید.
- فایل `.env`، رمزها، کلیدهای امضا و اطلاعات OAuth واقعی نباید به مخزن عمومی اضافه شوند. فقط `.env.example` نمونه است.

## پوشه‌ها
- `app/`: نسخه تک‌فایلی برنامه
- `pwa/`: نسخه قابل میزبانی روی HTTPS
- `android/`: پروژه Capacitor و سورس اندروید
- `server/`: API و پایگاه داده PostgreSQL
- `database/`: ساختارهای SQLite و PostgreSQL
- `tests/`: آزمون‌های خودکار

## اجرای تست‌ها
```bash
node tests/run-all.js
```

## ساخت APK
پس از بارگذاری مخزن، از GitHub Actions گردش‌کار `Build Hesabkade Android APK` را اجرا کنید. خروجی debug APK به‌صورت Artifact در همان اجرای workflow قرار می‌گیرد.
