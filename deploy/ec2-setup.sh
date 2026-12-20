#!/usr/bin/env bash
# Amazon Linux 2023: installs Docker + Compose. Run once as ec2-user:  bash deploy/ec2-setup.sh
set -euo pipefail
sudo dnf install -y docker
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
sudo mkdir -p /usr/local/lib/docker/cli-plugins
ARCH=$(uname -m)   # x86_64 or aarch64 (Graviton works too)
sudo curl -fsSL "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-${ARCH}" \
  -o /usr/local/lib/docker/cli-plugins/docker-compose
sudo chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
# --- Network tuning for a proxy host (BBR congestion control + bigger buffers) ---------------------------------
# BBR keeps throughput high on lossy/long paths (school Wi-Fi, mobile) where the default CUBIC collapses, and the
# larger socket buffers let a single tunnelled download fill the link. Harmless if a key is unsupported.
sudo modprobe tcp_bbr 2>/dev/null || true
sudo tee /etc/sysctl.d/99-mathhacks-net.conf >/dev/null <<'SYS'
net.core.default_qdisc = fq
net.ipv4.tcp_congestion_control = bbr
net.core.rmem_max = 16777216
net.core.wmem_max = 16777216
net.ipv4.tcp_rmem = 4096 131072 16777216
net.ipv4.tcp_wmem = 4096 65536 16777216
net.ipv4.tcp_slow_start_after_idle = 0
net.ipv4.tcp_mtu_probing = 1
net.ipv4.tcp_fastopen = 3
net.ipv4.tcp_tw_reuse = 1
net.ipv4.ip_local_port_range = 1024 65535
net.core.somaxconn = 4096
fs.file-max = 1048576
SYS
sudo sysctl --system >/dev/null 2>&1 || true
echo "TCP congestion control now: $(sysctl -n net.ipv4.tcp_congestion_control 2>/dev/null || echo unknown)"
echo "Done. Log out and back in (docker group), then: cp .env.example .env && nano .env && docker compose up -d --build"
