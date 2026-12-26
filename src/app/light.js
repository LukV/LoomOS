'use strict';
// Her light: a thread of thin lines (L4 to L10). Ported from spec/look-reference.html, Clay with the lines set to Light.
// Colours, widths, strengths and distances come from the look (W18). What is written here is how a thread moves.
// The page gives it two sound levels, `heard.you` and `heard.her`, from 0 to 1, and calls step and draw for every frame.
(() => {
  const Room = typeof module !== 'undefined' ? require('./room.js') : window.Room;
  const { clamp, smooth, mix, mix3 } = Room;

  const POINTS = 130, STOPS = 12;
  const RATE = 120, KEEP = 720;            // recent loudness, so that a sound travels along the thread. Longest: 5 s and a bit
  const CURL = 3.3, UNCURL = 2.5;          // seconds. Never faster, so it is always one movement (L8)
  const ROOM_AGAIN = 0.35;                 // a new room is painted once its colours moved this much of one step

  const pick = (range, u) => { const p = (0.5 - 0.5 * Math.cos(u * 6.283)) * 1.999, i = Math.floor(p); return mix3(range[i], range[i + 1], p - i); };
  const css = (c, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

  // A value on its way to another. It starts with the speed it has, so a change under way bends and never jumps.
  class Way {
    constructor(v) { this.v = v; this.speed = 0; this.to = v; this.left = 0; }
    go(to, seconds) { Object.assign(this, { to, from: this.v, start: this.speed * seconds, long: seconds, left: seconds }); }
    step(dt) {
      if (this.left <= 0) { this.speed = 0; return; }
      this.left = Math.max(0, this.left - dt);
      const s = 1 - this.left / this.long, was = this.v;
      this.v = this.from + (this.to - this.from) * s * s * (3 - 2 * s) + this.start * s * (1 - s) * (1 - s);
      if (dt > 0) this.speed = (this.v - was) / dt;
      if (!this.left) { this.v = this.to; this.speed = 0; }
    }
  }

  class Light {
    constructor(canvas, look, { reduced = false } = {}) {
      this.canvas = canvas;
      this.heard = { you: 0, her: 0 };
      this.gathering = false;              // the lines draw together before she speaks
      this.reduced = reduced;
      this.t = 0; this.wake = 0; this.you = 0; this.her = 0; this.gather = 0;
      this.curl = new Way(0); this.size = new Way(0.5); this.warmth = new Way(0); this.aside = new Way(0); this.up = new Way(0);
      this.frozen = false;
      this.yours = new Float32Array(KEEP); this.hers = new Float32Array(KEEP); this.head = 0; this.carry = 0;
      this.setLook(look);
    }
    setLook(look) {
      this.look = look;
      const { count, thinnest, thickest } = look.lines;
      this.lines = Array.from({ length: Math.round(count) }, (_, j) => {
        const r = (n) => { const v = Math.sin((j + 1) * n) * 43758.5453; return v - Math.floor(v); };
        return { p: r(12.99) * 6.283, k: 1.1 + r(78.23) * 2.1, v: (0.25 + r(39.42) * 0.55) * (j % 2 ? 1 : -1), s: 0.25 + 0.75 * r(93.99), h: r(27.17), w: thinnest + r(53.7) * (thickest - thinnest) };
      });
      this.painted = null;
    }

    // ---- What an app may do with it

    shape({ form, size, warmth, seconds } = {}) {
      const long = clamp(Number.isFinite(seconds) ? seconds : 2, 0.3, 60), slow = this.reduced ? 1.5 : 1;
      this.frozen = false;
      if (form === 'circle' && this.curl.to !== 1) this.curl.go(1, Math.max(CURL, Math.min(long, 6)) * slow);
      if (form === 'line' && this.curl.to !== 0) this.curl.go(0, Math.max(UNCURL, Math.min(long, 6)) * slow);
      if (Number.isFinite(size)) this.size.go(clamp(size), long);
      if (Number.isFinite(warmth)) this.warmth.go(clamp(warmth), long);
    }
    freeze() { this.frozen = true; }
    release() {
      this.shape({ form: 'line', size: 0.5, warmth: 0, seconds: UNCURL });
      this.stepBack({ back: false });
    }
    // For apps with a picture of their own (A31): she becomes a small line at the bottom.
    stepBack({ back = true, seconds = 1.5 } = {}) { this.aside.go(back ? 1 : 0, clamp(Number(seconds) || 1.5, 0.8, 10)); }

    // She makes room for the icons below her.
    lift(up) { this.up.go(up ? 1 : 0, this.reduced ? 1.6 : 0.9); }

    // ---- Time

    step(dt) {
      const still = this.frozen;
      if (!still) for (const way of [this.curl, this.size, this.warmth]) way.step(dt);
      this.aside.step(dt); this.up.step(dt);
      if (!still) this.t += dt * this.look.movement.speed * (this.reduced ? 0.4 : 1);
      const { you, her } = this.heard, g = this.gathering ? 1 : 0;
      this.you += (you - this.you) * Math.min(1, dt * (you > this.you ? 9 : 2.8));
      this.her += (her - this.her) * Math.min(1, dt * (her > this.her ? 9 : 2.8));
      this.gather += (g - this.gather) * Math.min(1, dt * (g > this.gather ? 2.5 : 6));
      this.wake = clamp(this.wake + dt / 3.8);
      this.carry += dt * RATE;
      while (this.carry >= 1) { this.carry--; this.head = (this.head + 1) % KEEP; this.yours[this.head] = this.you; this.hers[this.head] = this.her; }
    }
    // Averaged over a moment, and between two samples, so a sound arrives as a swell and never as a step.
    past(track, seconds) {
      let sum = 0;
      for (let i = 0; i < 5; i++) {
        const back = clamp((seconds + i * 0.09) * RATE - this.carry, 0, KEEP - 2), n = Math.floor(back), f = back - n;
        sum += track[(this.head - n + KEEP) % KEEP] * (1 - f) + track[(this.head - n - 1 + KEEP) % KEEP] * f;
      }
      return sum / 5;
    }

    // ---- The room

    // Painted beside the picture in small parts, so that a new minute never costs a frame.
    paintRoom(hour, W, H, inOneGo) {
      const room = Room.roomAt(this.look.room.day, hour), now = [...room.top, ...room.bottom];
      const fits = this.painted?.W === W && this.painted.H === H;
      if (fits && !this.painting && now.every((v, i) => Math.abs(v - this.painted.now[i]) < ROOM_AGAIN)) return;
      if (this.painting && (this.painting.W !== W || this.painting.H !== H)) this.painting = null;
      if (!this.painting) {
        const sheet = this.spare || document.createElement('canvas');
        // The graphics process can end (a driver, an app that was stopped, a computer that slept) and takes the painted room along.
        sheet.oncontextrestored = () => { this.painted = this.spare = this.painting = null; };
        if (sheet.width !== W || sheet.height !== H) { sheet.width = W; sheet.height = H; }
        this.painting = { sheet, W, H, now, room, row: 0, g: sheet.getContext('2d', { alpha: false }) };
      }
      const p = this.painting, until = performance.now() + 2;
      do {
        const to = Math.min(H, p.row + 16), part = p.g.createImageData(W, to - p.row);
        Room.fillRows(part.data, W, H, p.row, to, p.room);
        p.g.putImageData(part, 0, p.row);
        p.row = to;
      } while (p.row < H && (inOneGo || !fits || performance.now() < until));
      if (p.row < H) return;
      this.spare = this.painted?.sheet;
      this.painted = p;
      this.painting = null;
    }

    // ---- The picture

    draw(hour, { inOneGo = false } = {}) {
      const { canvas, look, lines, t, reduced } = this, { movement, light, dark: night } = look;
      const d = Math.min(globalThis.devicePixelRatio || 1, 2), W = canvas.clientWidth, H = canvas.clientHeight;
      if (!W || !H) return;
      const pw = Math.round(W * d), ph = Math.round(H * d);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      const g = this.g ||= canvas.getContext('2d', { alpha: false });
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      this.paintRoom(hour, pw, ph, inOneGo);
      const wake = smooth(this.wake);
      if (wake < 1) { g.fillStyle = '#000'; g.fillRect(0, 0, pw, ph); g.globalAlpha = wake; }
      g.drawImage(this.painted.sheet, 0, 0);
      g.globalAlpha = 1;
      const vis = smooth(wake * 1.3);
      if (vis <= 0) return;
      const dark = Math.max(this.painted.room.dark, 1 - smooth(wake * 1.4));

      const m = smooth(this.curl.v * (1 - this.aside.v)), aside = smooth(this.aside.v), up = this.up.v;
      const U = Math.min(H, W * 0.9) * mix(1, 0.22, aside), cy = mix(mix(H / 2, H * 0.25, up), H * 0.95, aside), gather = this.gather;
      const less = reduced ? 0.5 : 1;

      g.setTransform(d, 0, 0, d, 0, 0);
      // Glow only where the room is dark enough. The lines are drawn a second time, small, and that is blurred.
      // The room and her warmth get their share as numbers instead, because a blurred copy of them shows bands (L3).
      const bloom = dark > 0.02 ? 0.22 * dark : 0;
      let small;
      if (bloom) {
        const c = this.halo ||= document.createElement('canvas'), w = Math.max(1, pw >> 3), h = Math.max(1, ph >> 3);
        if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
        small = this.smallG ||= c.getContext('2d');
        small.setTransform(1, 0, 0, 1, 0, 0); small.clearRect(0, 0, w, h);
        small.setTransform(w / W, 0, 0, h / H, 0, 0); small.lineJoin = 'round';
      }
      const presence = clamp(this.her * 0.85 + gather * 0.35) * (1 - aside);       // her warmth, behind the middle
      if (presence > 0.01) {
        const r = W * (0.24 + 0.14 * presence), G = g.createRadialGradient(0, 0, 0, 0, 0, r), c = mix3(light.her[0], night.her[1], dark);
        G.addColorStop(0, css(c, mix(0.6, 0.28, dark) * presence * (1 + bloom))); G.addColorStop(1, css(c, 0));
        g.save(); g.translate(W / 2, cy); g.scale(1, 0.7); g.fillStyle = G; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore();
      }

      const R = Math.min(W, H) * (0.12 + 0.26 * this.size.v) * mix(1, 0.42, up), L = mix(W, 2 * Math.PI * R, smooth(m * 1.15)), th = 2 * Math.PI * m;
      const X = [], Y = [], NX = [], NY = [], O = [], ya = [], ha = [];
      for (let i = 0; i <= POINTS; i++) {
        const u = i / POINTS - 0.5, x = u * 2, q = Math.abs(x), s = Math.min(1, Math.sqrt(x * x + 0.012)), an = th * u;
        const y = this.past(this.yours, (1 - s) * movement.travel) * (0.45 + 0.55 * s);
        const h = this.past(this.hers, s * movement.travel) * Math.pow(1 - s * 0.9, 0.7);
        ya.push(y); ha.push(h);
        const tie = mix(1 - Math.pow(q, 5), 1, m);
        O.push(U * tie * (mix(movement.rest, movement.circle, m) * (1 + 0.45 * Math.sin(t * 0.8) * (1 - q) * (1 - m)) * (1 - 0.75 * gather) + less * (y * movement.you + h * movement.her)));
        const sway = (1 - m) * U * tie * less * (movement.sway * (y * Math.sin(5 * s + 3.3 * t + x * 0.7) + h * Math.sin(4.5 * s - 3 * t)) + 0.006 * (Math.sin(x * 2.1 + t * 0.42) * 0.6 + Math.sin(x * 3.7 - t * 0.27 + 1.3) * 0.4));
        X.push(W / 2 + (th > 0.001 ? Math.sin(an) / th * L : u * L));
        Y.push(cy + sway + (th > 0.001 ? -(1 - Math.cos(an)) / th * L + L / (2 * Math.PI) * m : 0));
        NX.push(Math.sin(an)); NY.push(Math.cos(an));
      }

      const reach = 0.08 + 0.44 * vis, warm = this.warmth.v, { strengthDay, strengthNight, strengthYou, strengthHer, strengthMost } = look.lines;
      const colours = (who) => (u) => mix3(pick(light[who], u), pick(night[who], u), dark);
      const atRest = colours('rest'), yours = colours('you'), hers = colours('her');
      g.lineJoin = 'round';
      for (const o of lines) {
        const G = g.createLinearGradient(0, 0, W, 0);
        for (let n = 0; n <= STOPS; n++) {
          const u = n / STOPS, i = Math.round(u * POINTS), y = clamp(ya[i] * 1.8) * (1 - m), h = clamp(ha[i] * 1.8) * (1 - m), r = (1 - y) * (1 - h);
          const drift = o.h * 0.45 + u * 0.8 + t * 0.03, C = hers(drift), A = warm > 0.001 ? mix3(atRest(drift), C, warm) : atRest(drift), B = yours(drift + 0.2), total = r + y + h;
          const edge = mix(smooth((reach - Math.abs(u - 0.5)) / (reach * 0.75)), 1, m);
          const alpha = edge * vis * clamp(mix(strengthDay, strengthNight, dark) + 0.08 * m + strengthYou * y + strengthHer * h + 0.1 * gather * (1 - Math.abs(u - 0.5) * 2), 0, strengthMost);
          G.addColorStop(u, css([0, 1, 2].map((k) => (A[k] * r + B[k] * y + C[k] * h) / total), alpha.toFixed(3)));
        }
        const path = new Path2D(), whole = Math.round(o.k);
        let first, last;
        for (let i = 0; i <= POINTS; i++) {
          const x = i / POINTS, v = mix(Math.sin(o.p + x * o.k * 6.283 + t * o.v * 1.1), Math.sin(o.p + x * whole * 6.283 + t * o.v * 1.1), m) * o.s * O[i];
          last = [X[i] + NX[i] * v, Y[i] + NY[i] * v];
          first ||= last;
          path.lineTo(...last);
        }
        g.strokeStyle = G; g.lineWidth = o.w;
        // The two ends of a line would meet as blunt cuts, with a seam between them. What is still open between them fills in slowly.
        const closing = smooth((m - 0.975) / 0.02);
        if (closing === 1) path.closePath();
        else if (closing > 0) {
          g.globalAlpha = closing; g.beginPath(); g.moveTo(...last); g.lineTo(...first); g.stroke(); g.globalAlpha = 1;
        }
        g.stroke(path);
        if (small) { small.strokeStyle = G; small.lineWidth = o.w; small.stroke(path); }
      }
      if (!small) return;
      const soft = this.soft ||= document.createElement('canvas'), { width: w, height: h } = this.halo;
      if (soft.width !== w || soft.height !== h) { soft.width = w; soft.height = h; }
      const b = this.softG ||= soft.getContext('2d');
      b.globalCompositeOperation = 'copy'; b.filter = 'blur(5px)'; b.drawImage(this.halo, 0, 0);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'screen'; g.globalAlpha = bloom;
      g.drawImage(soft, 0, 0, pw, ph);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }
  }

  const Exports = { Light, Way };
  if (typeof module !== 'undefined') module.exports = Exports; else window.Light = Light;
})();
