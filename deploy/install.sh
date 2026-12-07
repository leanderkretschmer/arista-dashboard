#!/bin/bash
# Installation im Container. Erwartet das entpackte Paket unter /opt/arista-dash (server/, web/dist/, deploy/).
set -euo pipefail
IP="${1:?Container-IP als erstes Argument}"
HOSTKEY="${2:?SHA256-Fingerabdruck des Switch-Host-Keys als zweites Argument}"
SWITCH="${3:?IP oder Hostname des Switches als drittes Argument}"

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq nodejs npm openssl ca-certificates openssh-client >/dev/null

id arista-dash >/dev/null 2>&1 || useradd --system --home /var/lib/arista-dash --shell /usr/sbin/nologin arista-dash
install -d -m 700 -o arista-dash -g arista-dash /var/lib/arista-dash /var/lib/arista-dash/tls

# Eigener SSH-Schlüssel für den Zugriff auf den Switch (wird nur hier erzeugt, verlässt den Container nicht).
if [ ! -f /var/lib/arista-dash/id_ed25519 ]; then
  runuser -u arista-dash -- ssh-keygen -q -t ed25519 -N '' -C arista-dash@"$(hostname)" -f /var/lib/arista-dash/id_ed25519
fi

# Selbstsigniertes TLS-Zertifikat (10 Jahre) für die IP und den Hostnamen.
if [ ! -f /var/lib/arista-dash/tls/cert.pem ]; then
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 3650 \
    -subj "/CN=$(hostname)" -addext "subjectAltName=IP:${IP},DNS:$(hostname)" \
    -keyout /var/lib/arista-dash/tls/key.pem -out /var/lib/arista-dash/tls/cert.pem 2>/dev/null
  chown arista-dash:arista-dash /var/lib/arista-dash/tls/*.pem
  chmod 600 /var/lib/arista-dash/tls/key.pem
fi

cat > /etc/arista-dash.env <<EOF
PORT=443
BIND=0.0.0.0
DATA_DIR=/var/lib/arista-dash
WEB_DIR=/opt/arista-dash/web/dist
SWITCH_HOST=${SWITCH}
SWITCH_USER=dashboard
SWITCH_KEY=/var/lib/arista-dash/id_ed25519
SWITCH_HOSTKEY_SHA256=${HOSTKEY}
NODE_ENV=production
EOF
chmod 644 /etc/arista-dash.env

cd /opt/arista-dash/server && npm ci --omit=dev --no-audit --no-fund --silent
chown -R root:root /opt/arista-dash

cat > /usr/local/bin/arista-dash-passwd <<'EOF'
#!/bin/sh
# Setzt Benutzername und Passwort für die Dashboard-Anmeldung.
exec runuser -u arista-dash -- env DATA_DIR=/var/lib/arista-dash /usr/bin/node /opt/arista-dash/server/src/set-password.js "$@"
EOF
chmod 755 /usr/local/bin/arista-dash-passwd
ln -sf /usr/local/bin/arista-dash-passwd /usr/sbin/arista-dash-passwd  # pct enter hat /usr/local/bin nicht im PATH

install -m 644 /opt/arista-dash/deploy/arista-dash.service /etc/systemd/system/arista-dash.service
systemctl daemon-reload
systemctl enable --now arista-dash
sleep 2
systemctl --no-pager --lines=5 status arista-dash | tail -6
echo
echo "Öffentlicher Schlüssel für den Switch:"
cat /var/lib/arista-dash/id_ed25519.pub
