#!/usr/bin/env bash
# K16, K18 and K19 in a clean Ubuntu 24.04 with systemd, in Docker. Needs root, Docker and dist/loomos-*.tar.gz (build/tar.sh).
#   test/install/run.sh <folder for pictures and logs> [git revision of 0.3.0]
# The login is made by PAM and logind as a login screen does, with a screen that exists only in memory.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; src="$(cd "$here/../.." && pwd)"
out="$(mkdir -p "${1:?where to put the pictures}" && cd "$1" && pwd)"; old="${2:-ca88a0c}"
tar="$(ls "$src"/../dist/loomos-*.tar.gz | tail -1)"
work="$(mktemp -d)"; good=0; bad=0; boxes=()
trap 'docker rm -f "${boxes[@]}" >/dev/null 2>&1; rm -rf "${work:?}"' EXIT
ok() { if [ "$1" = 0 ]; then good=$((good+1)); echo "ok   $2"; else bad=$((bad+1)); echo "FAIL $2"; fi; }
is() { [ "$1" = "$2" ]; ok $? "$3$([ "$1" = "$2" ] || echo " (got '$1', not '$2')")"; }

mkdir -p "$work/give/fake/test" "$work/give/fake/core" "$work/give/old" "$work/give/new"
cp "$src/test/fake-ai.js" "$work/give/fake/test/"; cp "$src/core/fail.js" "$work/give/fake/core/"
git -C "$src/.." archive "$old" src | tar -x -C "$work/give/old"
cp "$tar" "$work/give/"
# A next version: the same with another number. And one whose light breaks when it starts, which no installer can see.
tar -xzf "$tar" -C "$work/give/new" --strip-components=1 --exclude='*/electron'
for v in next broken; do cp -r "$work/give/new" "$work/give/$v"; done
sed -i 's/"version": ".*"/"version": "0.5.1"/' "$work/give/next/package.json"
sed -i 's/"version": ".*"/"version": "0.5.2"/' "$work/give/broken/package.json"
main="$(sed -n 's/.*"main": "\(.*\)".*/\1/p' "$work/give/broken/package.json")"
echo "console.log('[scene] Rosa said something private'); process.exit(7);" >"$work/give/broken/$main"

# Behind a proxy that opens TLS, 0.3.0 needs its certificate to download Electron.
extra=(); if [ -f "${SSL_CERT_FILE:-}" ]; then cp "$SSL_CERT_FILE" "$work/give/ca.crt"; extra=(-e CURL_CA_BUNDLE=/give/ca.crt); fi
docker build -q -t loomos-clean "$here" >/dev/null || exit 1
boot() { # name, image, more
  local n=$1 i=$2; shift 2
  docker rm -f "$n" >/dev/null 2>&1; boxes+=("$n")
  docker run -d --name "$n" --privileged --cgroupns=private --tmpfs /run --tmpfs /tmp:exec -v "$work/give:/give:ro" "$@" "$i" /sbin/init >/dev/null
  for _ in $(seq 60); do docker exec "$n" systemctl is-active -q multi-user.target 2>/dev/null && return; sleep 0.5; done; echo "no start of $n"; }
in_() { docker exec -i "$@"; }
# A login on a seat, as the login screen does it. The session stays until it is stopped.
login() { in_ "$1" systemd-run -q --collect --unit=login -p PAMName=login -p User=loom -p WorkingDirectory=/home/loom -E WLR_BACKENDS=headless -E WLR_LIBINPUT_NO_DEVICES=1 -E WLR_RENDERER=pixman \
  sh -c 'exec $(sed -n s/^Exec=//p /usr/share/wayland-sessions/loomos.desktop)'; }
logout() { in_ "$1" systemctl stop login; in_ "$1" loginctl terminate-user loom 2>/dev/null; sleep 2; }
loom() { local n=$1; shift; in_ "$n" systemd-run -q --pipe --wait -p PAMName=login -p User=loom -p WorkingDirectory=/home/loom /bin/bash -lc "$*" 2>&1 </dev/null; }
picture() { in_ "$1" sh -c 'cd /tmp && runuser -u loom -- env XDG_RUNTIME_DIR=/run/user/$(id -u loom) WAYLAND_DISPLAY=wayland-0 grim /tmp/p.png && cat /tmp/p.png' >"$out/$2.png"; }
wait_for() { local n=$1 s=$2; shift 2; for _ in $(seq "$s"); do in_ "$n" sh -c "$*" >/dev/null 2>&1 && return 0; sleep 1; done; return 1; }
# Everything on the computer that no package owns, with its content, owner and rights.
state() { in_ "$1" sh -c 'find / -xdev \( -path /proc -o -path /sys -o -path /run -o -path /tmp -o -path /give -o -path /var/lib/dpkg -o -path /var/lib/apt -o -path /var/cache -o -path /var/log \) -prune -o -printf "%p %u %g %m %l " \( -type f -exec sha256sum -b {} \; -o -printf "\n" \)' | sed 's/ \*.*//' | sort; }
people() { in_ "$1" sh -c 'cd /home/anna && find . -printf "%p %u %m %T@ " \( -type f -exec sha256sum {} \; -o -printf "\n" \) | sort; grep ^anna: /etc/passwd /etc/shadow /etc/group; ls /usr/share/wayland-sessions | grep -v loomos; cat /var/lib/AccountsService/users/anna'; }

