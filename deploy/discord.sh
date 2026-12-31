#!/usr/bin/env bash
# Joins a channel of your Discord server to the site's chat with a bot. Asks for two things, tests them, restarts the site.
#   bash ~/app/deploy/discord.sh          set it up (or change it)
#   bash ~/app/deploy/discord.sh off      take it away again
# Before: discord.com/developers/applications > New Application > Bot. There, turn on "Message Content Intent" and copy the token.
set -euo pipefail
APP="${APP:-$HOME/app}"; SERVICE="${SERVICE:-mathhacks}"; API="${DISCORD_API:-https://discord.com/api/v10}"; cd "$APP"; touch .env; chmod 600 .env
[ -z "$(tail -c1 .env)" ] || echo >> .env
clear_old() { sed -i -E '/^DISCORD_(BOT_TOKEN|CHANNEL_ID)=/d' .env; }
restart() { sudo systemctl restart "$SERVICE"; port=$(sed -n 's/^PORT=//p' .env | tail -1); port="${port:-3000}"; for i in $(seq 1 40); do [ "$(curl -s -m 2 "localhost:$port/healthz")" = ok ] && return 0; sleep 1; done; echo "The site didn't start. See: sudo journalctl -u $SERVICE -n 25"; exit 1; }
if [ "${1:-}" = off ]; then clear_old; restart; echo "DONE: Discord is disconnected."; exit 0; fi
# The token goes to curl through a file only this script sees, never on a command line.
ask() { printf 'header = "Authorization: Bot %s"\nurl = "%s%s"\n' "$token" "$API" "$1" | curl -sS -m 20 -K - -w '\n%{http_code}'; }
field() { grep -oE "\"$1\": ?(\"[^\"]*\"|[0-9]+)" | head -1 | sed -E 's/^[^:]+: ?"?//; s/"$//'; }
echo "Paste the bot's token and press Enter. You won't see it while you paste."; read -rs token < /dev/tty; echo; token=$(printf %s "$token" | tr -d '[:space:]')
[[ "$token" =~ ^[A-Za-z0-9._-]{20,120}$ ]] || { echo "STOP: that doesn't look like a bot token. Nothing was changed."; exit 1; }
r=$(ask /applications/@me); [ "$(tail -1 <<< "$r")" = 200 ] || { echo "STOP: Discord doesn't accept that token. On the Bot page press Reset Token, copy the new one and run this again. Nothing was changed."; exit 1; }
app=$(head -n -1 <<< "$r" | field id); flags=$(head -n -1 <<< "$r" | field flags); flags="${flags:-0}"
if [ $(( flags & (262144 | 524288) )) = 0 ]; then echo "STOP: turn on \"Message Content Intent\" on the Bot page (and save), then run this again. Without it the bot can't read messages. Nothing was changed."; exit 1; fi
echo "Now the channel: in Discord right-click it, choose Copy Link, paste it here and press Enter."; read -r link < /dev/tty
channel=$(grep -oE '[0-9]{16,21}/?[[:space:]]*$' <<< "$link" | tr -dc 0-9 || true); [ -n "$channel" ] || { echo "STOP: that isn't a channel link. Nothing was changed."; exit 1; }
invite="https://discord.com/oauth2/authorize?client_id=$app&scope=bot&permissions=536939520"
for try in 1 2 3; do
  r=$(ask "/channels/$channel"); [ "$(tail -1 <<< "$r")" = 200 ] && break
  [ $try = 3 ] && { echo "STOP: the bot still can't see that channel. If it is a private channel, give the bot access to it. Nothing was changed."; exit 1; }
  echo "The bot isn't in your server yet. Open this link, pick your server and press Authorize:"; echo; echo "  $invite"; echo; echo "Then press Enter here."; read -r _ < /dev/tty
done
name=$(head -n -1 <<< "$r" | field name); clear_old; printf 'DISCORD_BOT_TOKEN=%s\nDISCORD_CHANNEL_ID=%s\n' "$token" "$channel" >> .env; unset token
echo "Starting the site again"; restart
for i in $(seq 1 15); do s=$(curl -s "localhost:$port/api/discord"); grep -q '"ready":true' <<< "$s" && { e=$(field error <<< "$s"); [ -z "$e" ] || echo "Note: $e"; echo "DONE: #$name is now in the site's Chat. Write something in Discord and look."; exit 0; }; sleep 1; done
echo "The site runs, but the bot isn't connected yet: $s"; exit 1
