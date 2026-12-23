#!/usr/bin/env bash
# Installs LoomOS next to your existing desktop. Safe to run again to update.
# Does not touch partitions, the boot loader, or your own user.
# Paths that get removed are written out in full on purpose.
set -euo pipefail

ELECTRON=45.8.2
SHA256=fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3
here="$(cd "$(dirname "$0")" && pwd)"

die() { echo "Stopped: $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "run this with sudo"
[ "$(uname -m)" = x86_64 ] || die "this prototype is built for x86_64"
command -v apt-get >/dev/null || die "this script expects Ubuntu or Debian"
[ "$here" != /opt/loomos ] || die "run this from the folder you unpacked, not from /opt/loomos"

echo "1/4  Installing the full-screen layer and libraries"
apt-get update -qq
asound=libasound2t64
apt-cache show "$asound" >/dev/null 2>&1 || asound=libasound2
apt-get install -y -qq cage curl unzip pipewire pipewire-pulse wireplumber \
  libnss3 libgbm1 libgtk-3-0 libxss1 "$asound" >/dev/null

echo "2/4  Installing LoomOS in /opt/loomos"
mkdir -p /opt/loomos
if [ "$(tr -d v 2>/dev/null </opt/loomos/electron/version || true)" != "$ELECTRON" ]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "${tmp:?}"' EXIT
  curl -fL --progress-bar -o "$tmp/electron.zip" \
    "https://github.com/electron/electron/releases/download/v$ELECTRON/electron-v$ELECTRON-linux-x64.zip"
  echo "$SHA256  $tmp/electron.zip" | sha256sum -c --quiet || die "the Electron download is damaged"
  mkdir "$tmp/electron"
  unzip -q "$tmp/electron.zip" -d "$tmp/electron"
  rm -rf /opt/loomos/electron
  mv "$tmp/electron" /opt/loomos/electron
fi
rm -rf /opt/loomos/app /opt/loomos/system
cp -r "$here/app" "$here/system" "$here/package.json" /opt/loomos/
chown -R root:root /opt/loomos
chmod -R u=rwX,go=rX /opt/loomos
chmod 755 /opt/loomos/system/loomos-session
chmod 4755 /opt/loomos/electron/chrome-sandbox   # keeps Chromium's sandbox on

echo "3/4  Adding LoomOS to the login screen"
install -D -m 644 /opt/loomos/system/loomos.desktop /usr/share/wayland-sessions/loomos.desktop

echo "4/4  Creating the user 'loom'"
if ! id loom >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash --comment "LoomOS" loom
  chmod 700 /home/loom
fi
if [ "$(passwd -S loom | cut -d' ' -f2)" != P ]; then
  echo "     Choose a password for 'loom':"
  passwd loom
fi
# Make LoomOS the session this user gets by default.
mkdir -p /var/lib/AccountsService/users
printf '[User]\nSession=loomos\nSystemAccount=false\n' > /var/lib/AccountsService/users/loom
systemctl try-restart accounts-daemon 2>/dev/null || true

echo
echo "Done. Log out, choose the user LoomOS, and log in."
echo "Way out: Ctrl+Alt+Q"
