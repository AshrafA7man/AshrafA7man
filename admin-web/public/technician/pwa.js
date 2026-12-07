// نسخة PWA: تسجيل عامل التخزين (عشان التطبيق يفتح من غير نت) وزرار "تثبيت التطبيق".
// نفس الملف في /customer و /technician، وبيشتغل في صفحة التطبيق وجوه التطبيق نفسه.
(function () {
  var script = document.currentScript;
  var root = new URL('.', script ? script.src : location.href); // مثلاً /customer/
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register(root.href + 'sw.js', { scope: root.pathname }).catch(function () {});
  }

  // أول مرة التطبيق بيفتح قبل ما عامل التخزين يشتغل، فنحفظ الملفات اللي اتحملت فعلاً
  // (المحرك والخطوط والكود) عشان المرة الجاية يفتح من غير نت
  if ('caches' in window) {
    window.addEventListener('load', function () {
      setTimeout(function () {
        var urls = performance.getEntriesByType('resource').map(function (e) { return e.name.split('#')[0]; })
          .filter(function (u) { return u.indexOf(root.href) === 0 && u.indexOf('/api/') === -1 && u.indexOf('/uploads/') === -1; });
        urls.push(location.href.split('#')[0]);
        caches.open('wecan-pwa-v1:' + root.href).then(function (c) {
          return Promise.all(urls.map(function (u) { return c.add(u).catch(function () {}); }));
        }).catch(function () {});
      }, 10000);
    });
  }

  var installBtn = document.getElementById('install');
  if (!installBtn) return; // جوه التطبيق نفسه
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (standalone) { location.replace(root.href + 'app/'); return; }

  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    installBtn.hidden = false;
  });
  installBtn.addEventListener('click', function () {
    if (!deferred) return;
    deferred.prompt();
    deferred.userChoice.finally(function () { deferred = null; installBtn.hidden = true; });
  });
  window.addEventListener('appinstalled', function () {
    installBtn.hidden = true;
    var ok = document.getElementById('installed');
    if (ok) ok.hidden = false;
  });

  // على الآيفون مفيش زرار تثبيت: نبرز الخطوات بتاعته
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
    var ios = document.getElementById('ios-steps');
    if (ios) ios.classList.add('hl');
  }
})();
