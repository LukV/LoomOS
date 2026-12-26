#!/usr/bin/env bash
# Builds the stick: an image that starts a computer straight into LoomOS, without touching its disk.
#   build/stick.sh <output folder>      needs root, and the tar from build/tar.sh
# Settings: KEYBOARD=be TIMEZONE=Europe/Brussels, also changeable later in loomos.txt on the stick.
# Ubuntu, because its boot loader and kernel are signed: it starts with Secure Boot on.
# Needs: debootstrap squashfs-tools dosfstools mtools fdisk grub-pc-bin grub-common grub-efi-amd64-signed shim-signed
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run this as root" >&2; exit 1; }
here="$(cd "$(dirname "$0")" && pwd)"; src="$(dirname "$here")"
out="$(mkdir -p "${1:?an output folder}" && cd "$1" && pwd)"
version="$(sed -n 's/^ *"version": *"\([0-9A-Za-z.]*\)".*/\1/p' "$src/package.json")"
tar="$src/../dist/loomos-$version.tar.gz"; [ -f "$tar" ] || { echo "First: build/tar.sh" >&2; exit 1; }
mirror=http://archive.ubuntu.com/ubuntu; suite=noble
work=/var/tmp/loomos-stick; root=$work/root
mkdir -p "$work"

inside() { chroot "$root" env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin HOME=/root LC_ALL=C.UTF-8 DEBIAN_FRONTEND=noninteractive "$@"; }
unmount() { for m in dev/pts dev proc sys; do if mountpoint -q "$root/$m"; then umount "$root/$m"; fi; done; }
mounts() { mount -t proc proc "$root/proc"; mount -t sysfs sys "$root/sys"; mount --bind /dev "$root/dev"; mount --bind /dev/pts "$root/dev/pts"; }
trap unmount EXIT
# Never while something of the building computer is still mounted inside it.
fresh() { unmount; if grep -q " $root" /proc/mounts; then echo "something is still mounted in $root" >&2; exit 1; fi; rm -rf --one-file-system /var/tmp/loomos-stick/root; mkdir -p "$root"; }
drop() { for f in "$@"; do rm -rf --one-file-system "${root:?}/${f:?}"; done; }   # inside the new system only

# The system without LoomOS takes longest and seldom changes, so it is kept between builds. Remove base to make it again.
if [ ! -d "$work/base" ]; then
  fresh
  echo "1/5  Ubuntu, as little as can carry her"
  debootstrap --variant=minbase --components=main,universe,restricted --include=ca-certificates "$suite" "$root" "$mirror" >"$work/debootstrap.log"
  printf 'deb %s %s main universe restricted\n' "$mirror" "$suite" "$mirror" "$suite-updates" "$mirror" "$suite-security" >"$root/etc/apt/sources.list"
  # Licences stay, manuals and translations do not.
  printf 'path-exclude=/usr/share/%s\n' 'doc/*' 'man/*' 'locale/*' 'info/*' 'help/*' 'lintian/*' >"$root/etc/dpkg/dpkg.cfg.d/small"
  echo 'path-include=/usr/share/doc/*/copyright' >>"$root/etc/dpkg/dpkg.cfg.d/small"
  printf '#!/bin/sh\nexit 101\n' >"$root/usr/sbin/policy-rc.d"; chmod 755 "$root/usr/sbin/policy-rc.d"
  mounts
  cp /etc/resolv.conf "$root/etc/resolv.conf"
  inside apt-get update -qq
  inside apt-get dist-upgrade -y -qq >/dev/null
  # The newer kernel of 24.04, for newer laptops. Its firmware comes in parts: those for laptops, not for data centres.
  kernel="$(inside apt-cache depends linux-image-generic-hwe-24.04 | sed -n 's/.*Depends: linux-image-\([0-9].*-generic\)$/\1/p' | head -1)"
  inside apt-get install -y -qq --no-install-recommends \
    systemd-sysv systemd-timesyncd udev dbus dbus-user-session libpam-systemd polkitd sudo kmod initramfs-tools zstd \
    "linux-image-$kernel" "linux-modules-$kernel" wireless-regdb firmware-sof-signed \
    linux-firmware-{amd-graphics,amd-misc,intel-graphics,intel-misc,intel-wireless,broadcom-wireless,marvell-wireless,mediatek,misc,qualcomm-wireless,realtek} \
    network-manager wpasupplicant cryptsetup-bin dmsetup e2fsprogs dosfstools fdisk procps less nano \
    console-setup kbd tzdata alsa-ucm-conf alsa-topology-conf rtkit \
    cage foot nodejs fonts-dejavu-core pipewire pipewire-pulse pipewire-alsa wireplumber \
    libnss3 libgbm1 libgl1-mesa-dri libegl1 libxss1 libgtk-3-0t64 libasound2t64 >"$work/apt.log" 2>&1 || { tail -20 "$work/apt.log"; exit 1; }
  inside apt-get clean
  unmount
  mv "$root" "$work/base"
