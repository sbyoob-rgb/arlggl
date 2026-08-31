const CACHE_NAME = 'arlggl-cache-v2.0.2';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html?v=2.0.2',
  '/css/style.css?v=2.0.2',
  '/js/storage.js?v=2.0.2',
  '/js/api.js?v=2.0.2',
  '/js/auth.js?v=2.0.2',
  '/js/admin.js?v=2.0.2',
  '/js/app.js?v=2.0.2',
  '/manifest.json?v=2.0.2'
];

self.addEventListener('install', (e) => {
  self.skipWaiting(); // 즉시 새 서비스워커 활성화
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    })
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  // API 요청은 네트워크 전용
  if (e.request.url.includes('/api/')) {
    e.respondWith(fetch(e.request));
    return;
  }

  // HTML 문서는 네트워크 우선 (항상 최신 화면 보장)
  if (e.request.mode === 'navigate' || e.request.destination === 'document') {
    e.respondWith(
      fetch(e.request).then((networkResponse) => {
        if (networkResponse.status === 200) {
          const resClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, resClone));
        }
        return networkResponse;
      }).catch(() => caches.match(e.request))
    );
    return;
  }

  // 기타 정적 리소스
  e.respondWith(
    caches.match(e.request).then((cachedResponse) => {
      return cachedResponse || fetch(e.request).then((networkResponse) => {
        if (networkResponse.status === 200) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, responseClone));
        }
        return networkResponse;
      });
    })
  );
});
