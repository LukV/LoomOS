#!/usr/bin/env bash
# What goes wrong on a real laptop, in a clean Ubuntu 24.04 with systemd in Docker: installing without internet or room, cut off
# halfway, twice at once, over a 0.3.0 that was cut off, and then processes that die, a sleep, and more than one person or screen.
#   test/install/wrong.sh <folder for pictures and logs> [git revision of 0.3.0]      needs root, Docker and dist/loomos-*.tar.gz
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; src="$(cd "$here/../.." && pwd)"
out="$(mkdir -p "${1:?where to put the logs}" && cd "$1" && pwd)" || exit 1; old="${2:-ca88a0c}"
tar="$(ls "$src"/../dist/loomos-*.tar.gz | tail -1)"; work="$(mktemp -d)"; good=0; bad=0; boxes=()
[ -z "${KEEP:-}" ] || boxes=(none)
trap '[ -n "${KEEP:-}" ] || docker rm -f "${boxes[@]}" >/dev/null 2>&1; docker rmi loomos-wrong >/dev/null 2>&1; rm -rf "${work:?}"' EXIT
ok() { if [ "$1" = 0 ]; then good=$((good+1)); echo "ok   $2"; else bad=$((bad+1)); echo "FAIL $2"; fi; }
chmod 755 "$work"; mkdir -p "$work/fake/test" "$work/fake/core" "$work/old"
cp "$src/test/fake-ai.js" "$work/fake/test/"; cp "$src/core/fail.js" "$work/fake/core/"; cp "$tar" "$work/loomos.tar.gz"
git -C "$src/.." archive "$old" src | tar -x -C "$work/old"
docker build -q -t loomos-clean "$here" >/dev/null || exit 1
boot() { local n=$1 i=$2; shift 2; docker rm -f "$n" >/dev/null 2>&1; boxes+=("$n")
  docker run -d --name "$n" --privileged --cgroupns=private --tmpfs /run --tmpfs /tmp:exec -v "$work:/give:ro" "$@" "$i" /sbin/init >/dev/null
  for _ in $(seq 60); do docker exec "$n" systemctl is-active -q multi-user.target 2>/dev/null && return; sleep 0.5; done; echo "no start of $n"; }
in_() { docker exec -i "$@"; }
as() { local n=$1 u=$2; shift 2; in_ "$n" systemd-run -q --pipe --wait -p PAMName=login -p User="$u" -p WorkingDirectory="/home/$u" /bin/bash -lc "$*" 2>&1 </dev/null; }
has() { local w=$1 t; shift; t="$("$@" 2>&1)"; grep -q -- "$w" <<<"$t"; }      # read whole first, because grep -q leaves early
login() { in_ "$1" systemd-run -q --collect --unit="login-$2$3" -p PAMName=login -p User="$2" -p WorkingDirectory="/home/$2" -E WLR_BACKENDS=headless -E WLR_LIBINPUT_NO_DEVICES=1 -E WLR_RENDERER=pixman \
  sh -c 'exec $(sed -n s/^Exec=//p /usr/share/wayland-sessions/loomos.desktop)'; }
wait_for() { local n=$1 s=$2; shift 2; for _ in $(seq "$s"); do in_ "$n" sh -c "$*" >/dev/null 2>&1 && return 0; sleep 1; done; return 1; }
F='/home/anna/My Downloads/loom os'
unpack() { in_ "$1" su anna -c "mkdir -p '$F' && tar xzf /give/loomos.tar.gz -C '$F' --strip-components=1"; }
install() { local n=$1; shift; in_ "$n" sh -c "printf 'test-pass\ntest-pass\n' | $* '$F/install.sh'"; }

echo "== No internet, and no room"
boot wrong1 loomos-clean --network none; unpack wrong1
in_ wrong1 sh -c 'printf "deb http://archive.ubuntu.com/ubuntu noble main universe\n" >/etc/apt/sources.list'
! install wrong1 >"$out/no-internet.log" 2>&1; ok $? "without internet it stops"
grep -q 'on the internet' "$out/no-internet.log" && grep -q 'run this again' "$out/no-internet.log"; ok $? "and says so in plain words"
in_ wrong1 sh -c '! id loom 2>/dev/null && ! ls /opt/loomos 2>/dev/null'; ok $? "and nothing was made"
in_ wrong1 sh -c 'mount -t tmpfs -o size=300m none /opt'; ! install wrong1 >"$out/no-room.log" 2>&1; grep -q 'not enough room' "$out/no-room.log"; ok $? "a full disk is seen before anything is changed"
docker rm -f wrong1 >/dev/null

