'use strict';
// The room through the day (L1), and which text reads on it (L12). Works in the page and in Node.
(() => {
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
  const mix = (a, b, f) => a + (b - a) * f;
  const mix3 = (a, b, f) => [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f)];

  // The reference stops at midnight and starts at six. The night lasts until DAWN, then goes over into the first colours.
  const DAWN = 1.5;
  function roomAt(day, hour) {
    const first = day[0], last = day[day.length - 1];
    if (hour < first[0]) {
      const f = smooth((hour - (first[0] - DAWN)) / DAWN);
      return { top: mix3(last[1], first[1], f), bottom: mix3(last[2], first[2], f), dark: mix(last[3], first[3], f) };
    }
    let i = 0;
    while (i < day.length - 2 && hour > day[i + 1][0]) i++;
    const a = day[i], b = day[i + 1], f = clamp((hour - a[0]) / (b[0] - a[0]));
    return { top: mix3(a[1], b[1], f), bottom: mix3(a[2], b[2], f), dark: mix(a[3], b[3], f) };
  }

  // The glow of the dark hours lies over the whole picture. Its share of the room is counted here, before the rounding.
  const glow = (dark) => dark * 0.22;
  function colourAt(room, x, y, W, H) {
    const c = mix3(room.top, room.bottom, clamp(Math.hypot(x - W * 0.3, y + H * 0.1) / (Math.hypot(W, H) * 1.1)));
    const a = glow(room.dark);
    return c.map((v) => v + v * a * (1 - v / 255));
  }

  // A screen has 256 steps, too few for a slow gradient at night. Noise of one step hides them (L3).
  const TILE = 128;
  const noise = new Float32Array(TILE * TILE * 3);
  for (let i = 0, seed = 7; i < noise.length; i++) { seed = (seed * 16807) % 2147483647; noise[i] = seed / 2147483647; }
  function fillRows(pixels, W, H, from, to, room) {
    const { top, bottom } = room, a = glow(room.dark), far = Math.hypot(W, H) * 1.1, cx = W * 0.3;
    const d0 = bottom[0] - top[0], d1 = bottom[1] - top[1], d2 = bottom[2] - top[2];
    let p = 0;
    for (let y = from; y < to; y++) {
      const dy = y + H * 0.1, row = (y % TILE) * TILE;
      for (let x = 0; x < W; x++) {
        const dx = x - cx, f = Math.min(1, Math.sqrt(dx * dx + dy * dy) / far), n = (row + x % TILE) * 3;
        const r = top[0] + d0 * f, g = top[1] + d1 * f, b = top[2] + d2 * f;
        pixels[p] = r + r * a * (1 - r / 255) + noise[n] | 0;
        pixels[p + 1] = g + g * a * (1 - g / 255) + noise[n + 1] | 0;
        pixels[p + 2] = b + b * a * (1 - b / 255) + noise[n + 2] | 0;
        pixels[p + 3] = 255;
        p += 4;
      }
    }
  }

  const luminance = (c) => {
    const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

  const ENOUGH = 4.8;   // a little above 4.5, for the rounding and the noise
  // For text in `box` (parts of the screen): the colour, and the shade to lay behind it when the room alone is not enough.
  function textFor(look, hour, box = { x: 0.2, y: 0.7, w: 0.6, h: 0.2 }) {
    const room = roomAt(look.room.day, hour), behind = [];
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) behind.push(colourAt(room, (box.x + box.w * i / 4) * 1.6, box.y + box.h * j / 4, 1.6, 1));
    const worst = (colour, shade, a) => Math.min(...behind.map((c) => contrast(colour, mix3(c, shade, a))));
    const { onDark, onLight } = look.type;
    const [colour, shade] = worst(onDark, onLight, 0) >= worst(onLight, onDark, 0) ? [onDark, onLight] : [onLight, onDark];
    let a = 0;
    while (a < 1 && worst(colour, shade, a) < ENOUGH) a += 0.02;
    return { colour, shade, strength: Math.min(1, a), contrast: worst(colour, shade, Math.min(1, a)) };
  }

  const Room = { clamp, smooth, mix, mix3, roomAt, colourAt, fillRows, contrast, textFor };
  if (typeof module !== 'undefined') module.exports = Room; else window.Room = Room;
})();
