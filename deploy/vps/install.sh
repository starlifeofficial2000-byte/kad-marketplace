#!/usr/bin/env bash
# Put KAD Marketplace on the shared VPS that already runs DASA (uses its "stack" command).
#   bash install.sh             first install (safe to run again)
#   bash install.sh web-env     paste the website's VITE_* settings from Railway again
# Database copy and backups use the shared commands:  stack db-copy kad   /   stack backup
set -euo pipefail

APP=kad
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../.." && pwd)
CONF=/etc/stack/apps/$APP.conf
ENV_FILE=/etc/stack/apps/$APP.env
WEB_DIR=/etc/stack/apps/$APP-web
WEB_ENV=$WEB_DIR/$APP-web.env

say()  { printf '\n\033[1;36m%s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m%s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m%s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }
mysql_root() { docker exec -i stack-mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot "$@"' sh "$@"; }

# Adds this server's own address to FRONTEND_URLS so the API's CORS check lets the website in.
allow_origin() {
  python3 - "$ENV_FILE" "$1" <<'PY'
import re, sys
path, origin = sys.argv[1], sys.argv[2]
lines = open(path, encoding='utf-8').read().splitlines()
cur, idx = '', None
for i, l in enumerate(lines):
    if l.startswith('FRONTEND_URLS='):
        idx, v = i, l.split('=', 1)[1]
        cur = v[1:-1] if len(v) >= 2 and v[0] == v[-1] and v[0] in '"\'`' else v
items = [x.strip() for x in cur.split(',') if x.strip()]
if origin not in items: items.append(origin)
line = "FRONTEND_URLS='" + ','.join(items) + "'"
if idx is None: lines.append(line)
else: lines[idx] = line
open(path, 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
PY
}

cmd_web_env() {
  mkdir -p "$WEB_DIR"; chmod 700 "$WEB_DIR"
  cat <<'TXT'

Optional: the website's own settings (Google Analytics and similar, all start with VITE_).
  1. In Railway, open the KAD project and click the WEBSITE (frontend) service.
  2. Click "Variables", then "Raw Editor", click inside the box, Ctrl+A then Ctrl+C.
  3. Right-click here to paste, then press Enter on an empty line.
If that service has no variables, just press Enter.

TXT
  local raw; raw=$(mktemp); chmod 600 "$raw"
  local line
  while IFS= read -r -s line </dev/tty; do
    line=${line%$'\r'}
    [ -z "$line" ] && break
    printf '%s\n' "$line" >> "$raw"
  done
  python3 - "$raw" "$WEB_ENV" <<'PY'
import re, sys, json
src, out = sys.argv[1], sys.argv[2]
text = open(src, encoding='utf-8').read().strip()
pairs = []
if text.startswith('{'):
    pairs = [(k, str(v)) for k, v in json.loads(text).items()]
else:
    for l in text.splitlines():
        m = re.match(r'^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$', l)
        if not m: continue
        k, v = m.group(1), m.group(2).strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in '"\'`': v = v[1:-1]
        pairs.append((k, v))
# The API address is left out: on this server it is the same address as the website.
skip = {'VITE_API_SERVER', 'VITE_SERVER_URL', 'VITE_API_URL', 'VITE_SOCKET_URL'}
kept = [(k, v) for k, v in pairs if k.startswith('VITE_') and k not in skip and '${{' not in v and '\n' not in v]
with open(out, 'w', encoding='utf-8') as f:
    f.write('# VITE_* settings for the KAD website build (from Railway). Edit, then: stack update kad\n')
    for k, v in kept: f.write(f'{k}="{v}"\n')
print('Website settings kept:', ', '.join(k for k, _ in kept) or '(none)')
PY
  shred -u "$raw" 2>/dev/null || rm -f "$raw"
  chmod 600 "$WEB_ENV"
}

cmd_install() {
  [ "$(id -u)" = 0 ] || die "Please run this as root."
  command -v stack >/dev/null && [ -d /etc/stack/apps ] || die "The server setup (from DASA) is missing. Set up DASA first."
  docker ps -q -f name=^stack-mysql$ | grep -q . || die "The shared database (stack-mysql) is not running. Run: stack status"
  local ip; ip=$(ip -4 route get 1.1.1.1 | awk '{for (i=1;i<=NF;i++) if ($i=="src") {print $(i+1); exit}}')

  say "[1/6] Saving KAD Marketplace's server settings"
  if [ ! -f "$CONF" ]; then
    cat > "$CONF" <<CONFEOF
DIR="$REPO"
COMPOSE="deploy/vps/compose.yml"
SERVICE="$APP-api"
UPSTREAM="$APP-web:80"
DOMAIN="$APP.$(echo "$ip" | tr . -).sslip.io"
EXTRA_DOMAINS=""
DB="$APP"
BRANCH="main"
GIT_KEY="/root/.ssh/${APP}_deploy"
AUTO_DEPLOY="1"
HEALTH="/api/health"
PROVIDES_STACK="0"
CONFEOF
    chmod 600 "$CONF"
  fi
  # shellcheck disable=SC1090
  . "$CONF"

  say "[2/6] Making the database \"$APP\" in the shared MySQL"
  touch "$ENV_FILE"; chmod 600 "$ENV_FILE"
  if ! grep -q '^DB_PASSWORD=' "$ENV_FILE"; then
    printf "DB_HOST='stack-mysql'\nDB_PORT='3306'\nDB_USER='%s'\nDB_PASSWORD='%s'\nDB_NAME='%s'\n" "$APP" "$(openssl rand -hex 20)" "$APP" >> "$ENV_FILE"
  fi
  local dbpass; dbpass=$(grep -m1 '^DB_PASSWORD=' "$ENV_FILE" | cut -d"'" -f2)
  mysql_root <<SQL
CREATE DATABASE IF NOT EXISTS \`$APP\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '$APP'@'%' IDENTIFIED BY '$dbpass';
ALTER USER '$APP'@'%' IDENTIFIED BY '$dbpass';
GRANT ALL PRIVILEGES ON \`$APP\`.* TO '$APP'@'%';
FLUSH PRIVILEGES;
SQL
  echo "Done."

  say "[3/6] Copying the API's settings from Railway"
  if ! grep -q '^JWT_SECRET=' "$ENV_FILE"; then
    echo "In Railway, open the KAD project and use its API (backend / server) service for the next step."
    echo "Tip: in the Raw Editor, the JSON tab copies long values (like FCM_SERVICE_ACCOUNT_JSON) most safely."
    stack import "$APP"
  else
    echo "Already done."
  fi
  allow_origin "https://$DOMAIN"

  say "[4/6] The website's own settings"
  if [ -f "$WEB_ENV" ]; then echo "Already done (change later with: bash $HERE/install.sh web-env)."; else cmd_web_env; fi

  say "[5/6] Copying the database from Railway"
  read -r -p "Copy KAD's database from Railway now? (y/n) " yn </dev/tty
  case "$yn" in
    [Yy]*) stack db-copy "$APP" ;;
    *) echo "Skipped. Run later: stack db-copy $APP" ;;
  esac

  say "[6/6] Building and starting KAD Marketplace (5-10 minutes the first time)"
  stack deploy "$APP"
  for _ in $(seq 1 60); do curl -fs -o /dev/null --max-time 10 "https://$DOMAIN/api/health" && break; sleep 5; done
  echo
  if curl -fs -o /dev/null --max-time 10 "https://$DOMAIN/api/health"; then
    ok "All done. KAD Marketplace is live at: https://$DOMAIN"
  else
    warn "KAD is starting. Open https://$DOMAIN in a minute. If it does not load, run: stack logs $APP"
  fi
  echo "Daily database backups are automatic (stack backup, 02:30)."
}

case "${1:-install}" in
  install) cmd_install ;;
  web-env) cmd_web_env ;;
  *) echo "Usage: bash install.sh [install|web-env]"; exit 1 ;;
esac
