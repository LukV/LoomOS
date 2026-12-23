#!/usr/bin/env bash
# Removes LoomOS. The user 'loom' and its files stay unless you add --with-user.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run this with sudo" >&2; exit 1; }
rm -f /usr/share/wayland-sessions/loomos.desktop
rm -rf /opt/loomos
if [ "${1:-}" = --with-user ] && id loom >/dev/null 2>&1; then
  userdel --remove loom
  rm -f /var/lib/AccountsService/users/loom
fi
echo "LoomOS is removed."
