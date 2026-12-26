#!/usr/bin/env bash
# Installs LoomOS next to your existing desktop. Run it again, or a newer one, to update: the previous LoomOS is kept.
# Does not touch partitions, the boot loader, any other user, or her world.
# Paths that get removed are written out in full on purpose.
set -euo pipefail

ELECTRON=45.8.2
SHA256=fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3
here="$(cd "$(dirname "$0")" && pwd)"

step="looking around"; told=; tmp=
die() { told=1; echo "Stopped: $*" >&2; exit 1; }
# Whatever stops it, the last lines say where it stopped, what state the computer is in, and what to do.
ended() {
  code=$?; trap - EXIT; [ -z "$tmp" ] || rm -rf "${tmp:?}"
  [ $code -ne 0 ] || exit 0
  [ -n "$told" ] || echo "Stopped while $step. The lines above say why." >&2
  if [ -x /opt/loomos/bin/loomos ] && [ -f /opt/loomos/current/package.json ]; then echo "The LoomOS that was here still works." >&2; fi
  echo "Nothing of yours was changed. When that is solved, run this again: it goes on by itself." >&2
  exit $code
}
trap ended EXIT; trap 'told=1; echo "Broken off." >&2; exit 130' INT TERM HUP
[ "$(id -u)" -eq 0 ] || die "run this with sudo"
[ "$(uname -m)" = x86_64 ] || die "this is built for x86_64"
command -v apt-get >/dev/null || die "this script expects Ubuntu or Debian"
[ -f "$here/core/serve.js" ] || die "run this from the folder you unpacked"
case "$here/" in /opt/loomos/*) die "run this from the folder you unpacked, not from /opt/loomos" ;; esac
# A second one at the same time would take the parts away from under this one.
exec 9>/run/loomos-install.lock; flock -n 9 || die "this is already running in another window"
if id loom >/dev/null 2>&1 && [ "$(getent passwd loom | cut -d: -f5 | cut -d, -f1)" != LoomOS ]; then
  die "there is already a user 'loom' on this computer that is not from LoomOS"
fi

# Asked before anything is changed. A disk that runs full halfway also stops the rest of the computer.
free() { df --output=avail -m "$1" | tail -1 | tr -d ' '; }
need=100; [ -d "/opt/loomos/electron/$ELECTRON" ] || need=600
[ "$(free /opt)" -ge $need ] || die "there is not enough room on the disk: $need MB is needed, and there are $(free /opt) MB"

echo "1/4  The full-screen layer and libraries"
step="installing packages of Ubuntu"
have() { dpkg-query -W -f='${db:Status-Abbrev}' "$1" 2>/dev/null | grep -q '^ii'; }
missing=()
for p in cage foot nodejs procps fonts-dejavu-core pipewire pipewire-pulse wireplumber libnss3 libgbm1 libgl1-mesa-dri libegl1 libxss1; do
  have "$p" || missing+=("$p")
done
for p in libgtk-3-0 libasound2; do have "${p}t64" || have "$p" || missing+=("$p"); done
# An update that needs nothing new works without internet.
if [ ${#missing[@]} -gt 0 ]; then
  [ "$(free /var)" -ge 500 ] || die "there is not enough room on the disk: 500 MB is needed for packages of Ubuntu, and there are $(free /var) MB"
  # Ubuntu updates itself in the background and then keeps others waiting.
  apt() { DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=600 -o Acquire::Retries=2 "$@"; }
  no_net="Ubuntu's packages cannot be fetched. Is this computer on the internet? It is needed once, for: ${missing[*]}"
  apt update -qq -o APT::Update::Error-Mode=any || die "$no_net"
  # Ubuntu 24.04 gave these two another name.
  for i in "${!missing[@]}"; do
    case "${missing[$i]}" in libgtk-3-0|libasound2) if apt-cache show "${missing[$i]}t64" >/dev/null 2>&1; then missing[i]="${missing[$i]}t64"; fi ;; esac
  done
  for p in "${missing[@]}"; do apt-cache show "$p" >/dev/null 2>&1 || die "Ubuntu does not offer the package $p here. Turn on its part 'universe' first: sudo add-apt-repository universe"; done
  apt install -y -qq --no-install-recommends --download-only "${missing[@]}" >/dev/null || die "$no_net"
  apt install -y -qq --no-install-recommends "${missing[@]}" >/dev/null
  # foot comes with a server that would start in the desktop of everyone here. LoomOS only needs the program.
  case " ${missing[*]} " in *" foot "*) systemctl --global disable foot-server.service foot-server.socket 2>/dev/null || true ;; esac
fi

echo "2/4  LoomOS in /opt/loomos"
step="putting LoomOS in /opt/loomos"
parts=(app core terminal system package.json)
version_of() { sed -n 's/^ *"version": *"\([0-9A-Za-z.]*\)".*/\1/p' "$1"; }
version="$(version_of "$here/package.json")"
[ -n "$version" ] || die "this folder does not say which version it is"
# The name of its folder says what is in it, so installing the same again changes nothing.
print="$({ tar -C "$here" --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode=u=rwX,go=rX -cf - "${parts[@]}"; echo "$ELECTRON"; } | sha256sum | cut -c1-8)"
new="versions/$version-$print"
mkdir -p /opt/loomos/versions /opt/loomos/bin

