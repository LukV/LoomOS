# One line a minute: the memory of every process of LoomOS, in KB. Shared memory is divided over who shares it (PSS), and
# "own" is what only that process holds. Needs root, because Chromium closes its pages to everyone else.
#   memory.py <uid> <pages.json> <out.csv>
import json, os, sys, time
uid, pages, out = int(sys.argv[1]), sys.argv[2], sys.argv[3]
began = time.time()
def read(path):
    with open(path, "rb") as f: return f.read().decode("utf8", "replace")
def kind(pid, cmd, names):
    if "core/serve.js" in cmd: return "core"
    if "loom.js" in cmd: return "terminal"
    if "soak/drive.js" in cmd: return "test-driver"
    if "Xvfb" in cmd or "xvfb" in cmd: return "test-screen"
    if "electron" not in cmd: return None
    if "--type=renderer" in cmd: return "page " + "+".join(sorted(names.get(str(pid), ["unknown"])))
    for t in ("gpu-process", "zygote", "utility"):
        if "--type=" + t in cmd: return t
    return "main" if "--type=" not in cmd else "other"
with open(out, "w") as f:
    f.write("minute,pid,what,pss,own,threads,files\n")
    while True:
        try: names = json.loads(read(pages))
        except Exception: names = {}
        for pid in filter(str.isdigit, os.listdir("/proc")):
            try:
                if os.stat("/proc/" + pid).st_uid != uid and not any(l.startswith("Uid:") and str(uid) in l.split() for l in read(f"/proc/{pid}/status").split("\n")): continue
                what = kind(int(pid), read(f"/proc/{pid}/cmdline").replace("\0", " "), names)
                if not what: continue
                m = {l.split(":")[0]: int(l.split()[1]) for l in read(f"/proc/{pid}/smaps_rollup").split("\n")[1:] if l}
                f.write(f"{(time.time() - began) / 60:.1f},{pid},{what},{m['Pss']},{m['Private_Clean'] + m['Private_Dirty']},{len(os.listdir(f'/proc/{pid}/task'))},{len(os.listdir(f'/proc/{pid}/fd'))}\n")
            except (OSError, KeyError, IndexError): pass
        f.flush()
        time.sleep(60 - (time.time() - began) % 60)
