#!/bin/bash
# In a virtual machine that runs the stick: opens many sticks that lost their power, one after the other, with the script of the
# stick itself. They stand behind each other on the second disk.
exec 2>&1; read -r slots size < <(sed -n 's/.*cut\.slots=\([0-9]*\),\([0-9]*\).*/\1 \2/p' /proc/cmdline)
mount --make-rprivate /; mkdir -p /run/other; mount --move /run/loomos/stick /run/other
mount --bind /dev/ttyS1 /dev/tty1; stty -F /dev/ttyS1 -echo
other=$(lsblk -dnpo NAME,SERIAL | awk '$2 == "slots" { print $1 }')
for ((i=0; i<slots; i++)); do
  echo "CUT AT $i"; loop=$(losetup -P -f --show --offset $((i * size + 1048576)) --sizelimit "$size" "$other"); udevadm settle -t 5
  rm -f /run/loomos/world
  unshare -m bash -c '
    mount -t vfat -o ro,noatime,umask=077 "$1"p2 /run/loomos/stick || { echo "CUT RESULT $2 {\"wrong\":\"the readable part does not mount\"}"; exit; }
    /usr/local/sbin/loomos-world 2>&1 | sed "s/^/CUT NOTE $2 /"
    echo "CUT WORLD $2 $(cat /run/loomos/world) key:$(ls /run/loomos/stick/loomos | grep -c world.key)"
    mountpoint -q /home/loom && runuser -u loom -- env HOME=/home/loom node /cut/check.js "$2"' - "$loop" "$i"
  cryptsetup close world 2>/dev/null; losetup -d "$loop"
done
echo "CUT DONE"; sync
