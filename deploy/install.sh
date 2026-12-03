#!/usr/bin/env bash
# Installs or updates VolvoSmart on a Raspberry Pi (64-bit Raspberry Pi OS / Debian).
# Run from the unpacked release folder:   sudo bash install.sh
# Safe to run again for updates: users, keys and settings are kept.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
APP_DIR=/opt/volvosmart
CONF_DIR=/etc/volvosmart
SERVICE=volvosmart

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf '\033[31mError: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run with sudo: sudo bash install.sh"
[ "$(uname -m)" = "aarch64" ] || die "this build is for 64-bit ARM (aarch64), but this system is $(uname -m). Install 64-bit Raspberry Pi OS."
[ -f "$HERE/app/VolvoSmart.Api" ] || die "app/VolvoSmart.Api not found next to install.sh – unpack the whole release first."
command -v systemctl >/dev/null || die "systemd is required."

say "1/5 Service user"
if ! id "$SERVICE" >/dev/null 2>&1; then
  useradd --system --no-create-home --home-dir /var/lib/volvosmart --shell /usr/sbin/nologin "$SERVICE"
  echo "Created system user '$SERVICE' (cannot log in)."
else
  echo "User '$SERVICE' already exists."
fi

say "2/5 Application files -> $APP_DIR/app"
install -d -o root -g root -m 0755 "$APP_DIR"
rm -rf "$APP_DIR/app.new"
cp -a "$HERE/app" "$APP_DIR/app.new"
chown -R root:root "$APP_DIR/app.new"
chmod -R u=rwX,go=rX "$APP_DIR/app.new"
chmod 0755 "$APP_DIR/app.new/VolvoSmart.Api"
# The service runs as 'volvosmart' and cannot modify its own program files.
if systemctl is-active --quiet "$SERVICE"; then systemctl stop "$SERVICE"; fi
rm -rf "$APP_DIR/app.old"
[ -d "$APP_DIR/app" ] && mv "$APP_DIR/app" "$APP_DIR/app.old"
mv "$APP_DIR/app.new" "$APP_DIR/app"
rm -rf "$APP_DIR/app.old"

say "3/5 Settings in $CONF_DIR"
install -d -o root -g root -m 0755 "$CONF_DIR"
if [ ! -f "$CONF_DIR/volvosmart.env" ]; then
  cat > "$CONF_DIR/volvosmart.env" <<'EOF'
# VolvoSmart settings. Restart after changes: sudo systemctl restart volvosmart
# Every setting in appsettings.json can be set here, with ':' written as '__'.

#VolvoSmart__Vehicle__Name=Volvo 945
#VolvoSmart__Vehicle__Registration=ABC 123
#VolvoSmart__Vehicle__ModelYear=1997
#VolvoSmart__Vehicle__DefaultRunTimeMinutes=30
EOF
  chmod 0644 "$CONF_DIR/volvosmart.env"
  echo "Created $CONF_DIR/volvosmart.env"
else
  echo "Keeping existing $CONF_DIR/volvosmart.env"
fi

say "4/5 systemd service and 'volvosmart' command"
install -o root -g root -m 0644 "$HERE/volvosmart.service" /etc/systemd/system/volvosmart.service
install -o root -g root -m 0755 "$HERE/volvosmart" /usr/local/bin/volvosmart
systemctl daemon-reload
systemctl enable --quiet "$SERVICE"
systemctl restart "$SERVICE"

say "5/5 Checking that the server answers"
ok=""
for _ in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:5080/healthz >/dev/null 2>&1; then ok=1; break; fi
  sleep 1
done
if [ -z "$ok" ]; then
  journalctl -u "$SERVICE" -n 40 --no-pager || true
  die "the server did not start. The log is above (more: journalctl -u volvosmart)."
fi
echo "VolvoSmart is running on http://127.0.0.1:5080 (only reachable from this Pi)."

say "Next steps"
if [ ! -s /var/lib/volvosmart/users.json ] || [ "$(cat /var/lib/volvosmart/users.json)" = "[]" ]; then
  echo "  • Create your account:     sudo volvosmart user add <name>"
fi
if command -v tailscale >/dev/null 2>&1; then
  echo "  • Publish to your tailnet: sudo tailscale serve --bg 5080   (only once)"
  echo "    Then open the https://…ts.net address it prints, on your iPhone."
else
  echo "  • Install Tailscale:       curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up"
  echo "    then:                    sudo tailscale serve --bg 5080"
fi
if [ ! -f /etc/volvosmart/mqtt.env ]; then
  echo "  • Connect the real car:    sudo volvosmart mqtt <broker-host> <username>   (docs/mqtt-contract.md)"
fi
echo "  Full guide: docs/raspberry-pi.md"
