// رقم آخر نسخة APK، وبنضيفه للينك عشان الموبايل ما ينزّلش نسخة قديمة متخزنة
fetch('/api/health/app-version').then(function (r) { return r.json(); }).then(function (v) {
  if (!v || !v.build) return;
  document.querySelectorAll('[data-app-ver]').forEach(function (el) {
    el.textContent = 'آخر نسخة: ' + v.build + (v.date ? ' · ' + v.date.slice(0, 10) : '');
    el.hidden = false;
  });
  document.querySelectorAll('a[href*="releases/download/apps/"]').forEach(function (a) {
    a.href = a.href.split('?')[0] + '?v=' + v.build;
  });
}).catch(function () {});
