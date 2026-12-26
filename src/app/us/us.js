'use strict';
// Draws what the core gives. Everything from the world is put in as text and never as HTML: it may hold anything.
const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };
async function ask(type, more) {
  const r = await window.loomos.ask(type, more);
  if (r?.error) throw new Error(r.error);
  return r;
}
let going;
function note(text) {
  $('note').textContent = text;
  clearTimeout(going);
  if (text) going = setTimeout(() => note(''), 12_000);
}

// ---- The room, and type that can be read on it

const { mix3: mix, roomAt, colourAt, fillRows, contrast } = window.Room;
const css = (c, a = 1) => `rgb(${c.map(Math.round).join(' ')} / ${a})`;
let look, fixedHour = null;

// L12: no single colour reads on Clay at every hour. So it is the room she is in, and behind the text lies as thin a shade of the other
// text colour as makes everything read, with a little to spare for the quieter lines. The same is done behind her words (V1).
// Growing lighter counts double, because the room must not look like noon again in the evening (L1).
const ENOUGH = 5.3, EDGE = 260;     // pixels in which the shade fades, beside the text
function readable(room, [left, right]) {
  const { onDark, onLight } = look.type, places = [0, 0.25, 0.5, 0.75, 1], W = innerWidth, H = innerHeight;
  const behind = places.flatMap((x) => places.map((y) => colourAt(room, left + x * (right - left), y * H, W, H)));
  let best;
  for (const [text, shade] of [[onDark, onLight], [onLight, onDark]]) {
    let strength = 0;
    while (strength < 1 && Math.min(...behind.map((c) => contrast(text, mix(c, shade, strength)))) < ENOUGH) strength = Math.min(1, strength + 0.02);
    const cost = shade === onDark ? 2 * strength : strength;
    if (!best || cost < best.cost) best = { cost, text, shade, strength, middle: mix(behind[12], shade, strength) };
  }
  return best;
}
function draw() {
  if (!look) return;
  const now = new Date(), hour = fixedHour ?? now.getHours() + now.getMinutes() / 60;
  const s = document.documentElement.style;
  s.setProperty('--face', look.type.family);
  s.setProperty('--weight', look.type.weight);
  s.setProperty('--size', `${Math.max(16, look.type.size * 0.82)}px`);     // first, because it decides how wide the column is
  const room = roomAt(look.room.day, hour), column = [$('know').offsetLeft - 24, $('know').offsetLeft + $('know').offsetWidth + 24];
  const { text, shade, strength, middle } = readable(room, column);
  s.setProperty('--text', css(text));
  s.setProperty('--quiet', css(mix(text, middle, 0.06)));
  s.setProperty('--thin', css(text, 0.3));
  s.setProperty('--touch', css(text, 0.12));
  s.setProperty('--back', css(middle));

  const cv = $('room'), d = devicePixelRatio || 1, W = cv.width = Math.round(innerWidth * d), H = cv.height = Math.round(innerHeight * d);
  if (!W || !H) return;
  const g = cv.getContext('2d'), image = g.createImageData(W, H), px = image.data;
  fillRows(px, W, H, 0, H, room);
  const share = Float32Array.from({ length: W }, (_, x) => {
    const out = Math.max(0, column[0] - x / d, x / d - column[1]) / EDGE, u = Math.max(0, 1 - out);
    return strength * u * u * (3 - 2 * u);
  });
  if (strength) for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
    const f = share[x];
    if (f) for (let k = 0; k < 3; k++) px[i + k] = Math.floor(px[i + k] + (shade[k] - px[i + k]) * f + Math.random());   // a grain, so that no bands show (L3)
  }
  const foot = Math.min(H, Math.ceil(96 * d));               // there her own light and room come through
  for (let y = H - foot; y < H; y++) {
    const u = (H - y) / foot, alpha = 255 * u * u * (3 - 2 * u);
    for (let x = 0, i = y * W * 4 + 3; x < W; x++, i += 4) px[i] = alpha;
  }
  g.putImageData(image, 0, 0);
}

// ---- The rows

let asking = null;       // { id, text }: the one that is about to be forgotten
let items = [], files = [];

const ISO = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/;
const date = (s) => make('time', { dateTime: s, textContent: new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) });
const shown = (s) => (ISO.test(s) && !Number.isNaN(Date.parse(s)) ? date(s) : s);
const button = (text, id, f, label = text) => { const b = make('button', { type: 'button', textContent: text, onclick: f }); b.dataset.id = id; b.setAttribute('aria-label', label); return b; };

