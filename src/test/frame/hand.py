# A hand on the keyboard and the mouse, through the X server: "key Tab Escape", "click 100 200", "move 100 200".
import ctypes, sys, time

x11, xtst = ctypes.CDLL("libX11.so.6"), ctypes.CDLL("libXtst.so.6")
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XStringToKeysym.restype = ctypes.c_ulong
x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
d = ctypes.c_void_p(x11.XOpenDisplay(None))
what, rest = sys.argv[1], sys.argv[2:]
if what == "key":
    for name in rest:
        code = x11.XKeysymToKeycode(d, x11.XStringToKeysym(name.encode()))
        for down in (1, 0):
            xtst.XTestFakeKeyEvent(d, code, down, 0)
            x11.XFlush(d)
            time.sleep(0.02)
else:
    xtst.XTestFakeMotionEvent(d, -1, round(float(rest[0])), round(float(rest[1])), 0)
    x11.XSync(d, 0)
    time.sleep(0.03)
    if what == "click":
        for down in (1, 0):
            xtst.XTestFakeButtonEvent(d, 1, down, 0)
            x11.XFlush(d)
            time.sleep(0.03)
x11.XSync(d, 0)
