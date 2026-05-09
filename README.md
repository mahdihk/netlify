# Netlify Frontend + VPS Proxy

این پروژه یک فرانت استاتیک آماده برای Netlify است که درخواست‌های مسیرهای مشخص مثل `/api/*` را با Netlify Rewrite/Proxy به آدرس و پورت VPS شما می‌فرستد.

رفتار اصلی:

```txt
https://your-site.netlify.app/api/health
        │
        └── Netlify rewrite/proxy
              │
              └── https://api.example.com:8443/health
```

مرورگر کاربر همچنان دامنه Netlify را می‌بیند، ولی Netlify پشت‌صحنه درخواست HTTP(S) را به VPS ارسال می‌کند.

---

## ساختار پروژه

```txt
.
├── netlify.toml
├── package.json
├── .env.example
├── scripts/
│   ├── build.mjs
│   ├── dev-server.mjs
│   └── lib/proxy-config.mjs
├── site/
│   ├── index.html
│   └── assets/
│       ├── app.js
│       └── styles.css
└── server-example/
    └── simple-vps-api.mjs
```

---

## تنظیم سریع برای یک VPS/API

فایل `.env.example` را کپی کنید:

```bash
cp .env.example .env
```

بعد مقدارها را تنظیم کنید:

```env
UPSTREAM_API_URL=https://api.example.com:8443
API_PROXY_PREFIX=/api
```

نتیجه:

```txt
/api/health  ->  https://api.example.com:8443/health
/api/users   ->  https://api.example.com:8443/users
```

اگر API شما روی یک base path است:

```env
UPSTREAM_API_URL=https://api.example.com:8443/backend
API_PROXY_PREFIX=/api
```

نتیجه:

```txt
/api/health  ->  https://api.example.com:8443/backend/health
/api/users   ->  https://api.example.com:8443/backend/users
```

---

## تنظیم چند مسیر به چند پورت یا سرویس

اگر چند سرویس روی VPS یا چند VPS دارید، `PROXY_ROUTES` را تنظیم کنید. وقتی این متغیر وجود داشته باشد، `UPSTREAM_API_URL` نادیده گرفته می‌شود.

```env
PROXY_ROUTES=/api=https://api.example.com:8443;/panel=https://panel.example.com:3000;/files=http://203.0.113.10:9000
```

نتیجه:

```txt
/api/*    ->  https://api.example.com:8443/*
/panel/*  ->  https://panel.example.com:3000/*
/files/*  ->  http://203.0.113.10:9000/*
```

فرمت JSON هم پشتیبانی می‌شود:

```env
PROXY_ROUTES=[{"from":"/api","to":"https://api.example.com:8443"},{"from":"/panel","to":"https://panel.example.com:3000"}]
```

---

## تست محلی بدون Netlify

ترمینال اول، یک API تستی روی پورت 8080 اجرا کنید:

```bash
npm run serve:mock-vps
```

ترمینال دوم، فرانت و proxy محلی را اجرا کنید:

```bash
npm run dev
```

بعد باز کنید:

```txt
http://localhost:5173
```

برای تست مستقیم:

```txt
http://localhost:5173/api/health
http://localhost:5173/api/echo
```

---

## Build گرفتن

```bash
npm run build
```

خروجی آماده deploy داخل `dist/` ساخته می‌شود. فایل مهم `dist/_redirects` به‌صورت خودکار از Environment Variableها تولید می‌شود.

برای دیدن کانفیگ بدون ساختن فایل‌ها:

```bash
npm run check
```

---

## Deploy روی Netlify با Git

1. پروژه را داخل GitHub/GitLab/Bitbucket push کنید.
2. داخل Netlify روی **Add new project** بزنید و repo را import کنید.
3. Netlify به‌خاطر `netlify.toml` خودش این تنظیمات را می‌خواند:
   - Build command: `npm run build`
   - Publish directory: `dist`
4. در Netlify به مسیر زیر بروید:
   - **Site configuration**
   - **Environment variables**
5. یکی از این حالت‌ها را اضافه کنید:

حالت یک مسیر:

```env
UPSTREAM_API_URL=https://api.example.com:8443
API_PROXY_PREFIX=/api
```

حالت چند مسیر:

```env
PROXY_ROUTES=/api=https://api.example.com:8443;/panel=https://panel.example.com:3000;/files=http://203.0.113.10:9000
```

6. Deploy را اجرا کنید.
7. بعد از deploy تست کنید:

```txt
https://your-site.netlify.app/api/health
```

---

## Deploy دستی با Drag & Drop

روی سیستم خودتان `.env` را تنظیم کنید و build بگیرید:

```bash
npm run build
```

بعد پوشه `dist/` را در Netlify Drag & Drop کنید.

نکته: در این حالت چون build روی سیستم شما انجام شده، تغییر Environment Variable در Netlify اثری ندارد؛ باید دوباره local build بگیرید و `dist/` جدید را upload کنید.

---

## نکات مهم برای VPS

- سرویس مقصد باید از اینترنت قابل دسترسی باشد.
- پورت مقصد مثل `8443`، `8080`، `3000` یا `9000` باید روی firewall باز باشد.
- برای production بهتر است از HTTPS با certificate معتبر استفاده کنید: `https://api.example.com:8443`.
- اگر backend شما redirect absolute می‌دهد، بهتر است public/base URL آن را دامنه Netlify قرار دهید یا از redirectهای نسبی استفاده کنید؛ وگرنه ممکن است کاربر به دامنه اصلی VPS منتقل شود.
- اگر cookie استفاده می‌کنید، بهتر است cookie بدون `Domain` ست شود یا Domain با دامنه public شما سازگار باشد.
- این راهکار برای HTTP/HTTPS است، نه TCP خام، SSH، SMTP یا WebSocket پایدار.
- تغییر `UPSTREAM_API_URL` یا `PROXY_ROUTES` در Netlify نیاز به redeploy دارد، چون فایل `_redirects` در زمان build تولید می‌شود.

---

## فایل `_redirects` تولیدشده چه شکلی است؟

برای مثال:

```txt
/api https://api.example.com:8443 200!
/api/* https://api.example.com:8443/:splat 200!
/* /index.html 200
```

قانون‌های proxy همیشه قبل از fallback فرانت قرار می‌گیرند تا `/api/*` اشتباها به `index.html` نرود.
