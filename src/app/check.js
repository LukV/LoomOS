'use strict';
// Runs a page of hers out of sight and writes down what it does (spec/apps.md: Checked twice).
// It judges nothing: the core does that. The page runs in the same sealed frame as the real one, but with a light that
// only takes notes and data that is thrown away, so the app in use and what was done in it stay untouched.
//
//   const report = await runCheck({ window, html, needs, data, steps, speed });
//   steps   [['start', 2000], ['pause', 7000], ['resume', 9000], ['stop', 4000]]: what the page is told, and how long to watch after it
//   speed   how many times faster its clocks go. 1 is the page exactly as it is
//   report  { log: [[ms, what, values, error]], problems, ended, data }, ms counted on the page's own clocks
//           `what` is a request, `loomos` with the step, or `text` with the words on the screen
const { webContents } = require('electron');
const { openApp } = require('./frame.js');

const MOST = 6000;        // lines in a log, and
const LETTERS = 500_000;  // letters in them. One message to the core holds 2 MB, and a longer one ends the connection
const LOOK = 200;         // ms between two looks at the words
const ANSWERS = 1000;     // ms that a page gets to show that it does not hang
const READ = { code: 'document.body ? document.body.innerText.slice(0, 300) : ""' };

// Only what a request is about. The rest was put there by the page, and could make the report too large to send.
const about = { 'thread.shape': ['form', 'size', 'warmth', 'seconds'], 'sound.play': ['tone', 'volume'] };
const brief = (name, values) => (Object.hasOwn(about, name) && values ? Object.fromEntries(about[name].filter((k) => k in values).map((k) => [k, values[k]])) : null);

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Goes in front of the page. Timers of a few ms are held at 16, or a page that is fine would look like a flood.
const faster = (speed) => `<script>(() => {
  const s = ${Number(speed)}, now = performance.now.bind(performance), date = Date, day = Date.now(), from = now();
  const at = () => from + (now() - from) * s, today = () => Math.round(day + (now() - from) * s);
  performance.now = at;
  globalThis.Date = class extends date { constructor(...a) { super(...(a.length ? a : [today()])); } static now() { return today(); } };
  for (const f of ['setTimeout', 'setInterval']) { const real = globalThis[f]; globalThis[f] = (g, ms = 0, ...a) => real(g, ms > 0 ? Math.max(16, ms / s) : 0, ...a); }
  const frame = requestAnimationFrame; globalThis.requestAnimationFrame = (g) => frame(() => g(at()));
})();</script>`;
const inFront = (html, script) => { const m = html.match(/^\s*(?:<!doctype[^>]*>)?/i)[0]; return m + script + html.slice(m.length); };

async function runCheck({ window, html, needs, data = null, steps, speed = 1, signal }) {
  const report = { log: [], problems: [], ended: null, data: structuredClone(data) };
  let frame, looking, began = performance.now();
  let letters = 0;
  const note = (...line) => {
    letters += JSON.stringify(line).length;
    if (report.log.length < MOST && letters < LETTERS) report.log.push([Math.round((performance.now() - began) * speed), ...line]);
  };
  try {
    const { width, height } = window.getContentBounds();
    const focused = webContents.getFocusedWebContents();
    const nothing = () => {};
    let ended;
    const end = new Promise((ok) => { ended = ok; });
    frame = openApp({
      id: 'copy', html: speed === 1 ? html : inFront(html, faster(speed)), needs, window,
      // One column of pixels stays on the screen. Fully outside it, Chromium gives a page no frames to draw in.
      bounds: { x: 1 - width, y: 0, width, height },
      // That column is not for the page to draw in. A user style with this word wins. The words can still be read.
      style: '*, ::before, ::after, ::backdrop { opacity: 0 !important } html, body { background: none !important }',
      store: { get: () => report.data, set: (_id, document) => { report.data = document; } },
      light: { shape: nothing, freeze: nothing, release: nothing }, sound: { play: nothing, silence: nothing },
      onProblem: (text) => { if (report.problems.length < 20) report.problems.push(text); },
      onEnd: (reason) => { if (!report.ended && reason !== 'stopped' && reason !== 'closed') report.ended = reason; ended(); },
      watch: {
        ask: (name, values, error) => note(name, brief(name, values), ...(error ? [error] : [])),
        goodbye: steps.findLast(([step]) => step === 'stop')?.[1],
      },
    });
    await frame.ready.catch(() => {});
    // A page that loads takes the keyboard, and the person may be typing or using an app.
    if (frame.view.webContents.isDestroyed() === false && frame.view.webContents.isFocused() && focused && !focused.isDestroyed()) focused.focus();
    if (report.ended) return report;
    signal?.addEventListener('abort', () => frame.close());
    if (signal?.aborted) frame.close();
    began = performance.now();
    let words = null, busy = false;
    // From outside the page's own world, so the page cannot change the answer.
    const look = () => frame.view.webContents.executeJavaScriptInIsolatedWorld(991, [READ]);
    looking = setInterval(() => {
      if (busy || frame.view.webContents.isDestroyed()) return;
      busy = true;
      look().then((text) => {
        busy = false;
        text = String(text).replace(/\s+/g, ' ').trim();
        if (text !== words) note('text', words = text);
      }, () => { busy = false; });
    }, Math.max(30, LOOK / speed));
    // An endless loop gives no error and asks for nothing, so silence alone would look like a quiet app.
    const answers = async () => {
      if (report.ended || signal?.aborted || await Promise.race([look().then(() => true, () => true), sleep(ANSWERS)])) return;
      report.ended = 'it hangs';
    };
    for (const [step, ms] of steps) {
      if (report.ended || signal?.aborted) break;
      note('loomos', step);
      if (step === 'stop') { await frame.stop(); break; }
      frame[step]();
      await Promise.race([sleep(ms / speed), end]);
      await answers();
    }
    note('loomos', 'end');
    return report;
  } finally {
    clearInterval(looking);
    frame?.close();
  }
}

// Answers the checks that the core asks for.
//   await serveChecks({ core, window })    core: a client from core/client.js. From then on the core shows no page that did not run here
// They may overlap: the short check of a new version does not wait for the long one of the version in use.
function serveChecks({ core, window }) {
  const running = new Map();
  core.on('check', ({ check, type: _type, ...page }) => {
    const stop = new AbortController();
    running.set(check, stop);
    runCheck({ window, ...page, signal: stop.signal })
      .catch((err) => ({ failed: err.code || err.name }))
      .then((report) => { running.delete(check); return core.ask('check.done', { check, report }); })
      .catch(() => {});       // the core has gone
  });
  core.on('check.stop', ({ check }) => running.get(check)?.abort());
  core.on('gone', () => { for (const stop of running.values()) stop.abort(); });
  return core.ask('check.ready');
}

module.exports = { runCheck, serveChecks };
