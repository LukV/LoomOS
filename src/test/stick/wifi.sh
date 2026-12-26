#!/usr/bin/env bash
# Joining Wi-Fi as she does it, with the real NetworkManager and kernel of the stick and two made-up radios:
# one plays the network at home, the other is the computer. Needs root, and the leftovers of build/stick.sh.
#   test/stick/wifi.sh <file for the log>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; stick=/var/tmp/loomos-stick
work="$(mktemp -d /var/tmp/loomos-wifi.XXXXXX)"; trap 'if mountpoint -q "$work/root/proc"; then umount "$work/root/proc"; fi; rm -rf --one-file-system "${work:?}"' EXIT
root="$work/root"; cp -a "$stick/root" "$root"
cp /etc/resolv.conf "$root/etc/resolv.conf"; mount -t proc proc "$root/proc"
inside() { chroot "$root" env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin DEBIAN_FRONTEND=noninteractive "$@"; }
inside apt-get update -qq; inside apt-get install -y -qq --no-install-recommends hostapd dnsmasq-base iw >/dev/null 2>&1
umount "$root/proc"; : >"$root/etc/resolv.conf"
inside systemctl -q disable loomos-world loomos-stick; inside systemctl -q mask hostapd
printf 'interface=wlan1\nssid=Home: upstairs\nhw_mode=g\nchannel=1\nwpa=2\nwpa_key_mgmt=WPA-PSK\nrsn_pairwise=CCMP\nwpa_passphrase=correct horse 9\n' >"$root/etc/hostapd.conf"
cat >"$root/usr/local/sbin/air" <<'E2'
#!/bin/sh
modprobe mac80211_hwsim radios=2; sleep 3
ip netns add home; iw phy phy1 set netns name home 2>/dev/null || iw phy "$(cat /sys/class/net/wlan1/phy80211/name)" set netns name home
ip netns exec home sh -c 'ip addr add 10.9.0.1/24 dev wlan1; hostapd -B /etc/hostapd.conf; dnsmasq --interface=wlan1 --bind-interfaces --dhcp-range=10.9.0.10,10.9.0.20 --port=0'
E2
cat >"$root/usr/local/sbin/try.js" <<'E2'
const s = require('/opt/loomos/current/core/system.js'), fs = require('fs'), { execFileSync } = require('child_process');
const say = (...a) => console.log('TRY', ...a.map((x) => JSON.stringify(x)));
const go = async (name, f) => { try { say(name, await f()); } catch (e) { say(name, { code: e.code, message: e.message }); } };
(async () => {
  let n = []; for (let i = 0; i < 10 && !n.length; i++) { n = await s.networks().catch((e) => { say('networks', e.code); return []; }); await new Promise((ok) => setTimeout(ok, 3000)); }
  say('networks', n);
  await go('wrong', () => s.join({ name: 'Home: upstairs', password: 'not the password' }));
  say('left behind', execFileSync('nmcli', ['-t', '-f', 'NAME', 'connection']).toString().split('\n').filter((l) => /Home/.test(l)).length);
  await go('right', () => s.join({ name: 'Home: upstairs', password: 'correct horse 9' }));
  say('status', await s.status());
  execFileSync('nmcli', ['connection', 'down', 'id', 'Home: upstairs']);
  await go('again without the password', () => s.join({ name: 'Home: upstairs' }));
  say('done');
})();
E2
chmod 755 "$root/usr/local/sbin/air"
printf '[Service]\nType=oneshot\nRemainAfterExit=yes\nExecStart=/usr/local/sbin/air\n' >"$root/etc/systemd/system/air.service"
printf '[Unit]\nAfter=air.service NetworkManager.service systemd-logind.service systemd-user-sessions.service\nRequires=air.service\nSuccessAction=poweroff-force\nFailureAction=poweroff-force\n[Service]\nUser=loom\nPAMName=login\nTTYPath=/dev/tty1\nStandardInput=tty-force\nStandardOutput=journal+console\nExecStart=/usr/bin/node /usr/local/sbin/try.js\n[Install]\nWantedBy=multi-user.target\n' >"$root/etc/systemd/system/try.service"
inside systemctl -q enable try
truncate -s 2500M "$work/disk"; mkfs.ext4 -q -L wifitest -d "$root" "$work/disk"
timeout 400 qemu-system-x86_64 -machine q35 -accel tcg,thread=multi -cpu max -smp 3 -m 2048 -kernel "$stick/vmlinuz" -initrd "$stick/initrd" \
  -append "root=LABEL=wifitest rw console=ttyS0 systemd.gpt_auto=0 loglevel=4" -device qemu-xhci -drive if=none,id=d,format=raw,file="$work/disk" -device usb-storage,drive=d \
  -nic none -display none -serial file:"$1" -no-reboot || true
grep -a 'TRY' "$1" | sed 's/.*TRY/TRY/' | tr -d '\r' | sort -u -s -k2,3 | tee "$1.short"
grep -q '"right" {}' "$1.short" && grep -q '"wrong" {"code":"wrong-password"' "$1.short" && grep -q '"left behind" 0' "$1.short" && grep -q '"network":"Home: upstairs"' "$1.short" && grep -q '"again without the password" {}' "$1.short" \
  && ! grep -a TRY "$1" | grep -q 'correct horse\|not the password'
