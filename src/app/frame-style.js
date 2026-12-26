'use strict';
// Colours and type of the look (A15, L12, L15), for the pages of her apps and for the icons.
// The room changes with the hour, so which of the two text colours reads best changes too, and at some hours neither
// reads everywhere. Then the letters get a soft shade in the other colour, as strong as that hour needs.
const { contrast, darker, lighter } = require('../core/look.js');

const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
const rgb = (c, a = 1) => `rgb(${c.map(Math.round).join(' ')} / ${a})`;

// The lightest and darkest the room is at this hour. Midnight lasts until an hour and a half before the first colours of
// the day, as in the room itself (room.js, V5).
function room(look, hour) {
  const { day } = look.room;
  const night = [day[0][0] - 1.5, ...day.at(-1).slice(1)];
  const i = day.findLastIndex((stop) => stop[0] <= hour);
  const from = day[i] || night, to = day[Math.min(i + 1, day.length - 1)];
  const f = to[0] > from[0] ? Math.min(1, Math.max(0, (hour - from[0]) / (to[0] - from[0]))) : 0;
  return [mix(from[1], to[1], f), mix(from[2], to[2], f)];
}

function choose(look, hour) {
  const behind = room(look, hour);
  const worst = (text, under = behind) => Math.min(...under.map((c) => contrast(text, c)));
  const { onDark, onLight } = look.type;
  const light = worst(onDark) + 0.8 >= worst(onLight); // light on Clay when it is nearly even: she is light
  const text = light ? onDark : onLight, other = light ? onLight : onDark;
  let strength = 0;
  while (strength < 0.9 && worst(text, behind.map((c) => mix(c, other, strength))) < 5.6) strength += 0.05;
  return { text, other, strength, behind };
}
// Text shadows are soft at the edges, so several lie on top of each other to reach the strength between the letters.
const halo = ({ other, strength }) => (strength < 0.03 ? 'none'
  : ['.12em', '.25em', '.5em', '.9em'].map((blur) => `0 0 ${blur} ${rgb(other, Math.min(1, strength * 0.9).toFixed(2))}`).join(', '));

const hourOf = (date) => date.getHours() + date.getMinutes() / 60;

function forApp(look, date = new Date()) {
  const c = choose(look, hourOf(date)), { type } = look;
  return `:root { --loom-text: ${rgb(c.text)}; --loom-font: ${type.family}; --loom-size: ${type.size}px; --loom-shade: ${halo(c)};`
    + ` color: var(--loom-text); font: ${type.weight} var(--loom-size)/1.4 var(--loom-font); text-shadow: var(--loom-shade); }`;
}
function forIcons(look, date = new Date()) {
  const c = choose(look, hourOf(date)), { type, icons } = look;
  return {
    '--text': rgb(c.text), '--halo': halo(c), '--font': type.family, '--weight': String(type.weight),
    '--line': rgb(icons.colour), '--glass': rgb(icons.colour, 0.12), '--glass-on': rgb(icons.colour, 0.26),
    '--dark': rgb(darker(look)), '--light': rgb(lighter(look)), '--size': `${icons.size}px`, '--stroke': String(icons.line),
  };
}

module.exports = { forApp, forIcons, choose };
