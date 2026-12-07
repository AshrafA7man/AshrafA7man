#!/usr/bin/env bash
# تغيير دومين سيستم wecan، مع إبقاء الدومين القديم شغال (عشان التطبيقات اللي على الموبايلات لسه بتكلمه)
# الاستخدام:  sudo bash change-domain.sh maintenance.example.com
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "شغّله بـ sudo"; exit 1; }
new="${1:-}"; new="${new#https://}"; new="${new#http://}"; new="${new%%/*}"
[ -n "$new" ] || { echo "اكتب الدومين الجديد:  sudo bash change-domain.sh maintenance.example.com"; exit 1; }
cd /opt/wecan
old="$(grep '^DOMAIN=' .env | cut -d= -f2 || true)"
email="$(grep '^ADMIN_EMAIL=' .env | cut -d= -f2 || true)"
extra="$(grep '^EXTRA_DOMAINS=' .env | cut -d= -f2 || true)"

# 1) الدومين لازم يكون موجّه للسيرفر ده
server_ips="$(hostname -I)"
# بنسأل DNS عام مش /etc/hosts (اسم السيرفر نفسه ممكن يكون متسجل هناك على 127.0.1.1)
dns_ip=""
if command -v dig >/dev/null 2>&1; then
  dns_ip="$(dig +short A "$new" @1.1.1.1 2>/dev/null | grep -E '^[0-9.]+$' | tail -1 || true)"
fi
if [ -z "$dns_ip" ]; then
  dns_ip="$(curl -s -m 10 "https://dns.google/resolve?name=${new}&type=A" | grep -oE '"data":"[0-9.]+"' | tail -1 | grep -oE '[0-9.]+' || true)"
fi
if [ -z "$dns_ip" ]; then
  echo "⚠️ ${new} لسه مش موجّه لأي IP. اعمل سجل A في DNS الدومين برقم IP السيرفر، واستنى شوية وجرّب تاني."; exit 1
fi
if ! echo " $server_ips " | grep -q " $dns_ip "; then
  echo "⚠️ ${new} موجّه لـ ${dns_ip}، وده مش IP السيرفر ده (${server_ips}). صلّح سجل A في DNS الأول."; exit 1
fi
echo "✓ ${new} موجّه للسيرفر (${dns_ip})"

# 2) .env: الجديد يبقى الأساسي والقديم يفضل شغال
all_extra="$(echo "${extra},${old}" | tr ',' '\n' | grep -v "^${new}$" | grep -v '^$' | sort -u | paste -sd, -)"
sed -i "s|^DOMAIN=.*|DOMAIN=${new}|" .env
sed -i '/^EXTRA_DOMAINS=/d' .env
[ -n "$all_extra" ] && echo "EXTRA_DOMAINS=${all_extra}" >> .env
echo "✓ الدومين الأساسي: ${new}  (وشغال كمان: ${all_extra:-—})"

# 3) nginx: نضيف الدومين الجديد جنب القديم في كل server_name
conf=""
for f in /etc/nginx/sites-enabled/wecan.conf /etc/nginx/conf.d/wecan.conf /etc/nginx/sites-available/wecan.conf; do
  [ -e "$f" ] && { conf="$(readlink -f "$f")"; break; }
done
[ -n "$conf" ] || { echo "⚠️ مش لاقي إعدادات nginx بتاعة wecan"; exit 1; }
# النسخة الاحتياطية برّه مجلدات nginx (أي ملف في sites-enabled بيتقري)
mkdir -p /root/wecan-nginx-backups
cp -a "$conf" "/root/wecan-nginx-backups/wecan.conf.$(date +%s)"
mv -f /etc/nginx/sites-enabled/wecan.conf.bak.* /etc/nginx/conf.d/wecan.conf.bak.* /root/wecan-nginx-backups/ 2>/dev/null || true
if ! grep -qE "server_name[^;]*\b${new//./\\.}\b" "$conf"; then
  sed -i -E "s|^(\s*server_name\s+)([^;]*);|\1\2 ${new};|" "$conf"
fi
nginx -t && systemctl reload nginx
echo "✓ nginx: ${conf}"

# 4) شهادة HTTPS واحدة للدومينات كلها
args=(-d "$new"); for d in $(echo "$all_extra" | tr ',' ' '); do args+=(-d "$d"); done
certbot --nginx "${args[@]}" --expand --non-interactive --agree-tos -m "$email" --redirect
nginx -t && systemctl reload nginx
sleep 1
code="$(curl -s -m 10 -o /dev/null -w '%{http_code}' --resolve "${new}:443:127.0.0.1" "https://${new}/api/health" || true)"
[ "$code" = "200" ] || { echo "⚠️ https://${new} رد بـ ${code}. ابعت ناتج:  nginx -T | grep -A3 server_name"; exit 1; }
echo
echo "✅ تم. السيستم شغال على https://${new}"
echo "   والدومين القديم لسه شغال للتطبيقات اللي ما اتحدثتش."
echo "   للتأكد:  curl -sI https://${new}/api/health | head -1"
