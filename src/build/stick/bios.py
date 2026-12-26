# What grub-install does for a disk with a BIOS partition, without needing a device: the first sector points to the
# second stage, which starts with a list of where the rest of it lies.
import struct
import sys

image, core, boot = sys.argv[1:]
START = 2048                                   # first sector of the BIOS partition, see stick.sh
data = bytearray(open(core, 'rb').read())
assert len(data) <= 1024 * 1024
struct.pack_into('<QHH', data, 512 - 12, START + 1, (len(data) + 511) // 512 - 1, 0x820)
first = bytearray(open(boot, 'rb').read())
with open(image, 'r+b') as f:
    old = f.read(512)
    first[440:512] = old[440:512]              # keep the partition table
    struct.pack_into('<Q', first, 0x5c, START)
    first[0x64] = 0xff                         # the disk it was started from
    first[0x66:0x68] = b'\x90\x90'             # and trust that number
    f.seek(0)
    f.write(first)
    f.seek(START * 512)
    f.write(data)