echo "== K16 on a clean Ubuntu 24.04"
boot k16 loomos-clean --network host
people k16 >"$work/anna"; state k16 >"$work/before"
in_ k16 su anna -c 'mkdir /tmp/get && cd /tmp/get && tar xzf /give/loomos-*.tar.gz'; ok $? "a normal user unpacks the tar"
in_ k16 sh -c 'cd /tmp/get/loomos-*/ && printf "test-pass\ntest-pass\n" | ./install.sh' >"$out/install-clean.log" 2>&1; ok $? "the install script ends well"
# Again, now from a terminal, where a key can be pasted once it is asked for. First something that is no key.
in_ k16 sh -c 'cd /tmp/get/loomos-*/ && asked() { until [ "$(grep -o "Paste it here" /tmp/typed | wc -l)" = $1 ]; do sleep 0.1; done; sleep 0.3; }
  : >/tmp/typed; { asked 1; echo "no key"; asked 2; echo sk-made-up-0000; } | script -qefc ./install.sh /tmp/typed' >"$out/install-key.log" 2>&1; ok $? "installing from a terminal ends well"
is "$(in_ k16 sh -c 'cat /home/loom/.config/loomos/key; stat -c "%a %U" /home/loom/.config/loomos/key' | xargs)" "sk-made-up-0000 600 loom" "a pasted key is kept, for her user only"
grep -q 'does not look like a key' "$out/install-key.log" && ! grep -q 'made-up' "$out/install-key.log"; ok $? "what is no key is asked again, and a key is never shown"
in_ k16 sh -c 'cd /tmp/get/loomos-*/ && script -qec ./install.sh /dev/null </dev/null' | grep -q 'Paste it here'; [ $? = 1 ]; ok $? "a key that is there is not asked for again"
# A favourite of the listening test, for whoever runs the installer.
in_ k16 sh -c 'd=/tmp/anna/.config/loomos-listening-test; mkdir -p $d && echo "[{\"id\":\"voice_old\",\"name\":\"loom-1\"},{\"id\":\"voice_liked\",\"name\":\"loom-2\",\"favourite\":true}]" >$d/voices.json && chown -R anna /tmp/anna && cp /etc/passwd /tmp/passwd && sed -i "s|^\(anna:.*\):/home/anna:|\1:/tmp/anna:|" /etc/passwd'
in_ k16 sh -c 'cd /tmp/get/loomos-*/ && { until grep -q "Shall she have it" /tmp/typed2; do sleep 0.1; done; sleep 0.3; echo; } | SUDO_USER=anna script -qefc ./install.sh /tmp/typed2' >"$out/install-voice.log" 2>&1; ok $? "the installer offers the favourite voice of the listening test"
in_ k16 sh -c 'grep -q "\"voice_liked\"" /home/loom/world/voice.json && [ "$(stat -c %U /home/loom/world/voice.json)" = loom ]' && ! grep -q voice_liked "$out/install-voice.log" && grep -q loom-2 "$out/install-voice.log"; ok $? "it is hers after a yes, and its id is not shown"
in_ k16 sh -c 'cd /tmp/get/loomos-*/ && SUDO_USER=anna script -qec ./install.sh /dev/null </dev/null' | grep -q 'Shall she have it'; [ $? = 1 ]; ok $? "a voice she has is not offered again"
in_ k16 sh -c 'cp /tmp/passwd /etc/passwd; rm -rf /tmp/anna /home/loom/world'
in_ k16 rm /home/loom/.config/loomos/key
people k16 | diff "$work/anna" - >/dev/null; ok $? "files, account and login of the other user are the same, and the other sessions are still offered"
state k16 | diff "$work/before" - | grep '^[<>]' | awk '{print $2}' | sort -u >"$work/changed"
unowned() { cat >"$work/paths"; in_ "$1" sh -c 'cat /var/lib/dpkg/info/*.list' </dev/null >"$work/owned"
  LC_ALL=C comm -13 <(LC_ALL=C sort -u "$work/owned") <(LC_ALL=C sort -u "$work/paths") | grep -v '^/opt/loomos/'; }
