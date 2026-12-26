'use strict';
// How she arrives: Clay with the lines set to Light, taken from spec/look-reference.html.
// A look holds values, never code (W20). The light reads it from the world, not from here (W18).

const CLAY = {
  room: {
    // hour, colour at the top, colour at the bottom, how dark it counts as
    day: [
      [6, [214, 176, 158], [186, 132, 114], 0],
      [12, [204, 156, 136], [172, 110, 92], 0],
      [17, [188, 126, 106], [146, 82, 68], 0.1],
      [20, [112, 58, 50], [70, 32, 32], 0.8],
      [22.5, [52, 18, 18], [24, 9, 12], 1],
      [24, [30, 11, 12], [12, 5, 8], 1],
    ],
  },
  light: {
    rest: [[255, 250, 238], [255, 232, 206], [255, 214, 190]],
    you: [[214, 255, 248], [176, 244, 240], [226, 250, 255]],
    her: [[255, 252, 226], [255, 234, 170], [255, 222, 190]],
  },
  dark: { // what the light moves towards after dark (L7), EMBER in the reference
    rest: [[255, 190, 130], [255, 140, 110], [255, 120, 130]],
    you: [[120, 240, 215], [110, 205, 255], [160, 235, 225]],
    her: [[255, 220, 140], [255, 150, 100], [255, 110, 110]],
  },
  lines: {
    count: 30,
    thinnest: 0.576, thickest: 1.368,       // pixels: (0.8 to 1.9) * 0.72
    strengthDay: 0.34, strengthNight: 0.2,
    strengthYou: 0.322, strengthHer: 0.233, strengthMost: 0.65,
  },
  movement: {
    speed: 1,
    rest: 0.013, circle: 0.03,              // how far the lines lie apart
    you: 0.13, her: 0.145,                  // how far a voice opens them
    sway: 0.028, travel: 1.5,
  },
  type: {
    family: 'Jost, Futura, "Trebuchet MS", sans-serif',
    size: 22, weight: 400,
    onDark: [251, 233, 224], onLight: [29, 18, 16],
  },
  icons: { line: 1.2, size: 72, colour: [255, 234, 170] },
};

const LIMITS = {
  'lines.count': [3, 60], 'lines.thinnest': [0.3, 4], 'lines.thickest': [0.3, 6],
  'lines.strengthDay': [0.1, 1], 'lines.strengthNight': [0.1, 1], 'lines.strengthYou': [0.1, 1], 'lines.strengthHer': [0.1, 1], 'lines.strengthMost': [0.3, 1],
  'movement.speed': [0.1, 2], 'movement.rest': [0.002, 0.1], 'movement.circle': [0.002, 0.1],
  'movement.you': [0.03, 0.3], 'movement.her': [0.03, 0.3], 'movement.sway': [0, 0.1], 'movement.travel': [0.3, 5],
  'type.size': [14, 60], 'type.weight': [300, 700], 'icons.line': [0.5, 4], 'icons.size': [44, 160],
};

const number = (v, [lo, hi]) => typeof v === 'number' && v >= lo && v <= hi;
const colour = (v) => Array.isArray(v) && v.length === 3 && v.every((c) => number(c, [0, 255]));
const three = (v) => Array.isArray(v) && v.length === 3 && v.every(colour);
const day = (v) => Array.isArray(v) && v.length >= 2 && v.length <= 24 && v[v.length - 1][0] === 24
  && v.every((s, i) => Array.isArray(s) && number(s[0], [0, 24]) && (!i || s[0] > v[i - 1][0]) && colour(s[1]) && colour(s[2]) && number(s[3], [0, 1]));
// This ends up in a style sheet, where one loose quote or a word such as `inherit` would take the colour of all text with it.
const FONT = /^(?:"[\w -]+"|'[\w -]+'|[a-z_][\w-]*(?: [a-z_][\w-]*)*)$/i;
const family = (v) => typeof v === 'string' && v.length < 120 && v.split(',').map((f) => f.trim()).every((f) => FONT.test(f) && !/^(inherit|initial|unset|revert|revert-layer|default)$/i.test(f));

const luminance = (c) => {
  const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const middle = (set) => [0, 1, 2].map((i) => set.reduce((n, c) => n + c[i], 0) / set.length);
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
const apart = (a, b) => Math.hypot(...middle(a).map((v, i) => v - middle(b)[i]));

// The type colours come as a pair, and a look may give them the other way round.
const darker = ({ type }) => (luminance(type.onLight) < luminance(type.onDark) ? type.onLight : type.onDark);
const lighter = ({ type }) => (darker({ type }) === type.onLight ? type.onDark : type.onLight);

// W21: whatever is missing or out of range comes from Clay. Never throws, whatever it is given.
function clean(given) {
  const replaced = [];
  const out = structuredClone(CLAY);
  for (const [group, values] of Object.entries(CLAY)) for (const [name, own] of Object.entries(values)) {
    const at = `${group}.${name}`;
    const v = given?.[group]?.[name];
    let good = false;
    try {
      good = at === 'room.day' ? day(v) : at === 'type.family' ? family(v)
        : LIMITS[at] ? number(v, LIMITS[at]) : Array.isArray(own[0]) ? three(v) : colour(v);
    } catch { /* not even the right kind of thing */ }
    if (good) out[group][name] = structuredClone(v); else replaced.push(at);
  }
  // Together some values can still break a rule, although each is fine alone.
  const restore = (group, ...names) => { for (const n of names) { out[group][n] = structuredClone(CLAY[group][n]); replaced.push(`${group}.${n}`); } };
  // L13, also in the evening, when the light is on its way from one set of colours to the other.
  const during = (who, f) => out.light[who].map((c, i) => mix(c, out.dark[who][i], f));
  if ([0, 0.25, 0.5, 0.75, 1].some((f) => apart(during('you', f), during('her', f)) < 40)) for (const g of ['light', 'dark']) restore(g, 'you', 'her');
  // White lines on a white wall: she would look switched off (L5).
  const seen = () => out.room.day.every(([, top, bottom, dark]) => ['rest', 'you', 'her'].every((who) => contrast(middle(during(who, dark)), mix(top, bottom, 0.5)) >= 1.3));
  if (!seen()) { for (const g of ['light', 'dark']) restore(g, 'rest', 'you', 'her'); if (!seen()) restore('room', 'day'); }
  if (contrast(out.type.onDark, out.type.onLight) < 12) restore('type', 'onDark', 'onLight');               // L12: one of the two always reads
  // L12: the cross on its dark glass, also when a white app shines through it.
  if (contrast(out.icons.colour, darker(out)) < 4.5 || contrast(out.icons.colour, mix(darker(out), [255, 255, 255], 0.38)) < 3) restore('icons', 'colour');
  if (out.lines.thinnest > out.lines.thickest) restore('lines', 'thinnest', 'thickest');
  // The same for a few hairs of light: about an eighth of what Clay draws is the least that is still seen.
  const { count, thinnest, thickest, strengthDay, strengthNight } = out.lines;
  if (count * (thinnest + thickest) * Math.min(strengthDay, strengthNight) < 1.5) restore('lines', 'count', 'thinnest', 'thickest', 'strengthDay', 'strengthNight');
  return { look: out, replaced };
}

module.exports = { CLAY, clean, contrast, darker, lighter };
