// صرف MyAlmanac/PrayerTime فولڈر کے لیے منفرد کیش نام اور پری فکس
// (تاکہ اسی ریپوزٹری کی دوسری ایپ کا آف لائن ڈیٹا حذف نہ ہو)
const CACHE_PREFIX = 'myalmanac-prayertime-';
const CACHE_VERSION = 'v1'; // فائلیں اپڈیٹ کر کے تازہ کرنی ہوں تو v2، v3 کر دیں
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

// صرف وہ فائلیں جو واقعی فولڈر میں موجود ہوں
// انتباہ: ان میں سے ایک بھی فائل 404 ہوئی تو پورا Service Worker انسٹال نہیں ہوگا
const CORE_FILES = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
  // اگر CSS، JS یا فونٹ بھی پہلی ہی بار آف لائن محفوظ کرنے ہوں تو نیچے شامل کریں:
  // './css/style.css',
  // './js/app.js'
];

// 1) Install مرحلہ: بنیادی فائلیں کیش میں محفوظ کرنا
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // cache: 'reload' براؤزر کے پرانے HTTP کیش کو نظر انداز کر کے تازہ فائل لاتا ہے
      cache.addAll(CORE_FILES.map((path) => new Request(path, { cache: 'reload' })))
    )
  );
  // نیا ورژن فوری فعال کرنے کے لیے (اگر بڑی JS اپڈیٹ ہو تو ٹیب ایک بار ریفریش کریں)
  self.skipWaiting();
});

// 2) Activate مرحلہ: صرف PrayerTime کے پرانے ورژن کا کیش صاف کرنا
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            // صرف اسی پری فکس والے پرانے کیش حذف کریں، دوسری ایپ کو نہ چھیڑیں
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      // صفائی کے فوراً بعد کھلے ہوئے پیج کو نئے Service Worker کے کنٹرول میں لیں
      .then(() => self.clients.claim())
  );
});

// 3) Fetch مرحلہ: آن لائن پر تازہ فائل، آف لائن پر کیش سے جواب (Network-First)
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // صرف GET درخواستیں کیش ہو سکتی ہیں
  if (req.method !== 'GET') return;

  // Range درخواستوں (مثلاً میڈیا یا جزوی ڈاؤن لوڈ) کو نظر انداز کریں
  if (req.headers.has('range')) return;

  const url = new URL(req.url);
  const scopePath = new URL(self.registration.scope).pathname;

  // بیرونی لنکس اور ریپوزٹری کے دوسرے فولڈرز کو مت چھیڑیں
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(scopePath)) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        // صرف مکمل کامیاب (200) اور اسی ڈومین (basic) کے جواب کیش کریں
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          // اسٹوریج ایرر کی صورت میں fetch جواب نہ ٹوٹنے دیں
          caches.open(CACHE_NAME)
            .then((cache) => cache.put(req, copy))
            .catch(() => {});
        }
        return res;
      })
      .catch(() =>
        // انٹرنیٹ نہ ہونے پر کیش سے فائل تلاش کریں
        caches.match(req).then((cached) => {
          if (cached) return cached;

          // اگر صفحہ نیویگیشن ہو (مثلاً ?tab=... کے ساتھ) تو محفوظ index.html واپس کریں
          if (req.mode === 'navigate') {
            return caches.match('./index.html').then((fallback) => fallback || Response.error());
          }

          return Response.error();
        })
      )
  );
});