unowned k16 <"$work/changed" >"$out/changed-files.txt"
is "$(in_ k16 stat -c '%a %U' /opt/loomos/current/electron/chrome-sandbox)" "4755 root" "Chromium's sandbox has what it needs"
is "$(in_ k16 stat -c '%a %U' /home/loom)" "700 loom" "the home of her user is closed to others (W9)"
in_ k16 sh -c 'uid=$(id -u loom); busctl get-property org.freedesktop.Accounts /org/freedesktop/Accounts/User$uid org.freedesktop.Accounts.User Session; busctl call org.freedesktop.Accounts /org/freedesktop/Accounts org.freedesktop.Accounts FindUserByName s loom' | tr '\n' ' ' | grep -q '"loomos"'; ok $? "the login screen's service gives LoomOS as the session of this user"
login k16; wait_for k16 60 'pgrep -u loom -f type=renderer'; ok $? "log in: the light runs"
sleep 6; picture k16 clean-light; [ "$(convert "$out/clean-light.png" -format '%[fx:maxima>0.2]' info:)" = 1 ]; ok $? "there is a picture that is not black"
in_ k16 sh -c 'p=$(pgrep -u loom -f type=renderer | head -1); ! tr "\0" " " </proc/$p/cmdline | grep -q no-sandbox && grep -q "Seccomp:.2" /proc/$p/status && [ "$(readlink /proc/$p/ns/pid)" != "$(readlink /proc/1/ns/pid)" ]'; ok $? "the page runs inside Chromium's sandbox"
wait_for k16 10 'pgrep -u loom -f core/serve.js'; in_ k16 sh -c 'tr "\0" "\n" </proc/$(pgrep -u loom -f core/serve.js)/cgroup | grep -q loomos-core.service'; ok $? "the core runs as a service of that user"
is "$(in_ k16 pgrep -c -f core/serve.js)" 1 "there is one core"
logout k16; is "$(in_ k16 pgrep -c -u loom -f /opt/loomos)" 0 "after logging out nothing of LoomOS is left running"

in_ k16 sh -c '! ls /etc/systemd/user/*/foot* 2>/dev/null'; ok $? "nothing new starts in the desktop of others"

echo "== K18: no graphics, no sound, a made-up AI"
in_ k16 sh -c 'systemctl start user@$(id -u loom)'; loom k16 'systemctl --user set-environment LOOMOS_AI=/give/fake/test/fake-ai.js' >/dev/null
loom k16 'printf "%s\n" "Call me Rosa." "Hello there." know leave | loom' >"$out/terminal.log"
grep -q "Hello" "$out/terminal.log" && grep -q "You said: Hello there" "$out/terminal.log" && grep -q 'you are Rosa' "$out/terminal.log"; ok $? "loom is on the path, she greets, answers and keeps the name"
is "$(in_ k16 sh -c 'grep -cm1 Rosa /home/loom/world/names.json')" 1 "the name is in her world"
in_ k16 sh -c '! grep -rqi "rosa\|hello there" /home/loom/.local/state'; ok $? "the logs hold no name and nothing that was said (W3)"
login k16; wait_for k16 60 'pgrep -u loom -f type=renderer'; sleep 6
loom k16 'printf "%s\n" "I have been rushing all day." "Make it, please." | loom' >"$out/made.log"; sleep 9
picture k16 installed-app; loom k16 'loom apps' | grep -q '(breathing)' && grep -q 'on the screen: Breathing' "$out/made.log"; ok $? "asked for in the terminal, checked out of sight, and open on the screen of the installed system"
in_ k16 sh -c 'cat /home/loom/.local/state/loomos/session.log' >"$out/session.log"; ! grep -qi 'rosa\|rushing' "$out/session.log"; ok $? "the log of the light holds nothing that was said"
logout k16
loom k16 'loom stop' >/dev/null; world() { in_ "$1" sh -c 'cd /home/loom/world && find . -type f -exec sha256sum {} + | sort'; }; world k16 >"$work/world"

