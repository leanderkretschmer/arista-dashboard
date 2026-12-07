# Arista Dashboard

Weboberfläche für einen Arista-Switch (entwickelt an einem DCS-7050TX-64 mit EOS 4.20). Sie zeigt Ports, VLANs, LAGs, Clients, Nachbarn, Systemzustand und Logs und stellt Ports, VLANs und Port-Channels visuell ein. Das Backend übersetzt jede Änderung in EOS-Befehle und sendet sie per SSH an den Switch.

## Wie Änderungen ablaufen

1. Die Oberfläche schickt eine strukturierte Änderung an das Backend. Freitext erreicht den Switch nur als geprüfter Name.
2. Das Backend spielt die Befehle in eine EOS-Konfigurations-Session ein und liest den Diff zur laufenden Konfiguration.
3. Der Dialog zeigt Befehle und Diff. Erst „Anwenden“ committet die Session. Lehnt der Switch einen Befehl ab, wird sie verworfen.
4. „Konfiguration speichern“ führt `copy running-config startup-config` aus.

Management-Port, Benutzer, Reload und Firmware lassen sich über das Dashboard nicht ändern.

## Aufbau

- `server/`: Node.js (Express, ssh2). API, Login, Befehlserzeugung.
- `web/`: React mit Vite. Wird nach `web/dist` gebaut und vom Server ausgeliefert.
- `deploy/`: Installer und systemd-Unit für einen Debian-Container.

## Installation (Debian 13)

```bash
cd web && npm ci && npx vite build && cd ..
# server/, web/dist/ und deploy/ nach /opt/arista-dash kopieren, dann als root:
bash /opt/arista-dash/deploy/install.sh <IP-des-Dashboards> <SHA256-Fingerabdruck-des-Switch-Host-Keys> <IP-des-Switches>
arista-dash-passwd
```

Der Installer legt einen eigenen Dienstbenutzer, ein selbstsigniertes TLS-Zertifikat und einen eigenen SSH-Schlüssel an und gibt dessen öffentlichen Teil aus. Diesen trägst du auf dem Switch bei einem Benutzer mit Privilege 15 ein (EOS 4.20):

```text
username dashboard privilege 15 role network-admin secret <eigenes-Passwort>
username dashboard sshkey ssh-ed25519 AAAA...
```

Den Fingerabdruck des Switches liest du mit `ssh-keyscan -t ed25519 <switch> | ssh-keygen -lf -`.

## Konfiguration

Umgebungsvariablen in `/etc/arista-dash.env`: `SWITCH_HOST`, `SWITCH_USER`, `SWITCH_KEY`, `SWITCH_HOSTKEY_SHA256`, `PORT`, `BIND`, `DATA_DIR`, `WEB_DIR`.

## Sicherheit

- Login mit scrypt-Hash, Sperre nach fünf Fehlversuchen, Sitzungs-Cookie nur über HTTPS.
- Der Host-Key des Switches ist festgenagelt.
- Schlüssel, Passwort-Hash und Zertifikat liegen nur im Datenverzeichnis des Servers und gehören nicht ins Repo.
