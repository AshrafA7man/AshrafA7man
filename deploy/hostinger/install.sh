#!/usr/bin/env bash
# تسطيب سيستم wecan على Hostinger VPS (Ubuntu) بأمر واحد:
#   curl -fsSL https://raw.githubusercontent.com/AshrafA7man/AshrafA7man/claude/maintenance-rental-system-4qeugb/deploy/hostinger/install.sh -o install.sh && sudo bash install.sh
# آمن تشغّله أكتر من مرة: مش بيغيّر ملف .env لو موجود.
set -euo pipefail

BRANCH="claude/maintenance-rental-system-4qeugb"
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
busy="$(ss -ltnpH 2>/dev/null | awk '$4 ~ /:(80|443)$/' || true)"
if [ -n "$busy" ] && ! docker compose ps -q caddy 2>/dev/null | grep -q .; then
  echo "⚠️ البورت 80 أو 443 مستخدم من برنامج تاني على السيرفر:"
  echo "$busy"
  echo "ابعت السطور دي للدعم الفني، أو أوقف البرنامج ده وشغّل السكريبت تاني."
  exit 1
fi
docker compose pull
docker compose up -d

domain_now="$(grep '^DOMAIN=' .env | cut -d= -f2)"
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