function row(item) {
  const theirs = item.from === 'your words';
  const value = make('div', { className: 'value' }, theirs ? `“${item.value}”` : shown(item.value));
  const words = make('div', {}, value, make('small', {}, `${item.label} · `, shown(item.from)));
  const li = make('li', { className: /^apps\/.+\//.test(item.id) ? 'part' : '' }, words);
  li.dataset.item = item.id;
  if (item.id === 'look' && look) words.append(colours());
  if (!item.forget) return li;
  if (asking?.id !== item.id) { li.append(button('Forget', item.id, () => forget(item), `Forget: ${item.label}`)); return li; }
  li.append(make('div', { className: 'ask' }, make('p', { textContent: asking.text }),
    button('Keep it', `${item.id}?no`, () => { asking = null; rows(); focus(item.id); }),
    button('Forget it', `${item.id}?yes`, () => sure(item))));
  return li;
}
// Not in words, because "warm" is a summary and the colours are the thing itself.
function colours() {
  const { day } = look.room;
  const chip = (name, set) => { const i = make('i'); i.style.background = `linear-gradient(90deg, ${set.map((c) => css(c)).join(', ')})`; return make('span', {}, i, name); };
  return make('div', { className: 'colours' }, chip('The room, morning to night', day.map((s) => s[1])), chip('Your light', look.light.you), chip('Mine', look.light.her));
}
function rows() {
  const at = document.activeElement?.dataset?.id;
  for (const part of ['know', 'how']) {
    const mine = items.filter((i) => i.part === part).map(row);
    $(part).replaceChildren(...(mine.length ? mine : [make('li', {}, make('div', { textContent: 'Nothing yet.' }))]));
  }
  for (const v of document.querySelectorAll('.value')) if (v.scrollHeight > v.clientHeight + 2) v.tabIndex = 0;   // so that keys can scroll it too
  if (at) focus(at);
}
const focus = (id) => [...document.querySelectorAll('button')].find((b) => b.dataset.id === id)?.focus({ preventScroll: true });

async function forget(item) {
  try { asking = { id: item.id, text: (await ask('forget', { what: item.id })).text }; } catch (e) { return note(e.message); }
  rows();
  focus(`${item.id}?no`);
}
async function sure(item) {
  const next = document.querySelector(`[data-item="${CSS.escape(item.id)}"]`)?.nextElementSibling?.querySelector('button')?.dataset.id;
  try {
    const { remains } = await ask('forget.sure', { what: item.id });
    asking = null;
    await load();
    note(remains.length ? `Forgotten, but the words are still inside ${remains.join(', ')}. Forget the app to remove that too.` : 'Forgotten.');
  } catch (e) { asking = null; await load().catch(() => {}); note(e.message); }
  if (next) focus(next); else $('page').focus();
}

// ---- The files, opened one by one

const size = (n) => (n < 1024 ? `${n} bytes` : `${(n / 1024).toFixed(1)} KB`);
function fileRows() {
  const open = new Set([...$('list').querySelectorAll('details[open]')].map((d) => d.dataset.file));
  $('list').replaceChildren(...files.map((f) => {
    const pre = make('pre', { tabIndex: 0 }), d = make('details', {}, make('summary', {}, f.path, make('small', { textContent: size(f.bytes) })), pre);
    d.dataset.file = f.path;
    d.ontoggle = async () => { if (d.open) pre.textContent = await ask('file', { path: f.path }).then((r) => r.text, (e) => e.message); };
    if (open.has(f.path)) d.open = true;
    return d;
  }));
}

// ---- This computer

const TROUBLE = { 'bad-key': 'The AI service does not accept it.', 'no-key': '', unreachable: 'The AI service cannot be reached.', clock: 'The clock of this computer is wrong.', busy: 'The AI service is not answering.' };
const STICK = {
  open: ['Not locked', 'This stick. Whoever finds it can read what I keep, until you type passphrase in the terminal (Ctrl+Alt+T).'],
  sealed: ['Locked with your passphrase', 'This stick'],
  lost: ['Nothing is kept', 'There is no room for me on this stick.'],
};
let typing = false;
async function computer() {
  if (typing) return;
  const c = await ask('computer');
  if (typing) return;
  const line = (value, under, ...more) => make('li', {}, make('div', {}, make('div', { className: 'value', textContent: value }), make('small', { textContent: under })), ...more);
  const internet = c.internet === null ? 'Not known' : c.internet ? `Connected${c.network ? ` to ${c.network}` : ''}` : 'Not connected';
  $('computer').replaceChildren(line(internet, 'Internet'), ...(STICK[c.stick] ? [line(...STICK[c.stick])] : []),
    line(c.key ? 'There is a key' : 'No key yet', ['Key for the AI service. It stays on this computer and is never shown.', TROUBLE[c.trouble]].filter(Boolean).join(' '),
      button(c.key ? 'Replace' : 'Give one', 'key', () => newKey(c.key))));
}
function newKey(had) {
  typing = true;
  const field = make('input', { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: had ? 'The new key' : 'The key' });
  field.setAttribute('aria-label', 'Key for the AI service');
  const done = async () => { field.value = ''; typing = false; await computer(); focus('key'); };
  const keep = async () => {
    const key = field.value.trim();
    if (!key) return done();
    try { await ask('key', { key }); note('Kept on this computer, outside my world.'); await done(); } catch (e) { field.value = ''; field.focus(); note(e.message); }
  };
  field.onkeydown = (e) => { if (e.key === 'Enter') keep(); if (e.key === 'Escape') { e.stopPropagation(); done(); } };
  $('computer').lastElementChild.append(make('div', { className: 'ask' }, field, button('Cancel', 'key?no', done), button('Keep it', 'key?yes', keep)));
  $('computer').lastElementChild.querySelector('button').remove();
  field.focus();
}

// ---- Together

async function load() {
  const [k, l] = await Promise.all([ask('know'), ask('look')]);
  ({ items, files } = k);
  look = l.look; fixedHour = l.hour;
  if (asking && !items.some((i) => i.id === asking.id)) asking = null;
  draw();
  rows();
  fileRows();
  await computer();
}
let soon;
window.loomos.onChanged(() => { clearTimeout(soon); soon = setTimeout(() => load().catch((e) => note(e.message)), 60); });
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (asking) { const { id } = asking; asking = null; rows(); focus(id); } else ask('close');
});
addEventListener('resize', draw);
$('room').addEventListener('contextrestored', draw);         // the graphics process ended and took the picture along
setInterval(draw, 5 * 60_000);
load().catch((e) => note(e.message)).finally(() => { $('page').focus(); document.body.dataset.ready = 'yes'; });
