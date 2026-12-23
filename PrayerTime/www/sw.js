// صرف PrayerTime کے لیے الگ کیش پری فکس (تاکہ دوسری ایپ متاثر نہ ہو)
const CACHE_PREFIX = 'myalmanac-prayertime-';
const CACHE_NAME = CACHE_PREFIX + 'v1';

// بنیادی فائلیں — ان میں سے کوئی ایک بھی غائب (404) ہوئی تو sw.js انسٹال نہیں ہوگا
const CORE_FILES = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

// انسٹال: بنیادی فائلیں کیش میں محفوظ کریں
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_FILES))
  );
  self.skipWaiting();
});

// ایکٹیویٹ: صرف PrayerTime کا پرانا کیش صاف کریں
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// فیچ: پہلے انٹرنیٹ سے تازہ فائل، آف لائن ہونے پر کیش سے جواب
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const scopePath = new URL(self.registration.scope).pathname;

  // صرف PrayerTime فولڈر کے اندر کی درخواستیں سنبھالیں
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(scopePath)) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return Response.error();
        })
      )
  );
});