# 0.3.0 had one place for everything, so an update threw the old one away. Give it a place of its own first.
# In small steps that can each be done again, because this can be broken off anywhere.
if [ -x /opt/loomos/electron/electron ]; then mv /opt/loomos/electron /opt/loomos/electron-old; fi
if [ -d /opt/loomos/electron-old ]; then
  mkdir -p /opt/loomos/electron
  mv /opt/loomos/electron-old "/opt/loomos/electron/$(tr -d v </opt/loomos/electron-old/version)"
fi
if [ -d /opt/loomos/app ] && [ -f /opt/loomos/package.json ]; then
  old="versions/$(version_of /opt/loomos/package.json)-single"
  was="$(ls /opt/loomos/electron | head -1)"
  mkdir -p "/opt/loomos/$old/system"
  cp "$here/system/session" "/opt/loomos/$old/system/session"
  chmod 755 "/opt/loomos/$old/system/session"
  ln -sfn "../../electron/$was" "/opt/loomos/$old/electron"
  cp /opt/loomos/package.json "/opt/loomos/$old/"
  mv /opt/loomos/app "/opt/loomos/$old/"
  ln -sfn "$old" /opt/loomos/current
  rm -rf /opt/loomos/system /opt/loomos/package.json
fi
mkdir -p /opt/loomos/electron

rm -rf /opt/loomos/.new.*      # left by one that was cut off
tmp="$(mktemp -d /opt/loomos/.new.XXXXXX)"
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
sync -f "$tmp/v"      # after a power cut it is there as a whole or not at all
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
step="adding LoomOS to the login screen"
install -D -m 644 "/opt/loomos/$new/system/loomos.desktop" /usr/share/wayland-sessions/loomos.desktop
install -D -m 644 "/opt/loomos/$new/system/loomos-core.service" /etc/systemd/user/loomos-core.service

echo "4/4  The user 'loom'"
step="making the user 'loom'"
if ! id loom >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash --comment "LoomOS" loom
  chmod 700 /home/loom
fi
# As that user, so that nothing in that home can point these writes elsewhere.
runuser -u loom -- sh -c 'cd && mkdir -p .local/bin && ln -sfn /opt/loomos/bin/loom .local/bin/loom && { [ -e .bash_profile ] || cp "$1" .bash_profile; }' \
  - "/opt/loomos/$new/system/bash_profile"
