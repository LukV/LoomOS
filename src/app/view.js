'use strict';
// The text view: shows what the terminal program writes and gives it what is typed. It knows no commands itself.
const log = document.getElementById('log'), line = document.getElementById('line');
const MOST = 600;       // pieces of text kept on the screen. More made this page grow to 260 MB in a long day
const before = [];      // lines typed earlier, for the arrow keys
let colour = '', at = 0, going = null;

function add(text, tint) {
  const last = log.lastChild;
  // Words that come one by one and look the same are one piece, a line long.
  if (last && last.tint === tint && !last.textContent.endsWith('\n')) last.firstChild.appendData(text);
  else {
    const span = document.createElement('span');
    span.textContent = text; span.tint = tint;
    if (tint) span.style.color = tint;
    log.append(span);
    while (log.childElementCount > MOST) log.firstChild.remove();
  }
  // Once for all that comes together. By a timer and not by a frame, because a hidden page draws none.
  going ??= setTimeout(() => { going = null; log.scrollTop = log.scrollHeight; }, 30);
}
window.loom.on('text', (given) => {
  if (given === null) { log.replaceChildren(); colour = ''; line.type = 'text'; return; }   // the conversation is over
  // Only the few codes that the terminal program uses. Everything else is dropped.
  for (const part of given.split(/(\x1b\[[\d;]*m|\x1b\][^\x07]*\x07)/)) {
    const c = /^\x1b\[(.*)m$/.exec(part)?.[1];
    if (c === undefined) { if (part && part[0] !== '\x1b') add(part, colour); continue; }
    const rgb = /^38;2;(\d+);(\d+);(\d+)$/.exec(c);
    if (rgb) colour = `rgb(${rgb.slice(1)})`;
    else if (c === '39' || c === '0') colour = '';
    else if (c === '8') line.type = 'password';
    else if (c === '28') line.type = 'text';
  }
});
document.querySelector('form').onsubmit = (e) => {
  e.preventDefault();
  if (line.type === 'text') { add(`> ${line.value}\n`, 'rgb(150,225,215)'); if (line.value) before.push(line.value); at = before.length; }
  window.loom.type(line.value);
  line.value = '';
};
window.addEventListener('keydown', (e) => {
  if (e.key === 'PageUp' || e.key === 'PageDown') { log.scrollBy(0, (e.key === 'PageUp' ? -0.8 : 0.8) * log.clientHeight); return; }
  if (line.type !== 'text') return;
  const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (step && before.length) { at = Math.min(before.length, Math.max(0, at + step)); line.value = before[at] || ''; e.preventDefault(); }
  else if (!e.ctrlKey && !e.altKey) line.focus();
});
window.addEventListener('focus', () => line.focus());
line.focus();
