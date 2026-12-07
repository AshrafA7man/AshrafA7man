#!/usr/bin/env bash
# تسطيب سيستم wecan على Hostinger VPS (Ubuntu) بأمر واحد:
#   curl -fsSL https://raw.githubusercontent.com/AshrafA7man/AshrafA7man/claude/maintenance-rental-system-4qeugb/deploy/hostinger/install.sh -o install.sh && sudo bash install.sh
# آمن تشغّله أكتر من مرة: مش بيغيّر ملف .env لو موجود.
set -euo pipefail

# WECAN_REF: فرع أو commit محدد (بيتجنب النسخ المؤقتة القديمة على GitHub)
BRANCH="${WECAN_REF:-claude/maintenance-rental-system-4qeugb}"
RAW="https://raw.githubusercontent.com/AshrafA7man/AshrafA7man/${BRANCH}/deploy/hostinger"
DIR="/opt/wecan"

say() { printf '\n\033[1;34m==> %s\033[0m\n' "$1"; }

if [ "$(id -u)" -ne 0 ]; then
  echo "شغّل السكريبت بـ sudo:  sudo bash install.sh"
  exit 1
fi

say "1/5 Docker"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
else
  echo "Docker متسطّب بالفعل"
fi
systemctl enable --now docker >/dev/null 2>&1 || true

say "2/5 ملفات التشغيل في ${DIR}"
mkdir -p "${DIR}/secrets" "${DIR}/backups"
cd "${DIR}"
curl -fsSL "${RAW}/docker-compose.yml" -o docker-compose.yml
echo "تم تنزيل docker-compose.yml"

say "3/5 الإعدادات"
if [ -f .env ]; then
  echo "ملف .env موجود، مش هغيّره"
else
  default_domain="$(hostname -f 2>/dev/null || hostname)"
  read -r -p "الدومين (مثلاً maintenance.example.com) [${default_domain}]: " domain
  domain="${domain:-$default_domain}"
  read -r -p "إيميل حساب المدير: " admin_email
  while :; do
    read -r -s -p "كلمة سر المدير (8 حروف على الأقل): " admin_pass; echo
    [ "${#admin_pass}" -ge 8 ] && break
    echo "قصيرة، جرّب تاني"
  done
  read -r -p "تضيف بيانات تجريبية للتجربة؟ (y/N): " demo
  rand() { openssl rand -hex 24 2>/dev/null || head -c 48 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
  umask 077
  cat > .env <<ENV
DOMAIN=${domain}
ADMIN_EMAIL=${admin_email}
ADMIN_PASSWORD=${admin_pass}
POSTGRES_PASSWORD=$(rand)
JWT_SECRET=$(rand)
SEED_DEMO=$([ "${demo:-n}" = "y" ] || [ "${demo:-n}" = "Y" ] && echo true || echo false)
ENV
  echo "تم إنشاء ${DIR}/.env (فيه كلمات السر، متشاركهوش مع حد)"
fi

say "4/5 فتح البورتات (لو الجدار الناري ufw شغال)"
if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
  echo "تم فتح 80 و 443"
else
  echo "ufw مش شغال، مفيش حاجة تتعمل"
fi

say "5/5 التشغيل (أول مرة بياخد كام دقيقة)"
domain="$(grep '^DOMAIN=' .env | cut -d= -f2 || true)"
admin_email="$(grep '^ADMIN_EMAIL=' .env | cut -d= -f2 || true)"
# دومينات قديمة لسه شغالة جنب الأساسي (مثلاً التطبيقات القديمة على الموبايلات): EXTRA_DOMAINS=a.com,b.com
extra_domains="$(grep '^EXTRA_DOMAINS=' .env | cut -d= -f2 | tr ',' ' ' || true)"
api_port="$(grep '^API_HOST_PORT=' .env | cut -d= -f2 || true)"; api_port="${api_port:-3080}"
listeners="$(ss -ltnpH 2>/dev/null | awk '$4 ~ /:(80|443)$/' || true)"
ours="$(docker compose ps -q caddy 2>/dev/null || true)"

if [ -z "$listeners" ] || [ -n "$ours" ]; then
  # البورتين فاضيين (أو Caddy بتاعنا هو اللي شغال): HTTPS عن طريق Caddy
  grep -q '^COMPOSE_PROFILES=' .env || echo 'COMPOSE_PROFILES=caddy' >> .env
  docker compose pull
  docker compose up -d
elif echo "$listeners" | grep -q '"nginx"'; then
  # nginx شغال على السيرفر: بنضيف له الدومين بتاعنا بس، من غير ما نلمس أي إعداد تاني
  echo "nginx شغال على السيرفر، هنشغّل السيستم من خلاله"
  sed -i '/^COMPOSE_PROFILES=/d' .env
  docker compose pull
  docker compose up -d
  # نعرف nginx بيقرا الإعدادات من أنهي مجلد فعلاً (مش كل السيرفرات زي بعض)
  includes="$(nginx -T 2>/dev/null | grep -oE '^\s*include\s+[^;]+' | awk '{print $2}' | grep -vE 'mime|modules|snippets|fastcgi|proxy_params|uwsgi|scgi|letsencrypt' || true)"
  inc="$(echo "$includes" | grep -m1 'sites-enabled' || true)"
  [ -n "$inc" ] || inc="$(echo "$includes" | grep -m1 'conf\.d' || true)"
  [ -n "$inc" ] || inc="$(echo "$includes" | grep -m1 '\*' || true)"
  if [ -z "$inc" ]; then
    echo "⚠️ مش لاقي مكان إعدادات nginx. ابعت ناتج الأمر ده:  nginx -T | grep include"
    exit 1
  fi
  incdir="$(dirname "$inc")"
  case "$inc" in *.conf) conf="${incdir}/wecan.conf" ;; *) conf="${incdir}/wecan.conf" ;; esac
  mkdir -p "$incdir"
  # لو كان فيه ملف قديم مننا في مكان تاني، نشيله
  for old in /etc/nginx/sites-available/wecan.conf /etc/nginx/sites-enabled/wecan.conf /etc/nginx/conf.d/wecan.conf; do
    [ "$old" != "$conf" ] && [ -e "$old" ] && rm -f "$old"
  done
  [ -L "$conf" ] && rm -f "$conf"
  echo "إعدادات nginx هتتحط في: ${conf}"
  ipv6_listen=""
  ss -ltnH 2>/dev/null | awk '{print $4}' | grep -q '^\[::\]:80$' && ipv6_listen="listen [::]:80;"
  cat > "$conf" <<NGINX