else
  echo "1/5  Ubuntu, from the build before"
fi
fresh
rmdir "$root"; cp -a "$work/base" "$root"

echo "2/5  LoomOS, with the same install script as on a computer"
mounts
mkdir -p "$root/tmp/get"; tar -xzf "$tar" -C "$root/tmp/get" --strip-components=1
inside useradd --create-home --shell /bin/bash --comment LoomOS --groups netdev loom
inside chmod 700 /home/loom
# A password nobody knows, and then locked: the way in is the stick itself.
head -c 32 /dev/urandom | base64 | sed 's/^/loom:/' | inside chpasswd
inside /tmp/get/install.sh >"$work/install.log" 2>&1 || { cat "$work/install.log"; exit 1; }
inside passwd -q -l loom; inside passwd -q -l root
cp -r "$here/stick/files/." "$root/"
chown -R root:root "$root/etc/systemd" "$root/etc/NetworkManager" "$root/etc/sudoers.d" "$root/etc/initramfs-tools" "$root/usr/local"
chmod 440 "$root/etc/sudoers.d/loomos"
inside runuser -u loom -- touch /home/loom/.hushlogin   # her words first, not Ubuntu's
inside visudo -cq
inside systemctl -q enable loomos-world loomos-stick NetworkManager systemd-timesyncd
inside systemctl -q mask getty@tty1.service apt-daily.timer apt-daily-upgrade.timer motd-news.timer dpkg-db-backup.timer e2scrub_all.timer fstrim.timer \
  NetworkManager-wait-online.service systemd-networkd.service console-setup.service keyboard-setup.service
echo loomos >"$root/etc/hostname"; printf '127.0.0.1 localhost loomos\n::1 localhost\n' >"$root/etc/hosts"
: >"$root/etc/machine-id"; : >"$root/etc/fstab"

echo "3/5  Taking out what an ordinary laptop does not need"
kernel="$(ls "$root/lib/modules" | head -1)"; m="lib/modules/$kernel/kernel"
# These first are about safety and not about size: without a driver for them, the disks in the computer do not exist here.
drop "$m"/drivers/{nvme,ata,target,block/drbd}
find "$root/$m/drivers/md" -type f ! -name 'dm-crypt.ko*' -delete   # RAID and the like
find "$root/$m/drivers/scsi" -mindepth 1 -maxdepth 1 -type d -exec rm -rf --one-file-system {} +
find "$root/$m/drivers" \( -name 'vmd.ko*' -o -name 'virtio_blk.ko*' -o -name 'virtio_scsi.ko*' \) -delete
drop "$m"/drivers/{infiniband,media,staging,iio,isdn,atm,mtd,comedi,gpib,accel,fpga,hwtracing,vfio,vhost,ntb,rapidio,w1,parport,memstick,firewire,edac,crypto/intel/qat} \
  "$m"/drivers/net/{can,fddi,hamradio,wan,wwan} "$m"/drivers/gpu/drm/nouveau \
  "$m"/drivers/net/ethernet/{mellanox,netronome,chelsio,qlogic,broadcom/bnxt,intel/ice,intel/i40e,cavium,cisco,huawei,sfc,marvell/octeontx2,marvell/prestera,fungible,pensando} \
  "$m"/fs/{ocfs2,gfs2,ceph,smb,nfs,nfsd,btrfs,xfs,f2fs,jfs,bcachefs,reiserfs,afs,orangefs,ubifs,jffs2,dlm,lockd,ntfs3,nilfs2,erofs,udf,hfs,hfsplus} \
  "$m"/net/{sctp,openvswitch,ceph,batman-adv,tipc,rds,sunrpc,dccp,can,mpls,atm,ax25,appletalk,9p,mptcp,smc} "$m"/{zfs,v4l2loopback} "$m"/sound/soc/{mediatek,qcom,fsl,ti}
inside depmod "$kernel"
drop lib/firmware/{qcom,qed,liquidio,netronome,mellanox,dpaa2,cxgb4,cxgb3,bnx2,bnx2x,nvidia,imx,powervr,cavium,intel/ice,intel/vsc}
cat >"$root/etc/initramfs-tools/conf.d/loomos" <<'E2'
MODULES=list
COMPRESS=zstd
RESUME=none
E2
printf '%s\n' loop overlay squashfs vfat nls_cp437 nls_iso8859_1 nls_ascii nls_utf8 usb_storage uas sd_mod xhci_pci xhci_hcd ehci_pci ohci_pci uhci_hcd usbhid hid_generic \
  sdhci_pci sdhci_acpi mmc_block rtsx_pci rtsx_pci_sdmmc >"$root/etc/initramfs-tools/modules"
