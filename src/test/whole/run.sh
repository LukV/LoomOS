#!/bin/sh
# The whole of LoomOS on a screen, from the first meeting to being greeted on another computer (K1), as an ordinary user with
# Chromium's sandbox on, driven by real keys and clicks, and filmed. Needs root, xvfb-run, python3 and ffmpeg.
#   sh test/whole/run.sh voice <folder>   made-up AI and a tone for her voice. Free
#   sh test/whole/run.sh text <folder>    the real AI in text, typed on the screen. Costs a few cents. Put a key in LOOMOS_TRY_KEY
# The folder gets film.mp4, said.txt (what was said and done, with the second of the film), pictures and log.txt.
set -e
here=$(cd "$(dirname "$0")" && pwd); kind=$1; mkdir -p "$2"; out=$(cd "$2" && pwd); size=1280x800
work=$(mktemp -d /tmp/loomos-whole-XXXXXX); trap 'pkill -u 4242 -f "$work" 2>/dev/null || true; sleep 0.5; rm -rf "$work"' EXIT
chown 4242:4242 "$work"; mkdir -p "$out/pictures"; chown -R 4242:4242 "$out"
if [ -n "$NODE_EXTRA_CA_CERTS" ]; then cp "$NODE_EXTRA_CA_CERTS" "$work/ca.crt"; chmod 644 "$work/ca.crt"; fi
env -i PATH="$PATH" HOME="$work" LANG=C.UTF-8 TZ="${TZ:-Europe/Brussels}" HTTPS_PROXY="$HTTPS_PROXY" NO_PROXY="$NO_PROXY" NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS="$work/ca.crt" \
  WORK="$work" OUT="$out" KIND="$kind" HOUR="${HOUR:-17.5}" SIZE=$size TRY_KEY="$LOOMOS_TRY_KEY" NODE="$(command -v node)" \
  setpriv --reuid 4242 --regid 4242 --clear-groups xvfb-run -a -s "-screen 0 ${size}x24" sh -c '
    ffmpeg -loglevel error -y -f x11grab -draw_mouse 0 -framerate 25 -video_size "$SIZE" -i "$DISPLAY" -c:v libx264 -preset ultrafast -crf 20 -pix_fmt yuv420p "$OUT/film.mp4" </dev/null & film=$!
    date +%s.%N >"$OUT/began"
    code=0; "$NODE" "$1/drive.js" || code=$?
    kill -INT $film; wait $film || true; exit $code' sh "$here"
