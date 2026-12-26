'use strict';
// Reads the log of a check (src/app/check.js) and says in numbers how the app breathed, by plain code.
//   measure(report, { rhythm, minutes, data }) -> { breaths, faults, lines }
//   rhythm   what the maker said it made: [{ in, hold, out, rest }], more than one when it changes along the way
//   faults   what is certainly wrong, in words for the maker. Empty when nothing is
//   lines    the same log, short enough for a model to read
const STEP = 50;            // ms between two samples of the light
const GRACE = 300;          // ms in which a request may still arrive after `pause` or `stop`

const shape = (l) => l[1] === 'thread.shape' && l[2] && !l[3];
const round = (n) => Math.round(n * 10) / 10;

// The size of the light through time, with the pause cut out: what comes after it should fit on what came before.
function curve(log) {
  const pause = log.find((l) => l[1] === 'loomos' && l[2] === 'pause')?.[0] ?? Infinity;
  const resume = log.find((l) => l[1] === 'loomos' && l[2] === 'resume')?.[0] ?? Infinity;
  const end = log.find((l) => l[1] === 'loomos' && l[2] === 'stop')?.[0] ?? log.at(-1)?.[0] ?? 0;
  const gap = resume === Infinity ? 0 : resume - pause;
  const moves = log.filter((l) => shape(l) && (l[0] <= pause || l[0] >= resume) && l[0] <= end)
    .map((l) => ({ at: l[0] >= resume ? l[0] - gap : l[0], size: l[2].size, ms: l[2].seconds * 1000 }));
  const points = [];
  let from = moves[0]?.size ?? 0, move = null, i = 0, now = from;   // where her light was before is not known
  const cut = Math.min(pause, end);
  for (let t = moves[0]?.at ?? 0; t <= end - gap; t += STEP) {
    while (moves[i] && moves[i].at <= t) { from = now; move = moves[i++]; }
    // LoomOS stops the light on `pause`, so a change that was under way has to be asked for again.
    if (move && !(move.at < cut && t > cut)) now = move.ms > 0 ? from + (move.size - from) * Math.min(1, (t - move.at) / move.ms) : move.size;
    points.push([t, now]);
  }
  return { points, cut: gap ? cut : Infinity, gap };
}

// Where it turns, and how long it stood still there.
function breathsOf(points) {
  const sizes = points.map((p) => p[1]);
  const range = Math.max(...sizes) - Math.min(...sizes);
  if (!(range >= 0.05)) return [];
  const turn = Math.max(0.02, range * 0.15), turns = [];
  let low = 0, high = 0, up = null;
  for (let i = 1; i < sizes.length; i++) {
    if (sizes[i] < sizes[low]) low = i;
    if (sizes[i] > sizes[high]) high = i;
    if (up !== false && sizes[i] < sizes[high] - turn) { turns.push([high, 'high']); up = false; low = i; }
    else if (up !== true && sizes[i] > sizes[low] + turn) { turns.push([low, 'low']); up = true; high = i; }
  }
  if (up === true) turns.push([high, 'high']); else if (up === false) turns.push([low, 'low']);
  const legs = [];
  for (let k = 0; k + 1 < turns.length; k++) {
    const [a, kind] = turns[k], [b] = turns[k + 1], near = Math.abs(sizes[b] - sizes[a]) * 0.004;
    let from = a, to = b;
    while (from < b && Math.abs(sizes[from + 1] - sizes[a]) <= near) from++;
    while (to > a && Math.abs(sizes[to - 1] - sizes[b]) <= near) to--;
    legs.push({ rises: kind === 'low', from: points[from][0], to: points[to][0], low: Math.min(sizes[a], sizes[b]), high: Math.max(sizes[a], sizes[b]), last: k + 2 === turns.length });
  }
  const out = [];
  for (let k = 0; k < legs.length; k++) {
    if (!legs[k].rises) continue;
    const [rise, fall, next] = legs.slice(k, k + 3);
    out.push({
      at: rise.from, in: (rise.to - rise.from) / 1000, hold: fall && (fall.from - rise.to) / 1000, out: fall && !fall.last ? (fall.to - fall.from) / 1000 : undefined,
      rest: next && (next.from - fall.to) / 1000, low: rise.low, high: rise.high, until: next?.from ?? fall?.to ?? rise.to, middles: [(rise.from + rise.to) / 2, fall && (fall.from + fall.to) / 2],
      unfinished: rise.last,
    });
  }
  return out;
}

