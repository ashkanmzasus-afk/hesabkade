# حساب‌کده — بسته نهایی (مراحل ۱ تا ۷)

برای دیدن وضعیت دقیق «انجام‌شده / نیمه‌کاره / انجام‌نشده» ابتدا **REPORT-fa.md** را بخوانید.

## ساختار
| پوشه | محتوا |
|---|---|
| `app/hesabkade.html` | نسخه تک‌فایلی و قابل اجرای برنامه (با مرورگر باز می‌شود؛ نصب PWA نیاز به HTTPS دارد) |
| `pwa/` | بسته PWA: index.html، manifest، service worker، آیکون‌ها، کلاینت همگام‌سازی |
| `android/` | پروژه Capacitor + SQLite، دستور ساخت APK در `README-fa.md` همان پوشه (**APK ساخته نشده**) |
| `server/` | بک‌اند NestJS/PostgreSQL، Docker، راهنمای راه‌اندازی (`README-server-fa.md`) |
| `database/` | `sqlite-schema.sql` (اندروید)، `001..003` (PostgreSQL) |
| `tests/` | ۱۹۸ آزمون خودکار: `node tests/run-all.js` (Node.js) |

## شروع سریع
- **استفاده محلی:** `app/hesabkade.html` را باز کنید؛ داده روی همان مرورگر ذخیره می‌شود. پشتیبان JSON را مرتب بگیرید.
- **PWA:** پوشه `pwa/` را روی هاست HTTPS آپلود کنید؛ در Chrome/Edge نصب کنید.
- **اندروید:** `android/README-fa.md`.
- **سرور:** `server/README-server-fa.md`.
- **ورود به سرور:** تب «اتصال ابری» ▸ «سرور مرکزی حساب‌کده».

## همگام‌سازی با Google Drive (افزوده‌شده)
تب «اتصال ابری» ▸ کارت «همگام‌سازی با Google Drive». راه‌اندازی، محدودیت‌ها و نحوه کار: **README-gdrive-fa.md**. فایل جدید: `pwa/hk-gdrive.js` (در نسخه تک‌فایلی داخل HTML قرار دارد).