inside update-initramfs -c -k "$kernel" >"$work/initrd.log" 2>&1 || { cat "$work/initrd.log"; exit 1; }
cp -L "$root/boot/vmlinuz-$kernel" "$work/vmlinuz"; cp -L "$root/boot/initrd.img-$kernel" "$work/initrd"
unmount
drop tmp/get usr/sbin/policy-rc.d etc/resolv.conf var/lib/systemd/random-seed usr/share/icons/Humanity usr/share/icons/Humanity-Dark
for d in boot var/lib/apt/lists var/cache/apt var/cache/debconf var/log; do find "${root:?}/$d" -mindepth 1 -delete; done
: >"$root/etc/resolv.conf"
du -xsm "$root" | awk '{printf "     %d MB unpacked\n", $1}'

echo "4/5  One file of it"
rm -f /var/tmp/loomos-stick/system.squashfs
mksquashfs "$root" "$work/system.squashfs" -comp zstd -Xcompression-level "${LEVEL:-19}" -b 1M -noappend -quiet -no-progress -processors 3

echo "5/5  The image"
id="$(od -An -N4 -tx4 /dev/urandom | tr -d ' \n' | tr a-f A-F)"; uuid="${id:0:4}-${id:4:4}"
bytes=$(($(stat -c %s "$work/system.squashfs") + $(stat -c %s "$work/vmlinuz") + $(stat -c %s "$work/initrd")))
fat=$((bytes / 1048576 + 48))
rm -f /var/tmp/loomos-stick/fat.img; truncate -s "${fat}M" "$work/fat.img"
mkfs.vfat -F 32 -n LOOMOS -i "$id" "$work/fat.img" >/dev/null
cat >"$work/grub.cfg" <<E2
search --no-floppy --fs-uuid --set=root $uuid
set timeout_style=hidden
set timeout=1
set default=0
# gpt: the first start makes her partition. When the power goes just then, the table at the front is half written and Linux reads the copy at the end.
set common="boot=loomos loomos.stick=$uuid systemd.gpt_auto=0 gpt noresume quiet loglevel=3 vt.global_cursor_default=0"
menuentry "LoomOS" {
  linux /loomos/vmlinuz \$common
  initrd /loomos/initrd
}
menuentry "LoomOS, in text" {
  linux /loomos/vmlinuz \$common loomos.text
  initrd /loomos/initrd
}
menuentry "LoomOS, with simple graphics" {
  linux /loomos/vmlinuz \$common nomodeset
  initrd /loomos/initrd
}
E2
cat >"$work/loomos.txt" <<E2
# Settings of this stick. Any computer can change them. For example KEYBOARD=be and TIMEZONE=Europe/Brussels
KEYBOARD=${KEYBOARD:-us}
KEYBOARD_VARIANT=
TIMEZONE=${TIMEZONE:-Etc/UTC}
E2
put() { mcopy -i "$work/fat.img" "$1" "::$2"; }
mmd -i "$work/fat.img" ::EFI ::EFI/BOOT ::EFI/ubuntu ::boot ::boot/grub ::loomos
put /usr/lib/shim/shimx64.efi.signed.latest EFI/BOOT/BOOTX64.EFI
put /usr/lib/shim/mmx64.efi EFI/BOOT/mmx64.efi
put /usr/lib/grub/x86_64-efi-signed/grubx64.efi.signed EFI/BOOT/grubx64.efi
put "$work/grub.cfg" EFI/ubuntu/grub.cfg; put "$work/grub.cfg" boot/grub/grub.cfg; put "$work/loomos.txt" loomos.txt
put "$work/vmlinuz" loomos/vmlinuz; put "$work/initrd" loomos/initrd; put "$work/system.squashfs" loomos/system.squashfs

img="$out/loomos-$version-stick.img"
rm -f "$img.part"; truncate -s "$((fat + 4))M" "$img.part"
sfdisk -q "$img.part" <<E2
label: gpt
start=2048, size=2048, type=21686148-6449-6E6F-744E-656564454649, name=loomos-bios
start=4096, size=$((fat * 2048)), type=C12A7328-F81F-11D2-BA4B-00A0C93EC93B, name=loomos
E2
dd if="$work/fat.img" of="$img.part" bs=1M seek=2 conv=notrunc,sparse status=none
rm -f /var/tmp/loomos-stick/fat.img
# For computers without UEFI. The boot loader finds the readable partition by its number.
printf 'search --no-floppy --fs-uuid --set=root %s\nset prefix=($root)/boot/grub\nconfigfile $prefix/grub.cfg\n' "$uuid" >"$work/early.cfg"
grub-mkimage -O i386-pc -o "$work/core.img" -c "$work/early.cfg" -p /boot/grub biosdisk part_gpt fat search search_fs_uuid configfile normal linux echo test all_video
python3 -I "$here/stick/bios.py" "$img.part" "$work/core.img" /usr/lib/grub/i386-pc/boot.img
mv "$img.part" "$img"
(cd "$out" && sha256sum "${img##*/}" >"${img##*/}.sha256")
echo "$img  $(du -h --apparent-size "$img" | cut -f1)"