# Make LoomOS the session this user gets by default.
mkdir -p /var/lib/AccountsService/users
printf '[User]\nSession=loomos\nSystemAccount=false\n' > /var/lib/AccountsService/users/loom
systemctl try-restart accounts-daemon 2>/dev/null || true
has_password() { [ "$(passwd -S loom | cut -d' ' -f2)" = P ]; }
for try in 1 2 3; do
  if has_password; then break; fi
  echo "     Choose a password for 'loom'. You log in with it:"
  passwd loom || echo "     That was not accepted."
done
has_password || die "LoomOS is in place, but 'loom' has no password yet, so nobody can log in. Give it one with: sudo passwd loom"

# Here it can be pasted from the browser. In LoomOS there is no browser to copy it from.
step="keeping the key"
as_loom() { runuser -u loom -- env -i HOME=/home/loom PATH=/usr/bin:/bin "$@"; }
has_key() { as_loom test -s /home/loom/.config/loomos/key; }
if [ -t 0 ] && ! has_key; then
  echo "     She needs a key from OpenAI, once: https://platform.openai.com/api-keys"
  for try in 1 2 3; do
    printf '     Paste it here and press Enter (it stays hidden, or press Enter to do this later): '
    read -rs secret || secret=; echo
    [ -n "$secret" ] || break
    # Through a pipe, so it is in no list of running programs.
    if printf %s "$secret" | as_loom /usr/bin/node -e 'require("/opt/loomos/current/core/ai.js").key.save(require("fs").readFileSync(0, "utf8"))' 2>/dev/null; then
      echo "     She has it."; break
    fi
    echo "     That does not look like a key."
  done
  unset secret
fi

# A voice that was chosen in the listening test (experiments/listening-test) of whoever runs this. Making one from the same
# words gives a different voice every time, so the one that was liked has to be handed over.
step="looking for a voice you chose"
from="${SUDO_USER:-root}"; voice=; name=
if [ -t 0 ] && [ "$from" != root ]; then
  test_file="$(getent passwd "$from" | cut -d: -f6)/.config/loomos-listening-test/voices.json"
  # As that user: root would follow a link to anywhere.
  IFS="$(printf '\t')" read -r voice name < <(runuser -u "$from" -- /usr/bin/node -e '
    const v = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).filter((x) => x.favourite && /^[\w-]{1,100}$/.test(x.id)).pop();
    if (v) console.log(`${v.id}\t${String(v.name).replace(/[^\w .-]/g, "").slice(0, 40)}`);' "$test_file" 2>/dev/null) || true
fi
set_voice() { printf %s "$voice" | as_loom /usr/bin/node -e '
  const { World } = require("/opt/loomos/current/core/world.js"), id = require("fs").readFileSync(0, "utf8");
  if (process.argv[1] === "has") process.exit(JSON.parse(require("fs").readFileSync("/home/loom/world/voice.json", "utf8")).id === id ? 0 : 1);
  new World("/home/loom/world").setVoiceId(id);' "$1" 2>/dev/null; }
if [ -n "$voice" ] && ! set_voice has; then
  printf '     You chose a voice in the listening test: %s. Shall she have it? [Y/n] ' "$name"
  read -r answer || answer=n
  case "$answer" in
    [Nn]*) echo "     Then she keeps her own way of finding one." ;;
    *) if set_voice give; then echo "     It is hers."; else echo "     That did not work. Give it to her with: sudo -iu loom loom voice <id>"; fi ;;
  esac
fi

echo
echo "LoomOS $version is in place$(if [ -d /opt/loomos/previous/ ]; then echo ', and the one before it is kept'; fi)."
echo "Log out, choose the user LoomOS, and log in."
has_key || echo "She still needs a key from OpenAI, once. Paste it from here before you log out: sudo -iu loom loom key"
echo "Way out: Ctrl+Alt+Q. In text: log in as loom on a text screen (Ctrl+Alt+F3)."
echo "If this version does not start: loom step-back"