function measure(report, { rhythm, minutes = null, data = null } = {}) {
  const faults = [], { log } = report;
  if (report.failed) return { breaths: [], faults: ['It could not be run at all.'], lines: '' };
  if (report.ended) faults.push(`LoomOS had to end it: ${report.ended}.`);
  for (const p of new Set(report.problems)) faults.push(`It gives an error: ${p}`);
  const refused = log.filter((l) => l[3] && !/^The app is (paused|not running)\.$/.test(l[3]));
  for (const [name, why] of new Map(refused.map((l) => [l[1], l[3]]))) faults.push(`Its request ${name} is refused: ${why}`);

  const when = (step) => log.find((l) => l[1] === 'loomos' && l[2] === step)?.[0];
  const [pause, resume, stop] = ['pause', 'resume', 'stop'].map(when);
  const asks = (from, to) => log.filter((l) => l[0] > from && l[0] < to && ['thread.shape', 'sound.play'].includes(l[1])).length;
  if (pause !== undefined) {
    const n = asks(pause + GRACE, resume ?? Infinity);
    if (n) faults.push(`It does not pause: ${n} requests for light or sound while it was paused.`);
    else if (log.filter((l) => l[1] === 'text' && l[0] > pause + 700 && l[0] < (resume ?? Infinity)).length > 1) faults.push('The words on the screen go on changing while it is paused.');
  }
  if (stop !== undefined && asks(stop + GRACE, Infinity)) faults.push('It does not stop: it still asks for light or sound after `stop`.');

  const { points, cut, gap } = curve(log);
  const all = breathsOf(points);
  const across = all.find((b) => b.at < cut && b.until > cut);
  // The first breath starts wherever her light was, and the one through the pause is looked at apart.
  const whole = all.filter((b, i) => i > 0 && b !== across && b.out !== undefined);
  if (!points.length) faults.push('It never moves her light.');
  else if (!all.length) faults.push('The circle hardly changes size, so there is nothing to breathe with.');
  const finished = log.find((l) => l[1] === 'done' && !l[3])?.[0];
  const end = finished ?? stop ?? log.at(-1)?.[0] ?? 0;
  const usual = rhythm?.length ? Math.max(...rhythm.map((r) => r.in + r.hold + r.out + r.rest)) : 12;

  if (resume !== undefined && !finished) {
    const next = log.find((l) => l[0] >= resume && shape(l))?.[0] ?? Infinity;
    const wait = Math.min(next, stop ?? Infinity) - resume;
    if (next === Infinity || wait > 5500) faults.push('It does not go on after `resume`.');
    else if (across && rhythm?.length) {
      const longest = (k) => Math.max(...rhythm.map((r) => r[k])), least = (k) => Math.min(...rhythm.map((r) => r[k]));
      const inside = (s, k) => s === undefined || (s >= least(k) - 1.2 && s <= longest(k) + 1.2);
      const held = Math.max(0, across.hold || 0) <= longest('hold') + 1.2;
      const shown = ['in', 'out'].filter((k) => !inside(across[k], k));
      if (!across.unfinished && (shown.length || !held)) faults.push(`After \`resume\` it does not go on where it was: the breath that was paused became ${say(across)} instead of ${rhythm.map(say).join(' or ')}, not counting the pause.`);
    }
  }
  if (points.length && all.length) {
    const last = log.filter(shape).findLast((l) => stop === undefined || l[0] < stop);
    const quiet = end - (last[0] + last[2].seconds * 1000);
    if (!finished && quiet > usual * 1000 + 3000) faults.push(`It stops breathing by itself after ${round(last[0] / 1000)} seconds, without asking \`done\`.`);
  }
  if (finished && minutes && finished < minutes * 60_000 * 0.8) faults.push(`It ends after ${round(finished / 60_000)} minutes instead of ${minutes}.`);
  if (rhythm?.length) {
    const far = (b, k) => {
      const [lo, hi] = [Math.min(...rhythm.map((r) => r[k])), Math.max(...rhythm.map((r) => r[k]))];
      return b[k] < lo - Math.max(0.7, lo * 0.2) || b[k] > hi + Math.max(0.7, hi * 0.2);
    };
    const off = whole.filter((b) => far(b, 'in') || far(b, 'out') || (b.hold ?? 0) > Math.max(...rhythm.map((r) => r.hold)) + 1);
    if (off.length > Math.max(0, whole.length * 0.2)) faults.push(`Its timing is not what it was made for: at ${round(off[0].at / 1000)} seconds a breath is ${say(off[0])}, and it should be ${rhythm.map(say).join(' or ')}.`);
  }
  faults.push(...lostIn(data, report.data).map((f) => `It changes the kind of the field ${f} in the data it keeps, or drops it. Earlier versions need it.`));
  return { breaths: all, faults, lines: lines({ log, all, whole, across, gap, cut, finished, stop }) };
}
const say = (b) => `${round(b.in)} s in${b.hold > 0.3 ? `, ${round(b.hold)} s held` : ''}, ${b.out === undefined ? '?' : round(b.out)} s out${b.rest > 0.3 ? `, ${round(b.rest)} s empty` : ''}`;

