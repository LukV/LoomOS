#!/usr/bin/env bash
# Builds dist/loomos-<version>.tar.gz: everything to install LoomOS, with the graphical layer inside.
set -euo pipefail
src="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-$(dirname "$src")/dist}"
version="$(sed -n 's/^ *"version": *"\([0-9A-Za-z.]*\)".*/\1/p' "$src/package.json")"
electron="$(sed -n 's/^ELECTRON=//p' "$src/install.sh")"
sum="$(sed -n 's/^SHA256=//p' "$src/install.sh")"
cache="${XDG_CACHE_HOME:-$HOME/.cache}/loomos"
mkdir -p "$out" "$cache"
zip="$cache/electron-v$electron-linux-x64.zip"
if ! echo "$sum  $zip" | sha256sum -c --quiet 2>/dev/null; then
  curl -fL --progress-bar -o "$zip" "https://github.com/electron/electron/releases/download/v$electron/electron-v$electron-linux-x64.zip"
  echo "$sum  $zip" | sha256sum -c --quiet
fi
tmp="$(mktemp -d)"; trap 'rm -rf "${tmp:?}"' EXIT
top="$tmp/loomos-$version"
mkdir "$top"
cp -r "$src/app" "$src/core" "$src/terminal" "$src/system" "$src/install.sh" "$src/uninstall.sh" "$src/../LICENSE" "$top/"
# Without the parts that are only for building, so nobody runs npm on an installed copy.
sed '/"scripts": {/,/^  },\{0,1\}$/d; /"devDependencies": {/,/^  }$/d' "$src/package.json" | tr '\n' '\f' | sed 's/,\f}/\f}/' | tr '\f' '\n' >"$top/package.json"
unzip -q "$zip" -d "$top/electron"
# Chromium's own menus and pages are never seen, so one language of them is enough.
find "$top/electron/locales" -type f ! -name en-US.pak -delete
chmod -R u=rwX,go=rX "$top"
chmod 755 "$top"/{install,uninstall}.sh
tar -C "$tmp" --sort=name --owner=0 --group=0 --numeric-owner -cf - "loomos-$version" | gzip -9 >"$out/loomos-$version.tar.gz.part"
mv "$out/loomos-$version.tar.gz.part" "$out/loomos-$version.tar.gz"
echo "$out/loomos-$version.tar.gz  $(du -h "$out/loomos-$version.tar.gz" | cut -f1)"
