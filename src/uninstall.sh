#!/usr/bin/env bash
# Removes LoomOS. The user 'loom' stays, with her world in it, unless you ask for that too: --with-her-world
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run this with sudo" >&2; exit 1; }
case "${1:-}" in ''|--with-her-world) ;; *) echo "Only --with-her-world can be added. It removes the user 'loom' and everything she keeps, for good." >&2; exit 1 ;; esac

pkill -u loom -f /opt/loomos/ 2>/dev/null || true
rm -f /usr/share/wayland-sessions/loomos.desktop /etc/systemd/user/loomos-core.service
rm -rf /opt/loomos
account=/var/lib/AccountsService/users/loom
if ! id loom >/dev/null 2>&1; then
  rm -f "$account"
elif [ "${1:-}" = --with-her-world ]; then
  if [ -t 0 ]; then
    read -rp "This removes her world for good. Type the word world to go on: " word
    [ "$word" = world ] || { echo "LoomOS is removed. Her world is kept in $(getent passwd loom | cut -d: -f6)."; exit 0; }
  fi
  pkill -KILL -u loom 2>/dev/null || true
  sleep 1
  userdel --remove loom
  rm -f "$account"
else
  runuser -u loom -- sh -c 'cd && rm -f .local/bin/loom .local/state/loomos/step-over'
  # Nothing is left to log in to, so the login screen does not offer this user until LoomOS is back.
  if [ -f "$account" ]; then printf '[User]\nSystemAccount=true\n' >"$account"; fi
  echo "Her world is kept in $(getent passwd loom | cut -d: -f6). Installing LoomOS again finds it."
fi
systemctl try-restart accounts-daemon 2>/dev/null || true
echo "LoomOS is removed. Packages it asked Ubuntu for are still there."