// A15: what stood in the data before is still there, and of the same kind. LoomOS keeps fields that are left out at the top.
function lostIn(before, after, at = '') {
  const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'list' : typeof v);
  if (kind(before) !== 'object') return [];
  if (kind(after) !== 'object') return at || after !== undefined ? [at || '(all of it)'] : [];
  return Object.keys(before).flatMap((k) => {
    const name = at ? `${at}.${k}` : k;
    if (!(k in after)) return at ? [name] : [];
    if (before[k] === null) return [];
    return kind(before[k]) !== kind(after[k]) ? [name] : lostIn(before[k], after[k], name);
  });
}

// One line for each breath instead of hundreds of requests.
function lines({ log, all, whole, across, gap, cut, finished, stop }) {
  const real = (t) => (t > cut ? t + gap : t);
  const words = (t) => (t === undefined ? '' : log.findLast((l) => l[1] === 'text' && l[0] <= real(t) + 150)?.[2] || '');
  const sounds = (a, b) => log.filter((l) => l[1] === 'sound.play' && !l[3] && l[0] >= real(a) && l[0] < real(b)).map((l) => l[2].tone);
  // A long log is thinned, and the lines say how many breaths were left out, or a gap would look like a fault.
  const every = Math.ceil((all.length - 16) / 8);
  const shown = all.length > 24 ? all.filter((_, i) => i < 8 || i >= all.length - 8 || (i - 8) % every === 0) : all;
  const skipped = shown.map((b, i) => all.indexOf(b) - (i ? all.indexOf(shown[i - 1]) : -1) - 1);
  const rows = shown.map((b, i) => [real(b.at), `${skipped[i] ? `(${skipped[i]} breaths much like these are left out here) ` : ''}breath: ${say(b)}. Size ${b.low.toFixed(2)} to ${b.high.toFixed(2)}. While it grows the screen says "${words(b.middles[0])}", while it shrinks "${words(b.middles[1])}".${sounds(b.at, b.until).length ? ` Sounds: ${sounds(b.at, b.until).join(', ')}.` : ''}${b === across ? ' (LoomOS paused it during this breath)' : whole.includes(b) ? '' : ' (first or cut off)'}`]);
  const other = log.filter((l) => (l[1] === 'loomos' && l[2] !== 'end') || l[1] === 'done' || l[1] === 'data.set').map((l) => [l[0], l[1] === 'loomos' ? `LoomOS says ${l[2]}` : l[1] === 'done' ? 'the app says it has finished' : 'the app keeps something']);
  const seen = other.filter((o, i) => o[1] !== other[i - 1]?.[1]);
  if (!finished && stop === undefined) seen.push([log.at(-1)?.[0] ?? 0, 'end of the log']);
  return [...rows, ...seen].sort((a, b) => a[0] - b[0]).map(([t, s]) => `${round(t / 1000)} s  ${s}`).join('\n');
}

module.exports = { measure, lostIn, say };
