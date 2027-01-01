# جهان چهارم ۴ — پیام‌رسان چندکاربره (رابط + سرور پایتون)

ساختار:
```
app/            رابط کاربری (ماژول‌های CSS/JS + template.html) — با build.py به یک فایل تبدیل می‌شود
  js/01…08      کد اصلی برنامه (نسخه‌های ۱ تا ۳)
  js/10-v4-sync.js  لایهٔ دادهٔ آنلاین نسخهٔ ۴ (همگام‌سازی با سرور، بدون پایگاه محلی در حالت آنلاین)
  js/11-v4-ui.js    امکانات آنلاین نسخهٔ ۴ (پیوستن با لینک، بلوک، صدا/فایل، پنل مدیریت آنلاین، ...)
  js/12-v5-ui.js    نسخهٔ ۴.۱: پنج تم کامل، فونت‌های فارسی، پریمیوم
  css/v5.css        استایل تم‌های کامل، فونت‌ها و کارت پریمیوم
  fonts/            فونت‌های فارسی متن‌باز (woff2) — در GitHub Pages کنار index.html
  js/99-boot.js     شروع برنامه
build.py        ساخت dist/index.html (آنلاین) و dist/local.html (آفلاین)
server/         سرور FastAPI (پایتون ۳٫۱۲)
  jc/world.py   همهٔ داده‌ها در حافظه + نوشتن batch در پایگاه (SQLite یا Cloudflare D1)
  jc/api.py     مسیرهای API، محدودیت نرخ، همگام‌سازی
  jc/ai.py      دستیار Agnes (کلیدها فقط از متغیر محیطی AI_KEYS)
  dbtool.py     کپی/پشتیبان/آمار پایگاه داده
  tests/        تست‌های pytest (۹ تست؛ شامل حالت D1 با سرور جعلی)
android/        پوستهٔ WebView اندروید (MainActivity.java + Manifest)
scripts/        build_apk.sh، e2e_lib.py، e2e_test*.py (تست‌های کلیکی زنده)
docs/           راهنمای استقرار و فهرست پیشنهادها
legacy/         Worker قدیمی کلادفلر (فقط برای مرجع؛ دیگر استفاده نمی‌شود)
```

اجرای محلی:
```
cd server && python3 -m pip install -r requirements.txt && python3 run.py      # http://localhost:8000
python3 build.py --server http://localhost:8000                                # dist/index.html
```
حالت آفلاین: `dist/local.html` را باز کنید (بدون سرور).

تست‌ها:
```
cd server && python3 -m pytest -q
python3 scripts/e2e_test.py && python3 scripts/e2e_test2.py && python3 scripts/e2e_test3.py   # Playwright
```

استقرار: `docs/راهنمای-استقرار.md` را ببینید. هیچ کلید یا توکنی در این مخزن نیست؛ همه‌چیز از متغیرهای محیطی خوانده می‌شود (نمونه: `.env.example`).
