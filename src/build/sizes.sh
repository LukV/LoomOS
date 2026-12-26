#!/usr/bin/env bash
# K22: what the core, the terminal and the graphical layer take, each with its five largest parts. Needs Docker and dist/.
# Packages are counted when a clean Ubuntu 24.04 does not have them. A desktop has most of those of the graphical layer already.
set -euo pipefail
src="$(cd "$(dirname "$0")/.." && pwd)"
version="$(sed -n 's/^ *"version": *"\([0-9A-Za-z.]*\)".*/\1/p' "$src/package.json")"
docker run --rm --network host -v "$src/../dist/loomos-$version.tar.gz:/t.tgz:ro" ubuntu:24.04 bash -c '
  mkdir /l && tar xzf /t.tgz -C /l --strip-components=1; cd /l
  apt-get update -qq
  new() { apt-get install -s --no-install-recommends "$@" 2>/dev/null | sed -n "s/^Inst \([^ ]*\).*/\1/p" | sort -u; }
  sizes() { while read -r p; do echo "$(apt-cache show "$p" | sed -n "s/^Installed-Size: //p" | head -1) package $p"; done; }
  report() { sort -rn >/tmp/s; echo; echo "$1: $(awk "{s+=\$1} END {printf \"%.1f\", s/1024}" /tmp/s) MB in $(wc -l </tmp/s) parts"; head -5 /tmp/s | awk "{printf \"  %8.2f MB  %s\n\", \$1/1024, \$2\" \"\$3}"; }
  files() { find "$@" -type f -printf "%k %p\n"; }
  node="$(new nodejs procps)"
  { files core package.json; } | report "Core, own files"
  sizes <<<"$node" | report "Core, what it runs on (Node, used by the terminal too)"
  files terminal | report "Terminal, on top of the core"
  { files app system electron; } | report "Graphical layer, own files"
  comm -13 <(echo "$node") <(new cage foot nodejs procps fonts-dejavu-core pipewire pipewire-pulse wireplumber libnss3 libgbm1 libgl1-mesa-dri libegl1 libxss1 libgtk-3-0t64 libasound2t64) | sizes | report "Graphical layer, packages"'
