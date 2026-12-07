// عامل التخزين: بيحفظ ملفات التطبيق عشان يفتح من غير نت بعد أول مرة.
// الأولوية للنسخة الجديدة من السيرفر، ولو مفيش نت بنستخدم المحفوظة.
// طلبات /api و /uploads مبتتخزنش هنا (البيانات بيحفظها التطبيق نفسه).
var CACHE = 'wecan-pwa-v1:' + self.registration.scope;

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then(function (c) {
      return c.addAll(['./', './app/', './manifest.json']).catch(function () {});
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        return k.indexOf(self.registration.scope) !== -1 && k !== CACHE;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin || !req.url.startsWith(self.registration.scope)) return;
  if (url.pathname.indexOf('/api/') !== -1 || url.pathname.indexOf('/uploads/') !== -1) return;

  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok && res.type === 'basic') {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        if (req.mode === 'navigate') {
          return caches.match(url.pathname.indexOf('/app/') !== -1 ? './app/' : './');
        }
        return Response.error();
      });
    })
  );
});
