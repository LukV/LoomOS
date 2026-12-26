#!/usr/bin/env bash
# K17: the stick in a virtual machine beside a disk that must not change.
#   test/stick/run.sh <image> <folder for pictures and logs> [uefi|bios]
# Needs qemu-system-x86, ovmf, mtools and imagemagick. Without KVM a start takes some minutes. WAIT sets how many seconds to wait at most.
# uefi is with Secure Boot on and the keys that computers are sold with.
set -uo pipefail
image="$1"; out="$(mkdir -p "$2" && cd "$2" && pwd)"; way="${3:-uefi}"; WAIT="${WAIT:-600}"
work="$(mktemp -d /var/tmp/loomos-vm.XXXXXX)"; vm=; good=0; bad=0
trap '[ -z "$vm" ] || kill "$vm" 2>/dev/null; rm -rf "${work:?}"' EXIT
ok() { if [ "$1" = 0 ]; then good=$((good+1)); echo "ok   $2"; else bad=$((bad+1)); echo "FAIL $2"; fi; }

# A stick of 8 GB with the image on it, and the only change: tell the serial port what happens.
cp --sparse=always "$image" "$work/stick.img"; truncate -s 8G "$work/stick.img"
fat="$work/stick.img@@2M"
for f in EFI/ubuntu/grub.cfg boot/grub/grub.cfg; do
  mcopy -n -i "$fat" "::$f" "$work/grub.cfg"
  sed -i 's/ quiet loglevel=3/ console=tty0 console=ttyS0,115200 loglevel=6 systemd.show_status=1 systemd.journald.forward_to_console=1/' "$work/grub.cfg"
  mcopy -o -i "$fat" "$work/grub.cfg" "::$f"
done
# The disk of the computer: a system someone uses, with files and swap.
truncate -s 1G "$work/disk.img"
printf 'label: gpt\nsize=700M, type=0FC63DAF-8483-4772-8E79-3D69D8477DE4, name=root\ntype=0657FD6D-A4AB-43C4-84E5-0933C84B4F4F, name=swap\n' | sfdisk -q "$work/disk.img"
truncate -s 700M "$work/fs"; mkdir "$work/files"; head -c 20M /dev/urandom >"$work/files/holiday"; mkfs.ext4 -q -d "$work/files" "$work/fs"
dd if="$work/fs" of="$work/disk.img" bs=1M seek=1 conv=notrunc status=none; mkswap -q --offset 736100352 "$work/disk.img" 2>/dev/null || true
before="$(sha256sum <"$work/disk.img")"

hmp() { python3 -I - "$work/mon" "$@" <<'E2'
import socket, sys, time
s = socket.socket(socket.AF_UNIX); s.connect(sys.argv[1]); s.settimeout(1)
for c in sys.argv[2:]:
    s.sendall((c + '\n').encode()); time.sleep(0.15)
try:
    while s.recv(65536): pass
except Exception: pass
E2
}
picture() { hmp "screendump $work/p.ppm"; sleep 1; convert "$work/p.ppm" "$out/$1.png"; }
# Types a line, for the letters, digits, spaces and dashes that the tests use.
type_() { local k=() c; for ((i=0; i<${#1}; i++)); do c="${1:i:1}"; case "$c" in ' ') c="spc" ;; -) c="minus" ;; .) c="dot" ;; [A-Z]) c="shift-${c,,}" ;; esac; k+=("sendkey $c 60"); done; hmp "${k[@]}" "sendkey ret 60"; }
start() { # name of the log
  local fw=()
  if [ "$way" = uefi ]; then
    [ -f "$work/vars" ] || cp /usr/share/OVMF/OVMF_VARS_4M.ms.fd "$work/vars"
    fw=(-global driver=cfi.pflash01,property=secure,value=on -drive if=pflash,format=raw,unit=0,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.secboot.fd -drive if=pflash,format=raw,unit=1,file="$work/vars")
  fi
  qemu-system-x86_64 -machine q35,smm=on -accel tcg,thread=multi,tb-size=1024 -cpu max -smp 3 -m 3072 "${fw[@]}" \
    -device qemu-xhci -drive if=none,id=stick,format=raw,file="$work/stick.img" -device usb-storage,drive=stick,bootindex=1,removable=on \
    -drive if=none,id=disk,format=raw,file="$work/disk.img" -device ide-hd,drive=disk,bus=ide.0 \
    -vga std -device intel-hda -device hda-duplex,audiodev=a -audiodev none,id=a -nic none \
    -display none -serial file:"$out/$1.log" -monitor unix:"$work/mon",server,nowait &
  vm=$!; sleep 2; began=$(date +%s); }
seen() { for _ in $(seq "$WAIT"); do grep -aqE "$2" "$out/$1.log" && return 0; kill -0 "$vm" 2>/dev/null || return 1; sleep 1; done; return 1; }
off() { hmp system_powerdown; for _ in $(seq 120); do kill -0 "$vm" 2>/dev/null || { vm=; return 0; }; sleep 1; done; kill "$vm"; vm=; return 1; }
# Waits until something is drawn.
drawn() { for _ in $(seq $((WAIT / 5))); do picture "$1"; [ "$(convert "$out/$1.png" -format '%[fx:maxima>0.15]' info:)" = 1 ] && return 0; sleep 5; done; return 1; }

start "$way-first"
seen "$way-first" 'Started loomos-stick'; ok $? "the stick starts ($way), and her session with it, after $(($(date +%s) - began)) s"
if [ "$way" = uefi ]; then grep -aqi 'secureboot: *secure boot enabled\|Kernel is locked down from EFI Secure Boot' "$out/$way-first.log"; ok $? "with Secure Boot on"; fi
! grep -aqE 'loomos-world.*(failed|error|not|no room)' "$out/$way-first.log"; ok $? "her world is made without a complaint"
sleep 45; drawn "$way-first"; ok $? "there is a picture on the screen, after $(($(date +%s) - began)) s"
if [ "$way" = uefi ]; then
  hmp 'sendkey ctrl-alt-f2 200'; sleep 40; picture text-1
  type_ status; sleep 15; picture text-2
  type_ passphrase; sleep 4; type_ 'eight or more'; sleep 4; type_ 'eight or more'
  # Without KVM and on a busy machine the slow lock takes minutes, so wait for its end and not for a time.
  for _ in $(seq "$WAIT"); do grep -aqE 'loomos-seal' "$out/$way-first.log" && grep -a -A999 'loomos-seal' "$out/$way-first.log" | grep -aqE 'sudo.*session closed' && break; sleep 1; done
  sleep 5; picture text-3-locked
fi
off; ok $? "the power button turns it off"
sfdisk -d "$work/stick.img" 2>/dev/null | grep -o 'name=.*' | tr '\n' ' ' | grep -q 'loomos-world'; ok $? "her world has its own partition on the stick"
if [ "$way" = uefi ]; then
  ! mdir -b -i "$fat" ::loomos | grep -qi world.key; ok $? "with a passphrase, the key beside her world is gone"
  start "$way-second"; seen "$way-second" 'Starting loomos-world'; sleep 30; picture locked-1
  type_ 'not the words'; sleep 30; type_ 'eight or more'
  seen "$way-second" 'Started loomos-stick'; ok $? "a second start asks for the passphrase, refuses a wrong one, and opens with the right one"
  picture locked-2; off
fi
[ "$before" = "$(sha256sum <"$work/disk.img")" ]; ok $? "the disk of the computer is the same, byte for byte"
echo; echo "$good good, $bad bad"; [ $bad = 0 ]