echo "== From a folder with spaces, cut off, and twice"
boot wrong2 loomos-clean --network host; unpack wrong2
has 'with sudo' in_ wrong2 su anna -c "'$F/install.sh'"; ok $? "without sudo it says to use sudo"
install wrong2 'timeout -s INT 4' >"$out/broken-off.log" 2>&1; grep -q 'run this again' "$out/broken-off.log"; ok $? "Ctrl+C in the middle: it says how to go on"
in_ wrong2 sh -c 'dpkg --configure -a >/dev/null 2>&1'
install wrong2 >"$out/after-broken-off.log" 2>&1; ok $? "run again: it is installed, from a folder with spaces"
for i in $(seq 12); do in_ wrong2 rm -rf /opt/loomos; install wrong2 "timeout -s KILL 0.$((RANDOM % 9))$((RANDOM % 9))" >/dev/null 2>&1; [ $((i % 3)) = 0 ] && install wrong2 "timeout -s KILL $((i / 4)).$((RANDOM % 9))" >/dev/null 2>&1; done
install wrong2 >"$out/after-kills.log" 2>&1; ok $? "after 16 kills at different moments it installs"
in_ wrong2 sh -c '[ -z "$(ls -d /opt/loomos/.new* 2>/dev/null)" ] && [ "$(ls /opt/loomos/versions | wc -l)" = 1 ]'; ok $? "and nothing of those is left"
in_ wrong2 rm -rf /opt/loomos
install wrong2 >"$out/both-1.log" 2>&1 & a=$!; install wrong2 >"$out/both-2.log" 2>&1; two=$?; wait $a; one=$?
{ [ $one = 0 ] && [ $two != 0 ] && grep -q 'another window' "$out/both-2.log"; } || { [ $two = 0 ] && [ $one != 0 ] && grep -q 'another window' "$out/both-1.log"; }; ok $? "two at once: one goes on, and the other says so"
a="$(in_ wrong2 readlink /opt/loomos/current)"; install wrong2 >"$out/twice.log" 2>&1 && [ "$a" = "$(in_ wrong2 readlink /opt/loomos/current)" ]; ok $? "installing the same again changes nothing"
in_ wrong2 rm -rf /opt/loomos
in_ wrong2 sh -c 'mount -t tmpfs -o size=650m none /opt; (while ! ls -d /opt/loomos/.new* 2>/dev/null; do sleep 0.02; done; head -c 640M /dev/zero >/opt/other) >/dev/null 2>&1 &' ; ! install wrong2 >"$out/full-halfway.log" 2>&1; grep -q 'No space left' "$out/full-halfway.log" && grep -q 'Stopped while' "$out/full-halfway.log"; ok $? "the disk runs full halfway: it says where it stopped"
in_ wrong2 sh -c 'pkill head; rm -f /opt/other'; install wrong2 >"$out/after-full.log" 2>&1; ok $? "with room again it installs"
in_ wrong2 sh -c 'rm -rf /opt/loomos; umount /opt; rm -rf /opt/loomos'

echo "== Over a 0.3.0, cut off while that gets a place of its own"
V=45.8.2; in_ wrong2 sh -c "mkdir -p /opt/base; cp -r '$F/electron' /opt/base/electron; cp -r /give/old/src/app /give/old/src/system /give/old/src/package.json /opt/base/; chmod 755 /opt/base/system/loomos-session"
fine=0; for i in $(seq 15); do in_ wrong2 sh -c 'rm -rf /opt/loomos; cp -al /opt/base /opt/loomos'
  for _ in 1 2; do install wrong2 "timeout -s KILL 0.$((RANDOM % 7))$((RANDOM % 10))" >/dev/null 2>&1; done
  install wrong2 >"$out/over-cut-0.3.0.log" 2>&1 && in_ wrong2 sh -c '[ "$(readlink /opt/loomos/previous)" = versions/0.3.0-single ] && [ -f /opt/loomos/previous/app/main.js ] && [ -f /opt/loomos/previous/package.json ] && [ -x /opt/loomos/previous/electron/electron ] && [ -x /opt/loomos/previous/system/session ]' && fine=$((fine+1)); done
