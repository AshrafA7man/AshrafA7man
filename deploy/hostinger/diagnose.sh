#!/usr/bin/env bash
# فحص سيستم wecan على السيرفر (قراءة بس، مش بيغيّر أي حاجة)
DOMAIN="$(grep '^DOMAIN=' /opt/wecan/.env 2>/dev/null | cut -d= -f2)"
PORT="$(grep '^API_HOST_PORT=' /opt/wecan/.env 2>/dev/null | cut -d= -f2)"; PORT="${PORT:-3080}"
line() { printf '\n===== %s =====\n' "$1"; }

line "1. الحاويات"
(cd /opt/wecan 2>/dev/null && docker compose ps --format 'table {{.Service}}\t{{.State}}\t{{.Status}}') || echo "مفيش /opt/wecan"

line "2. السيستم من جوه السيرفر (127.0.0.1:${PORT})"
curl -s -m 5 "http://127.0.0.1:${PORT}/api/health" || echo "مش بيرد"
echo

line "3. عن طريق nginx بالدومين ${DOMAIN}"
echo "IPv4: $(curl -s -m 5 -o /dev/null -w '%{http_code}' -H "Host: ${DOMAIN}" http://127.0.0.1/api/health)"
echo "IPv6: $(curl -s -m 5 -o /dev/null -w '%{http_code}' -H "Host: ${DOMAIN}" 'http://[::1]/api/health' 2>/dev/null)"

line "4. ملفات nginx اللي شغالة فعلاً"
nginx -T 2>/dev/null | grep -E '^# configuration file' | sed 's/^# configuration file //'

line "5. listen و server_name في كل الإعدادات"
nginx -T 2>/dev/null | grep -nE '^\s*(listen|server_name)\s' | head -40

line "6. البورتات"
ss -ltnp 2>/dev/null | grep -E ':(80|443|3000|3080)\s' | sed -E 's/users:.*\(\("([^"]+)".*/\1/'

line "7. آخر سطور من سجل السيرفر"
(cd /opt/wecan 2>/dev/null && docker compose logs api --tail 15 2>&1 | tail -15)