echo "== K16: update and uninstall. K19: step back"
in_ k16 sh -c 'cp -r /give/next /tmp/next && cp -r /give/broken /tmp/broken && unshare -n /tmp/next/install.sh' >"$out/update.log" 2>&1; ok $? "an update installs, without internet"
is "$(loom k16 'readlink /opt/loomos/current | cut -d- -f1; readlink /opt/loomos/previous | cut -d- -f1' | xargs)" "versions/0.5.1 versions/0.4.1" "the one before it is kept (W16)"
loom k16 'loom status' | grep -q 'LoomOS 0.5.1'; ok $? "the terminal is the new one"
loom k16 'loom stop' >/dev/null; world k16 | diff "$work/world" - >/dev/null; ok $? "her world is the same after the update"
in_ k16 unshare -n /tmp/broken/install.sh >>"$out/update.log" 2>&1; ok $? "an update whose light is broken installs too"
docker commit k16 loomos-broken >/dev/null
boot k19 loomos-broken --network none
login k19; wait_for k19 40 'pgrep -u loom foot'; ok $? "the light fails twice, and she is there in text by herself"
sleep 4; picture k19 fallback-text
in_ k19 sh -c 'cat /home/loom/.local/state/loomos/session.log' >"$out/session-broken.log"; is "$(grep -c 'failure' "$out/session-broken.log")" 2 "two failures are in the log"
! grep -qi rosa "$out/session-broken.log"; ok $? "what a page printed is not in the log"
loom k19 'loom step back' | tee "$out/step-back.log" | grep -q '0.5.2 to 0.5.1'; ok $? "the terminal steps back, with no network at all"
logout k19; login k19; wait_for k19 60 'pgrep -u loom -f type=renderer'; ok $? "log in again: the light of the version before runs"
is "$(in_ k19 sh -c 'readlink /proc/$(pgrep -u loom -f core/serve.js)/exe; tr "\0" " " </proc/$(pgrep -u loom -f core/serve.js)/cmdline' | grep -o 'versions/[0-9.]*')" "versions/0.5.1" "and so does its core"
sleep 5; picture k19 stepped-back
world k19 | diff "$work/world" - >/dev/null; ok $? "her world is not part of the step"
loom k19 'loom step-forward' >/dev/null; loom k19 '/opt/loomos/bin/loomos which' | grep -q 0.5.2; ok $? "stepping forward undoes it"
loom k19 'loom step-back' >/dev/null
in_ k19 sh -c 'sed s/0.5.1/0.5.3/ -i /tmp/none 2>/dev/null; cp -r /give/next /tmp/n3 && sed -i "s/0.5.1/0.5.3/" /tmp/n3/package.json && /tmp/n3/install.sh' >/dev/null 2>&1
is "$(loom k19 '/opt/loomos/bin/loomos which; readlink /opt/loomos/previous' | grep -o '0\.5\.[0-9]' | xargs)" "0.5.3 0.5.1" "a later update starts by itself, and keeps the one that worked rather than the broken one"
in_ k16 /opt/loomos/current/uninstall.sh >"$out/uninstall.log" 2>&1; ok $? "uninstall ends well"
world k16 | diff "$work/world" - >/dev/null; ok $? "her world is still there"
in_ k16 sh -c '! ls -d /opt/loomos /usr/share/wayland-sessions/loomos.desktop /etc/systemd/user/loomos-core.service 2>/dev/null'; ok $? "nothing else of LoomOS is left"
in_ k16 sh -c 'cd /tmp/get/loomos-*/ && ./install.sh && ./uninstall.sh --with-her-world' >>"$out/uninstall.log" 2>&1; ok $? "install again, then remove everything because it was asked"
is "$(in_ k16 sh -c 'id loom 2>/dev/null; ls -d /home/loom 2>/dev/null')" "" "user and world are gone"
people k16 | diff "$work/anna" - >/dev/null; ok $? "the other user is still untouched"
state k16 | diff "$work/before" - | grep '^[<>]' | awk '{print $2}' | sort -u | unowned k16 >"$out/left-after-uninstall.txt"

echo "== K16 over an installed 0.3.0"
boot k03 loomos-clean --network host "${extra[@]}"
in_ k03 sh -c 'printf "test-pass\ntest-pass\n" | /give/old/src/install.sh' >"$out/install-0.3.0.log" 2>&1; ok $? "0.3.0 installs with its own script"
login k03; wait_for k03 60 'pgrep -u loom -f type=renderer'; logout k03
people k03 | diff "$work/anna" - >/dev/null; ok $? "the other user is untouched by it"
in_ k03 sh -c 'echo mine >/home/loom/note && chown loom /home/loom/note; before=$(sha256sum /etc/shadow); su anna -c "mkdir /tmp/get && cd /tmp/get && tar xzf /give/loomos-*.tar.gz"; cd /tmp/get/loomos-*/ && ./install.sh </dev/null && [ "$before" = "$(sha256sum /etc/shadow)" ]' >"$out/install-over-0.3.0.log" 2>&1; ok $? "the new one goes over it, and asks for no new password"
is "$(in_ k03 cat /home/loom/note)" mine "what was in that home is still there"
is "$(in_ k03 sh -c 'readlink /opt/loomos/previous; ls /opt/loomos/electron' | xargs)" "versions/0.3.0-single 45.8.2" "0.3.0 is kept, and shares the graphical layer"
login k03; wait_for k03 60 'pgrep -u loom -f type=renderer && pgrep -u loom -f core/serve.js'; ok $? "log in: light and core run"
logout k03; loom k03 'loom step-back' >/dev/null; login k03; wait_for k03 60 'pgrep -u loom -f "electron.*versions/0.3.0-single"'; ok $? "stepping back to 0.3.0 works"
logout k03
echo; echo "$good good, $bad bad"; [ $bad = 0 ]