# wecan maintenance system (اتعمل بواسطة install.sh)
server {
    listen 80;
    ${ipv6_listen}
    server_name ${domain} ${extra_domains};
    client_max_body_size 10m;
    # منكشفش نسخة nginx ولا تقنيات السيرفر
    server_tokens off;
    proxy_hide_header X-Powered-By;
    location / {
        proxy_pass http://127.0.0.1:${api_port};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }
}
NGINX
  nginx -t && systemctl reload nginx
  sleep 2
  code="$(curl -s -m 10 -o /dev/null -w '%{http_code}' -H "Host: ${domain}" http://127.0.0.1/api/health || true)"
  if [ "$code" != "200" ]; then
    echo "⚠️ nginx مش بيوصّل ${domain} للسيستم (الرد: ${code}). ابعت ناتج الأمر ده:"
    echo "   curl -fsSL https://raw.githubusercontent.com/AshrafA7man/AshrafA7man/${BRANCH}/deploy/hostinger/diagnose.sh | bash"
    exit 1
  fi
  echo "تم ربط ${domain} بـ nginx ✓"
  if ! command -v certbot >/dev/null 2>&1; then
    apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq certbot python3-certbot-nginx
  fi
  cert_args=(-d "$domain"); for d in $extra_domains; do cert_args+=(-d "$d"); done
  if certbot --nginx "${cert_args[@]}" --expand --non-interactive --agree-tos -m "$admin_email" --redirect; then
    echo "تم تفعيل HTTPS"
  else
    echo "⚠️ مقدرناش نعمل شهادة HTTPS دلوقتي (اتأكد إن ${domain} موجّه لـ IP السيرفر). السيستم شغال على http://${domain}"
    echo "   جرّب تاني بعدين:  certbot --nginx -d ${domain}"
  fi
else
  echo "⚠️ البورت 80 أو 443 مستخدم من برنامج تاني على السيرفر:"
  echo "$listeners"
  echo "ابعت السطور دي للدعم الفني، أو أوقف البرنامج ده وشغّل السكريبت تاني."
  exit 1
fi

domain_now="$(grep '^DOMAIN=' .env | cut -d= -f2 || true)"
cat <<DONE

✅ السيستم اشتغل
   لوحة الإدارة:        https://${domain_now}
   رابط التطبيقات:       https://${domain_now}   ← حطه في "إعدادات السيرفر" في التطبيق

   أوامر مفيدة (من ${DIR}):
     docker compose ps              حالة الخدمات
     docker compose logs api        أخطاء السيرفر
     docker compose logs caddy      مشاكل شهادة HTTPS
     docker compose logs updater    آخر التحديثات التلقائية
     ls backups/                    النسخ الاحتياطية اليومية
DONE
