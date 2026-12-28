# Deploy: AWS EC2 + Cloudflare

Cloudflare Workers can't run this (Wisp needs raw outbound TCP to arbitrary sites), so the Node server runs on
AWS and Cloudflare sits in front for DNS, TLS, DDoS protection and caching of static files.

## 1. Cloudflare Tunnel (recommended: no open ports, real client IPs)
1. Zero Trust -> Networks -> Tunnels -> Create tunnel (Cloudflared). Copy the **token**.
2. Public hostname: `proxy.yourdomain.com` -> Service `HTTP` -> `app:3000`.

## 2. EC2
- Instance: t3.small / t4g.small minimum (2 GB RAM). Ubuntu or Amazon Linux 2023. Put it in a **public subnet** (it needs outbound internet).
- Security group: **no inbound rules** needed. Use SSM Session Manager, or allow SSH from your IP only.
- **Require IMDSv2 and hop limit 1** (Instance settings -> Modify instance metadata options). The proxy already blocks
  169.254.169.254, this is the second lock so a container can never read the instance's IAM credentials.
- Give the instance **no IAM role** (or a minimal one). It is a public proxy; assume it can be abused.

```bash
bash deploy/ec2-setup.sh          # once, then log out/in
cp .env.example .env && nano .env # paste TUNNEL_TOKEN
nano ai.env                        # AI, GIF and moderator keys (see ai.env.example), then: chmod 600 ai.env
docker compose up -d --build
docker compose logs -f
```
Visit `https://proxy.yourdomain.com`. Update later with `docker compose up -d --build`.

Only `cloudflared` receives `TUNNEL_TOKEN`; the app container gets just the settings it reads (see `docker-compose.yml`). If you add a new
setting to `.env`, also add its name under `app.environment`, or the app will not see it.

### Verify the deployment
```bash
node scripts/check-cloudflare.mjs https://proxy.yourdomain.com
```
It checks the page is served through Cloudflare, `/api/*` is not cached, engine files and `/wisp/` WebSockets work, and the
cloud and game catalogs respond. Fix every FAIL it prints using section 3 below.

## 3. Cloudflare dashboard settings
- Network: **WebSockets = On** (default). Wisp uses `/wisp/`. The server enables TCP keep-alive on every Wisp socket (that only covers the origin side, it does not send traffic through Cloudflare). If long-idle games drop, check this setting first.
- Speed/Optimization: turn **Rocket Loader off** and **Email Address Obfuscation off** (they rewrite page scripts and break Scramjet).
- Security: **Bot Fight Mode off** for this hostname, or add a skip rule for `/wisp/*`; it can reject WebSocket clients.
- Caching -> Cache Rules: **Bypass cache** for `/api/*` and `/wisp/*` (the server also sends `no-store`).
  Add an "Eligible for cache" rule for Halo Engine service hostname (`.wasm` is not cached by default).
- Strongly recommended: put **Cloudflare Access** (Zero Trust -> Access -> Applications) in front of the hostname.
  An open proxy gets found and abused quickly, and Cloudflare may suspend zones that serve open proxies.

## Without a tunnel (Elastic IP)
Security group: allow 443 only from Cloudflare's published ranges (https://www.cloudflare.com/ips/), run Caddy/nginx with a
Cloudflare Origin CA cert, set SSL mode **Full (strict)**, and keep `BEHIND_CLOUDFLARE=1` **only** if that lock-down is real.
With an ALB in the path set `TRUST_PROXY_HOPS=2`.

## Cost / capacity notes
- AWS bills outbound data (~$0.09/GB after the free tier). Video through a proxy adds up fast; set a billing alarm.
- Defaults allow 120 Wisp connections total, 8 per IP (`WISP_MAX_CONNECTIONS` / `WISP_MAX_PER_IP`); `.env.example` raises them for a 2 GB box.
- `/api/health` shows memory and uptime.
