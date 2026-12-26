# Makes a network that leads nowhere and writes down every packet on it, one line each: "udp 53", "tcp 40001", "other".
# Loopback counts too: that is where the servers of the tests listen.
import fcntl, os, socket, struct, sys, threading

s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
address = lambda ip: struct.pack("HH4s8x", socket.AF_INET, 0, socket.inet_aton(ip))
up = lambda name: fcntl.ioctl(s, 0x8914, struct.pack("16sh22x", name, 0x41))
up(b"lo")
tun = os.open("/dev/net/tun", os.O_RDWR)  # WebRTC ignores a computer with only 127.0.0.1
fcntl.ioctl(tun, 0x400454ca, struct.pack("16sH22x", b"nowhere", 0x1001))
fcntl.ioctl(s, 0x8916, struct.pack("16s16s8x", b"nowhere", address("10.77.0.1")))
fcntl.ioctl(s, 0x891c, struct.pack("16s16s8x", b"nowhere", address("255.255.255.0")))
up(b"nowhere")
none = address("0.0.0.0")
fcntl.ioctl(s, 0x890b, struct.pack("L16s16s16sHhLPhxxxxxxPLLH6x", 0, none, address("10.77.0.2"), none, 3, 0, 0, 0, 0, 0, 0, 0, 0))

seen = open(sys.argv[1], "w", buffering=1)
wire = socket.socket(socket.AF_PACKET, socket.SOCK_DGRAM, socket.htons(3))
print("ready", flush=True)


def drain():
    while True:
        os.read(tun, 65535)


threading.Thread(target=drain, daemon=True).start()
while True:
    data, (card, kind, way, _, _) = wire.recvfrom(65535)
    if way != 4 and card == "lo":
        continue  # on loopback each packet is seen going out and coming in
    if data[0] >> 4 == 4 and data[9] in (6, 17):
        at = (data[0] & 15) * 4
        source, port = struct.unpack("!HH", data[at:at + 4])
        seen.write(f"{'tcp' if data[9] == 6 else 'udp'} {port} from {source} {card}\n")
    elif data[0] >> 4 == 6 and data[6] in (6, 17):
        source, port = struct.unpack("!HH", data[40:44])
        seen.write(f"{'tcp6' if data[6] == 6 else 'udp6'} {port} from {source} {card}\n")
    else:
        # The kernel itself says hello to its neighbours on IPv6 now and then.
        seen.write(f"{'icmp6' if data[0] >> 4 == 6 else 'other'} 0 from 0 {card}\n")
