#!/bin/sh
# K21: LoomOS in use without stopping, with a made-up AI and a tone for her voice, and the memory of every process each minute.
#   sh test/soak/run.sh <minutes> <folder>      done.txt says what was done, memory.csv what it took. Needs root, xvfb-run and python3
set -e
here=$(cd "$(dirname "$0")" && pwd); mkdir -p "$2"; out=$(cd "$2" && pwd)
work=$(mktemp -d /tmp/loomos-soak-XXXXXX); watch=
trap '[ -z "$watch" ] || kill $watch; pkill -u 4243 -f "$here" 2>/dev/null || true; pkill -u 4243 -f "core/serve.js" 2>/dev/null || true; sleep 0.5; rm -rf "$work"' EXIT
chown 4243:4243 "$work" "$out"; rm -f "$out/done.txt"
python3 -I "$here/memory.py" 4243 "$work/pages.json" "$out/memory.csv" & watch=$!
env -i PATH="$PATH" HOME="$work" LANG=C.UTF-8 TZ=Europe/Brussels XDG_RUNTIME_DIR="$work/run" XDG_CONFIG_HOME="$work/.config" XDG_STATE_HOME="$work/state" \
  WORK="$work" OUT="$out" MINUTES="$1" PAGES="$work/pages.json" LOOMOS_AI="$here/ai.js" NODE="$(command -v node)" \
  setpriv --reuid 4243 --regid 4243 --clear-groups xvfb-run -a -s "-screen 0 1280x800x24" sh -c '"$NODE" "$1/drive.js"' sh "$here"
