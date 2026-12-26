#!/bin/sh
# Runs one of these tests in a computer of its own: an ordinary user, Chromium's sandbox on, a network card that leads
# nowhere, and 127.0.0.1, which also answers for DNS. Needs root, python3 and xvfb-run. Nothing touches the real network.
#   sh run.sh hostile.js [words that a test name must contain]
# What the tests write to $OUT ends up in the folder OUT names here (default: thrown away).
# An app is measured from outside: watch.py writes down every packet on every card of this small network.
set -e
here=$(cd "$(dirname "$0")" && pwd)
out=${OUT:-$(mktemp -d)}; mkdir -p "$out"; chmod 777 "$out"
exec unshare --net --mount --pid --ipc --fork --mount-proc sh -c '
  here=$1 out=$2 file=$3 only=$4
  mount --make-rprivate /
  mkdir -p /run/loom-out; mount --bind "$out" /run/loom-out
  mount -t tmpfs -o mode=1777 tmpfs /tmp
  mkdir -m 1777 /tmp/.X11-unix; mkdir -m 700 /tmp/home; chown 4242:4242 /tmp/home
  echo 0 > /proc/sys/net/ipv4/ip_unprivileged_port_start
  echo "nameserver 127.0.0.1" > /tmp/resolv; mount --bind /tmp/resolv /etc/resolv.conf
  mkfifo /tmp/ready; python3 -I "$here/watch.py" /run/loom-out/packets > /tmp/ready & read -r line < /tmp/ready
  code=0
  cd /tmp/home; env -i PATH="$PATH" HOME=/tmp/home XDG_RUNTIME_DIR=/tmp/home OUT=/run/loom-out ONLY="$only" SCREEN="${SCREEN:-1280x800}" LANG=C.UTF-8 \
    setpriv --reuid 4242 --regid 4242 --clear-groups --no-new-privs \
    xvfb-run -a -s "-screen 0 ${SCREEN:-1280x800}x24" "$here/../../node_modules/.bin/electron" "$here/$file" 2>&1 |
    { grep -v ":ERROR:\|:WARNING:\|^$\|electron --trace-warnings\|electron: Failed to load" || true; }
  code=$(cat /run/loom-out/code 2>/dev/null || echo 1); rm -f /run/loom-out/code
  exit "$code"
' sh "$here" "$out" "$1" "$2"
