#!/usr/bin/env bash
# Brings the copy on an Ubuntu server (~/app, service "mathhacks") up to date with GitHub. Settings, keys and chat stay.
#   cd ~/app && git fetch -q --depth 1 origin main && git show FETCH_HEAD:deploy/aws-update.sh | bash
# With "wall" at the end (... | bash -s wall) websites also get an address of their own: port 8443 on this server, through
# Caddy. Open TCP port 8443 in the server's AWS security group first.
set -euo pipefail
APP="${APP:-$HOME/app}"; SERVICE="${SERVICE:-mathhacks}"; CADDY="${CADDY:-/etc/caddy/Caddyfile}"; cd "$APP"
say() { echo "== $*"; }
[ "$(df --output=avail -m . | tail -1)" -gt 350 ] || { echo "STOP: less than 350 MB free on the disk. Delete ~/app-old if it is still there."; exit 1; }
git rev-parse -q --verify FETCH_HEAD >/dev/null || git fetch -q --depth 1 origin main
touch .env; chmod 600 .env; [ -z "$(tail -c1 .env)" ] || echo >> .env
# Up to 7.2 the key for Movies was written in the code. It moves to .env, where keys belong.
if ! grep -qE '^TMDB_(TOKEN|API_KEY)=' .env; then
  old=$(sed -n 's/^const TMDB_FALLBACK = "\([^"]*\)".*/\1/p' lib/extras.js 2>/dev/null | head -1 || true)
  [ -z "$old" ] || { printf 'TMDB_TOKEN=%s\n' "$old" >> .env; say "moved the Movies key to .env"; }
fi
before=$(git rev-parse HEAD); say "getting the new version"; git reset -q --hard FETCH_HEAD
say "installing"; npm install --omit=dev --no-audit --no-fund --loglevel=error; git checkout -q -- package-lock.json || true
if [ "${1:-}" = wall ]; then
  if grep -q ':8443' "$CADDY"; then say "Caddy already answers on 8443"; else
    sudo cp "$CADDY" "$CADDY.before-8443"
    sudo sed -i -E '0,/^([0-9]{1,3}(\.[0-9]{1,3}){3}|[a-z0-9-]+(\.[a-z0-9-]+)+) \{/s//\1, \1:8443 {/' "$CADDY"
    if grep -q ':8443' "$CADDY" && sudo caddy validate --config "$CADDY" --adapter caddyfile >/dev/null 2>&1; then sudo systemctl reload caddy; say "Caddy answers on 8443 too"; else sudo cp "$CADDY.before-8443" "$CADDY"; echo "Caddy's settings didn't take 8443, so they are back as they were."; exit 1; fi
  fi
  sed -i '/^VIEW_PUBLIC_PORT=/d' .env; echo 'VIEW_PUBLIC_PORT=8443' >> .env
fi
say "starting"; sudo systemctl restart "$SERVICE"
port=$(sed -n 's/^PORT=//p' .env | tail -1); port="${port:-3000}"
for i in $(seq 1 40); do [ "$(curl -s -m 2 "localhost:$port/healthz")" = ok ] && { echo "DONE: version $(curl -s "localhost:$port/api/health" | sed 's/.*"version":"\([^"]*\)".*/\1/') is running."; exit 0; }; sleep 1; done
echo "It didn't start, so the version from before is going back."; git reset -q --hard "$before"; npm install --omit=dev --no-audit --no-fund --loglevel=error; sudo systemctl restart "$SERVICE"; sudo journalctl -u "$SERVICE" -n 25 --no-pager; exit 1
