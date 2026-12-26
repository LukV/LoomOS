'use strict';
// Words on the room, only when she cannot speak or when something has to be typed (L2). Always readable (L12).
(() => {
  const box = document.getElementById('words');
  let look = null, hourNow = () => 12, fading = 0, open = null, since = -1e9, secretAt = -1e9, holding = false;

  // A password that is still being typed when its field goes away (the internet came back by itself, or something else is
  // asked) must not go on in the next field, where it would be shown and sent to her. So keys are dropped until there is a pause.
  const PAUSE = 1500;
  function cut() { if (open?.secret && performance.now() - secretAt < PAUSE) holding = true; if (open?.secret) box.querySelector('input').value = ''; open?.done(null); }
  function held() {
    if (holding && performance.now() - secretAt >= PAUSE) holding = false;
    if (holding) secretAt = performance.now();
    return holding;
  }
  window.addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.altKey && held()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  function paint() {
    if (!look) return;
    const { family, size, weight } = look.type, r = box.getBoundingClientRect();
    const rect = { x: r.left / innerWidth, y: r.top / innerHeight, w: r.width / innerWidth, h: r.height / innerHeight };
    const { colour, shade, strength } = window.Room.textFor(look, hourNow(), rect);
    const veil = `rgba(${shade.map(Math.round)}, ${strength.toFixed(2)})`;
    Object.assign(box.style, { fontFamily: family, fontSize: `${size}px`, fontWeight: weight, color: `rgb(${colour.map(Math.round)})`, background: strength ? veil : 'none', boxShadow: strength ? `0 0 2em 1.4em ${veil}` : 'none' });
  }
  const line = (text) => { const p = document.createElement('p'); p.textContent = text; return p; };
  // `stays`: until something else comes. Otherwise as long as it takes to read.
  function show(text, { stays = false, alone = false } = {}) {
    if (open) { open.message.textContent = text; return paint(); }
    // Two things said right after each other are both read.
    const together = !alone && box.classList.contains('shown') && performance.now() - since < 3000 && box.querySelectorAll('p').length < 3 && box.lastChild?.textContent !== '…';
    if (together) box.append(line(text)); else box.replaceChildren(line(text));
    since = performance.now();
    box.classList.add('shown');
    paint();
    clearTimeout(fading);
    text = box.textContent;
    if (!stays) fading = setTimeout(hide, 3500 + text.length * 70);
  }
  function hide() { clearTimeout(fading); cut(); box.classList.remove('shown'); since = -1e9; }

  function ask(text, make) {
    cut();
    window.loom.asking(true);
    clearTimeout(fading);
    return new Promise((ok) => {
      const message = line(text);
      const mine = open = { message, done: (v) => { if (open === mine) { open = null; window.loom.asking(false); } window.removeEventListener('keydown', key, true); ok(v); } };
      const { element, key } = make(mine);
      box.replaceChildren(message, element);
      window.addEventListener('keydown', key, true);
      box.classList.add('shown');
      element.querySelector('input')?.focus();
      paint();
    });
  }
  // Something typed. Gives the text, or null when it was put away with Escape or by something else.
  const typed = (text, { secret = false, first = '' } = {}) => ask(text, (mine) => {
    const form = document.createElement('form'), input = document.createElement('input');
    Object.assign(input, { type: secret ? 'password' : 'text', value: first, autocomplete: 'off', spellcheck: false });
    input.setAttribute('aria-label', text || 'Say something');
    form.append(input);
    mine.secret = secret;
    input.oninput = () => { secretAt = performance.now(); };
    form.onsubmit = (e) => { e.preventDefault(); mine.done(secret ? input.value : input.value.trim()); };   // a password may start or end with a space
    return { element: form, key: (e) => { if (e.key === 'Escape') { e.stopPropagation(); mine.secret = false; hide(); } } };
  });
  // One of a list, with the arrow keys and Enter. Nothing depends on a mouse.
  const chosen = (text, names) => ask(text, (mine) => {
    const ul = document.createElement('ul');
    let at = 0;
    const from = () => Math.min(Math.max(0, at - 2), Math.max(0, names.length - 5));                   // five at a time, so that they stay below her light
    const mark = () => [...ul.children].forEach((li, i) => { li.setAttribute('aria-selected', i === at); li.hidden = i < from() || i >= from() + 5; });
    ul.append(...names.map((n) => { const li = document.createElement('li'); li.textContent = n; return li; }));
    mark();
    return { element: ul, key: (e) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) at = (at + step + names.length) % names.length;
      else if (e.key === 'Enter') return mine.done(at);
      else if (e.key === 'Escape') return hide();
      mark();
    } };
  });

  // Letters typed before the field had the keyboard.
  const add = (letters) => { const i = box.querySelector('input'); if (open && i) { i.value += letters; secretAt = performance.now(); } };

  setInterval(paint, 20_000);
  window.addEventListener('resize', paint);
  window.Words = { paint, show, hide, add, held, typed, chosen, setLook: (l, hour) => { look = l; hourNow = hour; paint(); }, get asking() { return Boolean(open); } };
})();
