#!/usr/bin/env bash
# تقوية nginx لسيستم wecan: إخفاء نسخة nginx، وتحديثه (اختياري) لآخر نسخة مستقرة من nginx.org
# الاستخدام:  sudo bash harden-nginx.sh            (إخفاء النسخة بس)
#             sudo bash harden-nginx.sh --upgrade  (وكمان تحديث nginx)
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "شغّله بـ sudo"; exit 1; }

conf="/etc/nginx/conf.d/00-wecan-hardening.conf"
cat > "$conf" <<'NGINX'
# اتعمل بواسطة harden-nginx.sh
server_tokens off;
NGINX
echo "✓ إخفاء نسخة nginx: ${conf}"

if [ "${1:-}" = "--upgrade" ]; then
  . /etc/os-release
  echo "تحديث nginx من مستودع nginx.org الرسمي (${ID} ${VERSION_CODENAME})..."
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl gnupg2 ca-certificates lsb-release
  curl -fsSL https://nginx.org/keys/nginx_signing.key | gpg --dearmor -o /usr/share/keyrings/nginx-archive-keyring.gpg --yes
  echo "deb [signed-by=/usr/share/keyrings/nginx-archive-keyring.gpg] http://nginx.org/packages/${ID} ${VERSION_CODENAME} nginx" > /etc/apt/sources.list.d/nginx.list
  printf 'Package: *\nPin: origin nginx.org\nPin-Priority: 900\n' > /etc/apt/preferences.d/99nginx
  cp -a /etc/nginx "/etc/nginx.backup.$(date +%s)"
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq -o Dpkg::Options::="--force-confold" nginx
  # نسخة nginx.org مبتقراش sites-enabled افتراضياً: نضيفها لو مش موجودة
  if [ -d /etc/nginx/sites-enabled ] && ! grep -q "sites-enabled" /etc/nginx/nginx.conf; then
    sed -i 's#include /etc/nginx/conf.d/\*.conf;#include /etc/nginx/conf.d/*.conf;\n    include /etc/nginx/sites-enabled/*;#' /etc/nginx/nginx.conf
  fi
  # الصفحة الافتراضية بتاعة nginx.org ملهاش لازمة
  rm -f /etc/nginx/conf.d/default.conf
  nginx -v
fi

nginx -t
# التحديث بيشيل الباكدج القديمة فبيوقف nginx: نشغّله تاني بدل reload
systemctl enable nginx >/dev/null 2>&1 || true
if systemctl is-active --quiet nginx; then systemctl reload nginx; else systemctl restart nginx; fi
systemctl is-active --quiet nginx && echo "✓ nginx شغال"

echo "تم. للتأكد:  curl -sI https://\$(hostname -f) | grep -i server"
