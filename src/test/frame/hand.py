# A hand on the keyboard and the mouse, through the X server: "key Tab Escape", "click 100 200", "move 100 200", "type Hello there".
import ctypes, sys, time

x11, xtst = ctypes.CDLL("libX11.so.6"), ctypes.CDLL("libXtst.so.6")
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XStringToKeysym.restype = ctypes.c_ulong
x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
d = ctypes.c_void_p(x11.XOpenDisplay(None))
what, rest = sys.argv[1], sys.argv[2:]
NAMES = {" ": "space", ".": "period", ",": "comma", "'": "apostrophe", "-": "minus", "/": "slash", "?": "question", "!": "exclam", ":": "colon", "_": "underscore"}
def press(name, down):
    xtst.XTestFakeKeyEvent(d, x11.XKeysymToKeycode(d, x11.XStringToKeysym(name.encode())), down, 0)
    x11.XFlush(d)
if what == "key":
    for name in rest:  # "Control_L+Alt_L+t" holds the first ones
        *held, last = name.split("+")
        for key in held: press(key, 1)
        for down in (1, 0):
            press(last, down)
            time.sleep(0.02)
        for key in held: press(key, 0)
elif what == "type":
    for c in " ".join(rest):
        shift = c.isupper() or c in "?!:_"
        if shift: press("Shift_L", 1)
        for down in (1, 0):
            press(NAMES.get(c, c), down)
            time.sleep(0.02)
        if shift: press("Shift_L", 0)
        time.sleep(0.03)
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
