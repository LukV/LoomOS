#!/bin/sh
# Every test in this folder, two at a time. Needs root (see run.sh). About ten minutes.
here=$(cd "$(dirname "$0")" && pwd); logs=$(mktemp -d); bad=0
one() { sh "$here/run.sh" "$1" "$2" > "$logs/$1$2" 2>&1 || touch "$logs/bad"; cat "$logs/$1$2"; }
one hostile.js 'part 1' & one hostile.js 'part 2'; wait
one seal.js '' & one limits.js ''; wait
one unseen.js 'part 1' & one unseen.js 'part 2'; wait
one shelf.js ''
one leak.js ''
[ ! -e "$logs/bad" ] || bad=1
rm -r "$logs"; exit $bad
