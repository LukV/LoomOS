#!/usr/bin/env bash
# Installs LoomOS next to your existing desktop. Run it again, or a newer one, to update: the previous LoomOS is kept.
# Does not touch partitions, the boot loader, any other user, or her world.
# Paths that get removed are written out in full on purpose.
set -euo pipefail

ELECTRON=45.8.2
SHA256=fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3
here="$(cd "$(dirname "$0")" && pwd)"

die() { echo "Stopped: $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "run this with sudo"
[ "$(uname -m)" = x86_64 ] || die "this is built for x86_64"
command -v apt-get >/dev/null || die "this script expects Ubuntu or Debian"
[ -f "$here/core/serve.js" ] || die "run this from the folder you unpacked"
case "$here/" in /opt/loomos/*) die "run this from the folder you unpacked, not from /opt/loomos" ;; esac
if id loom >/dev/null 2>&1 && [ "$(getent passwd loom | cut -d: -f5 | cut -d, -f1)" != LoomOS ]; then
  die "there is already a user 'loom' on this computer that is not from LoomOS"
fi

echo "1/4  The full-screen layer and libraries"
have() { dpkg-query -W -f='${db:Status-Abbrev}' "$1" 2>/dev/null | grep -q '^ii'; }
missing=()
for p in cage foot nodejs procps fonts-dejavu-core pipewire pipewire-pulse wireplumber libnss3 libgbm1 libgl1-mesa-dri libegl1 libxss1; do
  have "$p" || missing+=("$p")
done
for p in libgtk-3-0 libasound2; do have "${p}t64" || have "$p" || missing+=("$p"); done
# An update that needs nothing new works without internet.
if [ ${#missing[@]} -gt 0 ]; then
  apt-get update -qq
  # Ubuntu 24.04 gave these two another name.
  for i in "${!missing[@]}"; do
    case "${missing[$i]}" in libgtk-3-0|libasound2) if apt-cache show "${missing[$i]}t64" >/dev/null 2>&1; then missing[i]="${missing[$i]}t64"; fi ;; esac
  done
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends "${missing[@]}" >/dev/null
  # foot comes with a server that would start in the desktop of everyone here. LoomOS only needs the program.
  case " ${missing[*]} " in *" foot "*) systemctl --global disable foot-server.service foot-server.socket 2>/dev/null || true ;; esac
fi

echo "2/4  LoomOS in /opt/loomos"
parts=(app core terminal system package.json)
version_of() { sed -n 's/^ *"version": *"\([0-9A-Za-z.]*\)".*/\1/p' "$1"; }
version="$(version_of "$here/package.json")"
[ -n "$version" ] || die "this folder does not say which version it is"
# The name of its folder says what is in it, so installing the same again changes nothing.
print="$({ tar -C "$here" --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode=u=rwX,go=rX -cf - "${parts[@]}"; echo "$ELECTRON"; } | sha256sum | cut -c1-8)"
new="versions/$version-$print"
mkdir -p /opt/loomos/versions /opt/loomos/bin

# 0.3.0 had one place for everything, so an update threw the old one away. Give it a place of its own first.
if [ -d /opt/loomos/app ] && [ -x /opt/loomos/electron/electron ]; then
  old="versions/$(version_of /opt/loomos/package.json)-single"
  was="$(tr -d v </opt/loomos/electron/version)"
  mv /opt/loomos/electron /opt/loomos/electron-old
  mkdir /opt/loomos/electron
  mv /opt/loomos/electron-old "/opt/loomos/electron/$was"
  mkdir -p "/opt/loomos/$old/system"
  mv /opt/loomos/app /opt/loomos/package.json "/opt/loomos/$old/"
  rm -rf /opt/loomos/system
  cp "$here/system/session" "/opt/loomos/$old/system/session"
  chmod 755 "/opt/loomos/$old/system/session"
  ln -sfn "../../electron/$was" "/opt/loomos/$old/electron"
  ln -sfn "$old" /opt/loomos/current
fi
mkdir -p /opt/loomos/electron

tmp="$(mktemp -d /opt/loomos/.new.XXXXXX)"
trap 'rm -rf "${tmp:?}"' EXIT
if [ ! -d "/opt/loomos/electron/$ELECTRON" ]; then
  if [ -d "$here/electron" ]; then
    cp -r "$here/electron" "$tmp/electron"
  else
    if ! have curl || ! have unzip; then apt-get install -y -qq --no-install-recommends curl ca-certificates unzip >/dev/null; fi
    curl -fL --progress-bar -o "$tmp/electron.zip" \
      "https://github.com/electron/electron/releases/download/v$ELECTRON/electron-v$ELECTRON-linux-x64.zip"
    echo "$SHA256  $tmp/electron.zip" | sha256sum -c --quiet || die "the Electron download is damaged"
    unzip -q "$tmp/electron.zip" -d "$tmp/electron"
  fi
  [ "$(tr -d v <"$tmp/electron/version")" = "$ELECTRON" ] || die "the graphical layer in this folder is not version $ELECTRON"
  chown -R root:root "$tmp/electron"
  chmod -R u=rwX,go=rX "$tmp/electron"
  chmod 4755 "$tmp/electron/chrome-sandbox"   # keeps Chromium's sandbox on
  mv "$tmp/electron" "/opt/loomos/electron/$ELECTRON"
fi

mkdir "$tmp/v"
for p in "${parts[@]}" uninstall.sh; do cp -r "$here/$p" "$tmp/v/"; done
ln -s "../../electron/$ELECTRON" "$tmp/v/electron"
chown -R root:root "$tmp/v"
chmod -R u=rwX,go=rX "$tmp/v"
chmod 755 "$tmp/v" "$tmp/v/system/session" "$tmp/v/system/loomos" "$tmp/v/uninstall.sh"
# A copy that was cut off must not take the place of one that works.
for f in system/loomos system/session; do sh -n "$tmp/v/$f" || die "this LoomOS is damaged ($f)"; done
for f in core/serve.js terminal/loom.js; do /usr/bin/node --check "$tmp/v/$f" || die "this LoomOS is damaged ($f)"; done
[ -d "/opt/loomos/$new" ] || mv "$tmp/v" "/opt/loomos/$new"

point() { ln -sfn "$1" /opt/loomos/.link && mv -T /opt/loomos/.link "/opt/loomos/$2"; }   # in one step, never half
now="$(readlink /opt/loomos/current || true)"
if [ -n "$now" ] && [ "$now" != "$new" ]; then
  # Someone who stepped over the newest one is running the one before it. That is the one worth keeping.
  over=
  if id loom >/dev/null 2>&1; then over="$(runuser -u loom -- sh -c 'cat ~/.local/state/loomos/step-over 2>/dev/null' || true)"; fi
  if [ "$over" != "$now" ] || [ ! -d /opt/loomos/previous/ ]; then point "$now" previous; fi
fi
if [ "$(readlink /opt/loomos/previous || true)" = "$new" ]; then rm -f /opt/loomos/previous; fi
point "$new" current
install -m 755 "/opt/loomos/$new/system/loomos" /opt/loomos/bin/.loomos
mv /opt/loomos/bin/.loomos /opt/loomos/bin/loomos
printf '#!/bin/sh\nexec /opt/loomos/bin/loomos loom "$@"\n' >/opt/loomos/bin/loom
chmod 755 /opt/loomos /opt/loomos/bin /opt/loomos/bin/loom /opt/loomos/versions /opt/loomos/electron

# Keep two versions, and only the graphical layers they use.
keep=" $(readlink /opt/loomos/current) $(readlink /opt/loomos/previous || true) "
for d in /opt/loomos/versions/*; do
  case "$keep" in *" versions/${d##*/} "*) ;; *) rm -rf "/opt/loomos/versions/${d##*/}" ;; esac
done
for d in /opt/loomos/electron/*; do
  used=
  for l in /opt/loomos/versions/*/electron; do if [ "$(readlink -f "$l")" = "$d" ]; then used=1; fi; done
  [ -n "$used" ] || rm -rf "/opt/loomos/electron/${d##*/}"
done

echo "3/4  LoomOS on the login screen"
install -D -m 644 "/opt/loomos/$new/system/loomos.desktop" /usr/share/wayland-sessions/loomos.desktop
install -D -m 644 "/opt/loomos/$new/system/loomos-core.service" /etc/systemd/user/loomos-core.service

echo "4/4  The user 'loom'"
if ! id loom >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash --comment "LoomOS" loom
  chmod 700 /home/loom
fi
# As that user, so that nothing in that home can point these writes elsewhere.
runuser -u loom -- sh -c 'cd && mkdir -p .local/bin && ln -sfn /opt/loomos/bin/loom .local/bin/loom && { [ -e .bash_profile ] || cp "$1" .bash_profile; }' \
  - "/opt/loomos/$new/system/bash_profile"
if [ "$(passwd -S loom | cut -d' ' -f2)" != P ]; then
  echo "     Choose a password for 'loom':"
  passwd loom
fi
# Make LoomOS the session this user gets by default.
mkdir -p /var/lib/AccountsService/users
printf '[User]\nSession=loomos\nSystemAccount=false\n' > /var/lib/AccountsService/users/loom
systemctl try-restart accounts-daemon 2>/dev/null || true

echo
echo "LoomOS $version is in place$(if [ -d /opt/loomos/previous/ ]; then echo ', and the one before it is kept'; fi)."
echo "Log out, choose the user LoomOS, and log in."
echo "Way out: Ctrl+Alt+Q. In text: log in as loom on a text screen (Ctrl+Alt+F3)."
echo "If this version does not start: loom step-back"
