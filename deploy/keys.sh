#!/usr/bin/env bash
# Saves the JsonAI and Linklet keys on this server, and a FreeDNS name of your own. Asks for each, tests it, and restarts the
# site. Press Enter to skip one.
#   bash ~/app/deploy/keys.sh
set -euo pipefail
APP="${APP:-$HOME/app}"; SERVICE="${SERVICE:-mathhacks}"; cd "$APP"; touch .env; chmod 600 .env; [ -z "$(tail -c1 .env)" ] || echo >> .env; changed=0
J="${JSONAI_BASE_URL:-https://moderationmodels.site/v1}"; L="${LINKLET_BASE_URL:-https://api.linklet.workers.dev/v1}"; port=$(sed -n 's/^PORT=//p' .env | tail -1); port="${port:-3000}"; exec 3< "${TTY:-/dev/tty}"
secret() { echo "$1" >&2; local k=""; read -rs k <&3 || true; echo >&2; printf %s "$k" | tr -d '[:space:]'; }
keep() { sed -i "/^$1=/d" .env; printf '%s=%s\n' "$1" "$2" >> .env; changed=1; }
# Keys go to curl through its standard input, never on a command line where other programs could read them.
k=$(secret "Paste the JsonAI key and press Enter (nothing shows while you paste; just Enter skips it):")
if [ -n "$k" ]; then
  if [[ ! "$k" =~ ^[A-Za-z0-9_-]{16,200}$ ]]; then echo "That doesn't look like a key, so it wasn't saved."; else
    c=$(printf 'url = "%s/moderations"\nheader = "Authorization: Bearer %s"\nheader = "Content-Type: application/json"\ndata = "{\\"model\\":\\"ivy-text\\",\\"input\\":[{\\"type\\":\\"text\\",\\"text\\":\\"hello there\\"}]}"\n' "$J" "$k" | curl -sS -m 25 -K - -o /dev/null -w '%{http_code}' || true)
    case "$c" in 200|429|503) keep JSONAI_API_KEY "$k"; echo "JsonAI: saved (it answered $c).";; *) echo "JsonAI didn't accept that key ($c), so it wasn't saved.";; esac
  fi
fi
k=$(secret "Paste the Linklet key and press Enter (just Enter skips it):")
if [ -n "$k" ]; then
  if [[ ! "$k" =~ ^[A-Za-z0-9_-]{16,200}$ ]]; then echo "That doesn't look like a key, so it wasn't saved."; else
    c=$(printf 'url = "%s/drops/daily"\nheader = "Authorization: Bearer %s"\n' "$L" "$k" | curl -sS -m 25 -K - -o /dev/null -w '%{http_code}' || true)
    case "$c" in 401|403|000) echo "Linklet didn't accept that key ($c), so it wasn't saved.";; *) keep LINKLET_API_KEY "$k"; echo "Linklet: saved (it answered $c).";; esac
  fi
fi
unset k
# Link Gen gives this name out as a FreeDNS link, and the one-file version tries it too. The site checks it first.
echo "A FreeDNS name of your own that points at this server, like yourname.mooo.com (just Enter skips it):"; n=""; read -r n <&3 || true; n=$(printf %s "$n" | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]' | sed -E 's#^https?://##; s#[/?].*$##')
if [ -n "$n" ]; then
  if [[ ! "$n" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$ ]]; then echo "That doesn't look like a name, so it wasn't saved."; else
    echo "Looking at $n. The first time can take a minute."; r=$(curl -s -m 110 -H 'Content-Type: application/json' -d "{\"name\":\"$n\"}" "localhost:$port/api/links/mine" || true)
    case "$r" in
      *'"works":true'*) had=$(sed -n 's/^LINKS_NAMES=//p' .env | tail -1); case ",$had," in *",$n,"*) echo "$n was saved before.";; *) keep LINKS_NAMES "${had:+$had,}$n"; echo "$n: saved, it opens the site.";; esac;;
      *'"works":false'*) echo "$n leads here, but it doesn't open yet. Run this again in a few minutes.";;
      *'"error":"'*) sed -E 's/.*"error":"([^"]*)".*/\1/' <<< "$r";;
      *) echo "The site didn't answer, so the name wasn't checked.";;
    esac
  fi
fi
[ "$changed" = 1 ] || { echo "Nothing was changed."; exit 0; }
sudo systemctl restart "$SERVICE"
for i in $(seq 1 40); do [ "$(curl -s -m 2 "localhost:$port/healthz")" = ok ] && { echo "DONE: the site runs with the new settings."; exit 0; }; sleep 1; done; echo "The site didn't start again. See: sudo journalctl -u $SERVICE -n 25"; exit 1
