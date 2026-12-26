#!/usr/bin/env python3
# K8 with a real cut, on the encrypted partition of the stick. Needs root, qemu-system-x86, mtools and the leftovers of build/stick.sh
# (vmlinuz, initrd) that belong to the image. No KVM needed.
#   run.py <image> <work folder> writes [cuts]    QEMU writes down every write and flush that reaches the stick. Each cut keeps
#        everything up to the last flush before a random moment, and of what came after it only some, in part torn. That is what a stick
#        may do when it is pulled out. Then the stick's own scripts and the real core start from each of them.
#        ONLY=made cuts only while the first start makes her partition
#   run.py <image> <work folder> kill [times]     kills QEMU while the core saves, and starts the same stick again
import json, os, random, re, shutil, socket, struct, subprocess, sys, threading, time
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(HERE, "../../.."); LEFT = os.environ.get("LEFT", "/var/tmp/loomos-stick")
image, work, how = sys.argv[1:4]; count = int(sys.argv[4]) if len(sys.argv) > 4 else (200 if how == "writes" else 10)
seed = int(os.environ.get("SEED", time.time())); random.seed(seed)
os.makedirs(work, exist_ok=True); at = lambda *p: os.path.join(work, *p)
SIZE = (os.path.getsize(image) // 1048576 + 520) * 1048576; FIRST, ROOM = 3072, 1000

def initrd():
    files = {"cut/" + f: open(os.path.join(HERE, f), "rb").read() for f in ("state.js", "writer.js", "check.js", "verify.sh", "writer.service", "verify.service")}
    files["cut/test/fake-ai.js"] = open(os.path.join(SRC, "test/fake-ai.js"), "rb").read()
    start = open(os.path.join(SRC, "build/stick/files/etc/initramfs-tools/scripts/loomos")).read().rstrip()
    assert start.endswith("}")
    files["scripts/loomos"] = (start[:-1] + """  cp -r /cut "$rootmnt/cut"; ln -s /opt/loomos/current/core "$rootmnt/cut/core"
  for u in writer verify; do cp "/cut/$u.service" "$rootmnt/etc/systemd/system/cut-$u.service"; done
}
""").encode()
    # A second archive behind the first one: the kernel lays it over the other.
    out = bytearray(open(LEFT + "/initrd", "rb").read()); out += bytes(-len(out) % 512); number = 0
    def put(name, mode, data=b""):
        nonlocal number; number += 1; name = name.encode() + b"\0"
        out.extend(b"070701" + b"".join(b"%08X" % v for v in (number, mode, 0, 0, 1, 0, len(data), 0, 0, 0, 0, len(name), 0)) + name)
        out.extend(bytes(-(110 + len(name)) % 4)); out.extend(data); out.extend(bytes(-len(data) % 4))
    for d in ("cut", "cut/test"): put(d, 0o40755)
    for name, data in files.items(): put(name, 0o100755, data)
    put("TRAILER!!!", 0)
    open(at("initrd"), "wb").write(out)

uuid = None
def boot(name, stick, more, words):
    global uuid
    if not uuid:
        with open(image, "rb") as f: f.seek(2097152 + 67); b = f.read(4)
        uuid = "%02X%02X-%02X%02X" % (b[3], b[2], b[1], b[0])
    log = at(name + ".log")
    if os.path.exists(log): os.remove(log)
    p = subprocess.Popen(["qemu-system-x86_64", "-machine", "q35", "-accel", "tcg,thread=multi,tb-size=512", "-cpu", "max", "-smp", "2", "-m", "2048",
        "-kernel", LEFT + "/vmlinuz", "-initrd", at("initrd"), "-append",
        f"boot=loomos loomos.stick={uuid} systemd.gpt_auto=0 gpt noresume console=ttyS0 loglevel=4 systemd.mask=loomos-stick.service systemd.mask=NetworkManager.service systemd.mask=systemd-timesyncd.service " + words,
        "-device", "qemu-xhci", *stick, "-serial", "file:" + log, *more, "-nic", "none", "-display", "none", "-no-reboot"], stdin=subprocess.DEVNULL)
    return p, log
def lines(log):
    try: text = open(log, "rb").read().decode("utf8", "replace")
    except FileNotFoundError: return []
    return [l.split("CUT ", 1)[1].rstrip() for l in text.replace("\r", "").split("\n") if "CUT " in l]
def until(p, log, test, seconds, what):
    end = time.time() + seconds
    while time.time() < end:
        if any(re.match(test, l) for l in lines(log)): return True
        if p.poll() is not None: break
        time.sleep(0.5)
    print(f"never seen: {what}\n" + "\n".join(lines(log)[-10:]), flush=True); return False
drive = lambda path: ["-blockdev", f"driver=file,filename={path},node-name=f0,cache.direct=off", "-blockdev", "driver=raw,file=f0,node-name=stick", "-device", "usb-storage,drive=stick,write-cache=on"]
def fresh(path):
    subprocess.run(["cp", "--sparse=always", image, path], check=True); os.truncate(path, SIZE)
def last_promise(f):
    best = None
    for n in range(ROOM):
        f.seek((FIRST + n) * 512); r = f.read(512)
        if r[:1] == b"{":
            r = json.loads(r.rstrip(b"\0"))
            if not best or r["n"] > best["n"]: best = r
    return best
same = lambda a, b: all(a.get(k) == b.get(k) for k in ("you", "her", "voice", "apps"))
def answers():      # plays the person who types the passphrase
    path = at("tty"); s = socket.socket(socket.AF_UNIX)
    for _ in range(100):
        try: s.connect(path); break
        except OSError: time.sleep(0.2)
    seen = b""
    while True:
        try: got = s.recv(4096)
        except OSError: return
        if not got: return
        seen += got
        if b"  > " in seen: seen = b""; time.sleep(0.3); s.sendall(b"eight or more\n")

def writes():
    fresh(at("stick.img")); base = at("base.img"); subprocess.run(["cp", "--sparse=always", at("stick.img"), base], check=True)
    # The running system is not looked at again, and leaving it out makes a hundred sticks fit on this disk.
    with open(base, "r+b") as f:
        found = subprocess.run(["grep", "-aobUP", r"hsqs", base], capture_output=True).stdout; start = used = 0
        for l in found.splitlines():      # the same four letters can stand anywhere, so take the one that is a whole system
            f.seek(int(l.split(b":")[0])); head = f.read(48)
            if len(head) == 48 and head[28:30] == b"\4\0" and 1e8 < struct.unpack("<Q", head[40:])[0] < SIZE: start, used = f.tell() - 48, struct.unpack("<Q", head[40:])[0]
        assert used, "the system is not found in the image"
    subprocess.run(["fallocate", "-p", "-o", str(start), "-l", str(used), base], check=True)
    if os.path.exists(at("log")): os.remove(at("log"))
    open(at("log"), "w").close()
    log_drive = ["-blockdev", f"driver=blklogwrites,node-name=stick,file.driver=file,file.filename={at('stick.img')},log.driver=file,log.filename={at('log')},log-sector-size=512", "-device", "usb-storage,drive=stick,write-cache=on"]
    p, log = boot("write", log_drive, [], f"systemd.wants=cut-writer.service cut.ops={os.environ.get('OPS', '150')},seal")
    ok = until(p, log, "DONE|WRONG .*writer", 3000, "the end of the writing"); time.sleep(3); p.kill(); p.wait()
    if not ok: sys.exit(1)
    entries, promises = [], []
    with open(at("log"), "rb") as f:
        size = os.path.getsize(at("log")); pos = 512
        while pos + 512 <= size:
            f.seek(pos); sector, n, flags, length = struct.unpack("<QQQQ", f.read(32))
            if n == 0 and flags == 0: break
            data = pos + 512; here = 0 if flags & 4 else n * 512
            if here and FIRST <= sector < FIRST + ROOM:
                f.seek(data); promises.append((len(entries), json.loads(f.read(512).rstrip(b"\0"))))
            entries.append((sector, n, flags, data)); pos = data + here
    flushes = sum(1 for e in entries if e[2] & 1)
    made = promises[0][0]; seal = next((i for i, r in promises if r["what"] == "sealed"), len(entries)); before = max((i for i, r in promises if i < seal), default=seal)
    print(f"seed {seed}. {len(entries)} writes, {flushes} flushes, {len(promises)} promises. The stick is made in the first {made}, the passphrase set in {before} to {seal}", flush=True)
    assert flushes > 20, "the computer never asks the stick to flush, so this model does not hold"
    cuts = sorted([random.randrange(1, made) for _ in range(count // 5)] + [random.randrange(before, seal + 1) for _ in range(count // 5)] + [random.randrange(made, len(entries)) for _ in range(count - 2 * (count // 5))])
    if os.environ.get("ONLY") == "made": cuts = sorted(random.choices(range(1, made), k=count))      # only while her partition is being made
    good = bad = 0; states = {}
    f = open(at("log"), "rb")
    for part in range(0, len(cuts), 40):
        some = cuts[part:part + 40]
        room = shutil.disk_usage(work).free; assert room > 10e9, f"only {room // 10**9} GB free on this disk, and that must not run full"
        with open(at("slots.img"), "wb") as o: o.truncate(SIZE * len(some) + 2 * 1048576)      # a MB before and after, so that the computer sees no second stick to start from
        for i, cut in enumerate(some):
            flush = max((j for j in range(cut) if entries[j][2] & 1), default=-1); keep = random.choice([0, 0.5, 0.9, 1]); at0 = i * SIZE + 1048576
            subprocess.run(["cp", "--sparse=always", base, at("one.img")], check=True)
            with open(at("one.img"), "r+b") as o:
                for j in range(cut):
                    sector, n, flags, data = entries[j]
                    if flags & 4 or not n: continue
                    size = n * 512
                    if j > flush and not flags & 2:
                        if random.random() > keep: continue
                        if random.random() < 0.2: size = random.randrange(0, n + 1) * 512
                    f.seek(data); o.seek(sector * 512); o.write(f.read(size))
            subprocess.run(["dd", "if=" + at("one.img"), "of=" + at("slots.img"), "bs=1M", f"seek={at0 // 1048576}", "conv=notrunc,sparse", "status=none"], check=True)
        threading.Thread(target=answers, daemon=True).start()
        p, log = boot("verify", drive(image), ["-serial", f"unix:{at('tty')},server,nowait", "-drive", f"if=none,id=slots,format=raw,file={at('slots.img')}", "-device", "usb-storage,drive=slots,serial=slots"],
            f"systemd.mask=loomos-world.service systemd.wants=cut-verify.service cut.slots={len(some)},{SIZE}")
        until(p, log, "DONE", 3600, "the end of the checking"); p.kill(); p.wait(); shutil.copy(log, at(f"verify-{part}.log"))
        said = lines(log)
        for i, cut in enumerate(some):
            r = next((json.loads(l.split(" ", 2)[2]) for l in said if l.startswith(f"RESULT {i} ")), {"wrong": "no answer"}); world = next((l for l in said if l.startswith(f"WORLD {i} ")), "")
            known = [x for j, x in promises if j < cut]; coming = [x for j, x in promises if j >= cut][:1]
            if "wrong" in r: fault = r["wrong"]
            elif not known: fault = None if not r["you"] else "a name from nowhere"
            elif not any(same(r, x) for x in known[-1:] + coming) and not between(r, known[-1], coming): fault = f"promised {known[-1]}, next {coming}"
            elif r["aside"]: fault = "a damaged file"
            else: fault = None
            if len([x for x in r.get("said", []) if x.startswith("You said")]) != 1: fault = fault or "she does not answer"
            if " lost " in world: fault = "her world is lost: " + "; ".join(l for l in said if l.startswith(f"NOTE {i} "))
            if any(x["what"] == "sealed" for x in known) and "key:0" not in world: fault = fault or "the key is still there"
            states[world.split(" ", 2)[-1]] = states.get(world.split(" ", 2)[-1], 0) + 1
            if fault: bad += 1; print(f"FAIL cut at write {cut}: {fault}\n     got {r} {world}", flush=True)
            else: good += 1
        print(f"{good} good, {bad} bad", flush=True)
    os.remove(at("slots.img")); os.remove(at("one.img")); print(states); sys.exit(bool(bad))
# Between two promises each thing is as it was or as it becomes.
def between(r, a, coming):
    if not coming: coming = [a]
    b = coming[0]
    if any(r[k] not in (a[k], b[k]) for k in ("you", "her", "voice")): return False
    return all(r["apps"].get(i) in (a["apps"].get(i), b["apps"].get(i)) for i in {*r["apps"], *a["apps"], *b["apps"]})

def kill():
    fresh(at("stick.img")); good = bad = 0
    for turn in range(count + 1):
        with open(at("stick.img"), "rb") as f: before = last_promise(f)
        p, log = boot(f"kill-{turn}", drive(at("stick.img")), [], "systemd.wants=cut-writer.service cut.ops=900")
        ok = until(p, log, "START|WRONG", 600, "her start"); there = next((json.loads(l[6:]) for l in lines(log) if l.startswith("START")), None)
        if turn:
            if ok and there and (same(there, before) or between(there, before, []) or only_one(there, before)): good += 1; print(f"ok   {turn}: after promise {before['n']} ({before['what']}), {len(there['apps'])} apps", flush=True)
            else: bad += 1; print(f"FAIL {turn}: promised {before}\n     got {there}", flush=True)
        time.sleep(random.uniform(5, 45)); p.kill(); p.wait()
    print(f"{good} good, {bad} bad"); sys.exit(bool(bad))
# At most the step that was going on may be there or not: one name, or one app.
def only_one(a, b):
    return sum(a[k] != b[k] for k in ("you", "her", "voice")) + sum(a["apps"].get(i) != b["apps"].get(i) for i in {*a["apps"], *b["apps"]}) <= 1

initrd(); {"writes": writes, "kill": kill}[how]()
