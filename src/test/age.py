# Runs the real age program with a passphrase. It only reads one from a terminal, so it gets one: python3 -I age.py PASSPHRASE age ...
import os, pty, sys, select
pid, fd = pty.fork()
if pid == 0:
    os.execvp(sys.argv[2], sys.argv[2:])
seen, answered = b'', 0
while True:
    try:
        part = os.read(fd, 4096)
    except OSError:
        break
    if not part:
        break
    seen += part
    while seen.count(b'assphrase') > answered and seen.rstrip().endswith(b':'):
        answered = seen.count(b'assphrase')
        os.write(fd, sys.argv[1].encode() + b'\n')
_, status = os.waitpid(pid, 0)
sys.stderr.buffer.write(seen)
sys.exit(os.waitstatus_to_exitcode(status))
