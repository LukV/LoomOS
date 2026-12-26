'use strict';
// Draws what apps.js says is there: the icons, and a close icon while an app is open. It decides nothing.
const icons = document.getElementById('icons'), closing = document.getElementById('close'), told = document.getElementById('told');

// ---- Drawings, in a square of 92 by 92, as in the sketch

const LINES = '<path d="M14 46q16-13 32 0t32 0"/><path d="M14 46q16-8 32 0t32 0"/><path d="M14 46q16 11 32 0t32 0"/><path d="M14 46q16 5 32 0t32 0"/>';
const PLUS = '<path d="M46 27q2 19 0 38"/><path d="M44.5 27q-1 19 1.5 38"/><path d="M27 46q19 2 38 0"/><path d="M27 44.5q19-1 38 1.5"/>';
// Her light as a circle. Every app has its own, always the same one, so two of them can be told apart.
function circle(app) {
  let seed = 7;
  for (const c of app) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const roll = (lo, hi) => { seed = (seed * 1103515245 + 12345) >>> 0; return lo + (seed >>> 8) % 1000 / 1000 * (hi - lo); };
  const size = roll(21, 26), loose = roll(1.6, 4), turn = roll(0, 90);
  return Array.from({ length: 4 }, (_, i) => {
    const f = (n) => n.toFixed(1);
    return `<ellipse cx="${f(46 + roll(-1.4, 1.4))}" cy="${f(46 + roll(-1.4, 1.4))}" rx="${f(size + roll(0, loose))}" ry="${f(size - roll(0, loose))}" transform="rotate(${f(turn + i * 42)} 46 46)"/>`;
  }).join('');
}
// Every app she makes for now breathes (A17). Another kind of app needs a drawing of its own, chosen here.
const DRAW = { always: () => LINES, plus: () => PLUS, made: circle };

// ---- Icons

function fill(list) {
  icons.replaceChildren(...list.map(({ app, name, kind }) => {
    const b = document.createElement('button'), label = document.createElement('span');
    b.className = kind;
    b.tabIndex = -1; // one stop for Tab, arrows between them
    b.innerHTML = `<svg viewBox="0 0 92 92" aria-hidden="true">${(DRAW[kind] || circle)(String(app))}</svg>`;
    for (const line of b.querySelectorAll('path, ellipse')) line.setAttribute('pathLength', '1');
    label.textContent = name;
    b.append(label);
    b.addEventListener('click', () => shelf.open(app));
    return b;
  }));
}
function point(b) {
  for (const other of icons.children) other.tabIndex = other === b ? 0 : -1;
  b?.focus();
  b?.scrollIntoView({ block: 'nearest' });
}
// The icon above or below the one that has the focus, whatever the number of icons in a row.
function inNextRow(all, now, way) {
  const from = now.getBoundingClientRect(), x = from.left + from.width / 2;
  const rows = all.map((b) => [b, b.getBoundingClientRect()]).filter(([, r]) => (r.top - from.top) * way > from.height / 2);
  const near = Math.min(...rows.map(([, r]) => Math.abs(r.top - from.top)));
  const away = (r) => Math.abs(r.left + r.width / 2 - x);
  return rows.filter(([, r]) => Math.abs(r.top - from.top) < near + 4).sort((a, b) => away(a[1]) - away(b[1]))[0]?.[0];
}
addEventListener('keydown', (e) => {
  document.body.classList.add('keys');
  if (icons.hidden || e.ctrlKey || e.altKey || e.metaKey) return;
  const all = [...icons.children], i = all.indexOf(document.activeElement);
  const to = {
    ArrowRight: () => all[(i + 1) % all.length], ArrowLeft: () => all.at(i < 1 ? -1 : i - 1),
    ArrowDown: () => (i < 0 ? all[0] : inNextRow(all, all[i], 1)), ArrowUp: () => (i < 0 ? all[0] : inNextRow(all, all[i], -1)),
    Home: () => all[0], End: () => all.at(-1),
  }[e.key];
  if (!to) return;
  e.preventDefault();
  point(to() || all[i]);
});
icons.addEventListener('click', (e) => { if (e.target === icons) shelf.hide(); });
document.body.addEventListener('click', (e) => { if (e.target === document.body && !icons.hidden) shelf.hide(); });
closing.addEventListener('click', () => shelf.close());

// ---- What is there now

let leaving;
shelf.onShow(({ icons: list, app, byKey, over, say }) => {
  document.body.classList.toggle('over', over);
  document.body.classList.toggle('keys', Boolean(byKey));
  clearTimeout(leaving);
  icons.classList.toggle('leaving', !list);
  if (list) { fill(list); icons.hidden = false; point(icons.firstChild); }
  else leaving = setTimeout(() => { icons.hidden = true; icons.replaceChildren(); }, 300);
  closing.hidden = !app;
  if (app) closing.setAttribute('aria-label', `Close ${app}`);
  if (!list) document.activeElement?.blur();
  told.textContent = say || '';
});

// A pointer that lies still over an app is one thing too many on the screen (L2).
let resting, where = '';
addEventListener('mousemove', (e) => {
  const here = `${e.screenX} ${e.screenY}`, moved = where && where !== here; // it also comes when the page appears under a still pointer
  where = here;
  if (!moved) return;
  document.body.classList.remove('still', 'keys');
  clearTimeout(resting);
  resting = setTimeout(() => document.body.classList.add('still'), 3000);
});