[ $fine = 15 ]; ok $? "$fine of 15 times 0.3.0 is kept whole and the new one is in place"

echo "== In use"
in_ wrong2 sh -c 'for u in loom anna; do systemctl start user@$(id -u $u); done; rm -rf /opt/base'
for u in loom anna; do as wrong2 $u 'systemctl --user set-environment LOOMOS_AI=/give/fake/test/fake-ai.js' >/dev/null; done
in_ wrong2 sudo -iu loom loom voice made-up-1 >"$out/voice-id.log" 2>&1; in_ wrong2 sh -c 'grep -q made-up-1 /home/loom/world/voice.json'; ok $? "a voice id is given from another desktop with one line"
in_ wrong2 sh -c 'echo sk-made-up-for-a-test | sudo -iu loom loom key' >"$out/key.log" 2>&1; [ "$(in_ wrong2 stat -c '%a %U' /home/loom/.config/loomos/key)" = "600 loom" ] && ! grep -q made-up "$out/key.log"; ok $? "and so is the key, which is not shown"
light='pgrep -u loom -f type=renderer'; core='pgrep -u loom -f core/serve.js'
answers() { has 'World: awake' as wrong2 "${1:-loom}" '/opt/loomos/bin/loom status'; }
as wrong2 loom 'printf "%s\n" "Call me Rosa." | loom' >/dev/null
login wrong2 loom a; wait_for wrong2 60 "$light"; ok $? "log in without a sound card or a microphone: the light runs"; sleep 5
has 'Screen: yes' as wrong2 loom 'loom status'; ok $? "and is connected to her core"
in_ wrong2 pkill -KILL -u loom -f core/serve.js; sleep 4; answers && [ "$(in_ wrong2 $core | wc -l)" = 1 ]; ok $? "the core is killed: it is back, once, over the socket that was left behind"
has 'Screen: yes' as wrong2 loom 'loom status' && has Rosa as wrong2 loom 'loom know'; ok $? "the same light found it again, and the name is still there"
was="$(in_ wrong2 pgrep -u loom -o -f electron/electron)"; in_ wrong2 kill -KILL "$was"; sleep 12; now="$(in_ wrong2 pgrep -u loom -o -f electron/electron)"; [ -n "$now" ] && [ "$now" != "$was" ] && has 'Screen: yes' as wrong2 loom 'loom status'; ok $? "the light is killed: another one comes by itself"
as wrong2 loom 'printf "%s\n" "I have been rushing all day." "Make it, please." | loom' >/dev/null; sleep 6
stopped() { in_ wrong2 pkill "-$1" -u loom -f 'electron|serve.js|cage'; }
stopped STOP; sleep 40; stopped CONT; sleep 6; has 'Screen: yes' as wrong2 loom 'loom status' && answers && has 'closed' as wrong2 loom 'loom close'; ok $? "everything stands still for 40 s, as in a sleep, and goes on"
login wrong2 loom b; sleep 12; [ "$(in_ wrong2 $core | wc -l)" = 1 ] && answers && [ "$(in_ wrong2 pgrep -u loom -c cage)" = 2 ]; ok $? "a second screen of the same user: two lights, one core, and she answers"
login wrong2 anna c; wait_for wrong2 60 'pgrep -u anna -f type=renderer'; sleep 4; answers anna && answers loom && [ "$(in_ wrong2 pgrep -c -f core/serve.js)" = 2 ]; ok $? "another user at the same time has a core and a world of their own"
! as wrong2 anna 'ls /home/loom/world /run/user/$(id -u loom)/loomos' 2>/dev/null | grep -q json; ok $? "and cannot see hers"
in_ wrong2 sh -c 'cat /home/loom/.local/state/loomos/*.log' >"$out/loom.log"; ! grep -qi 'rosa\|rushing' "$out/loom.log"; ok $? "the logs hold nothing that was said"
in_ wrong2 systemctl stop login-looma login-loomb login-annac 2>/dev/null; install wrong2 >"$out/while-in-use.log" 2>&1; ok $? "installing again while cores run"
echo; echo "$good good, $bad bad"; [ $bad = 0 ]
