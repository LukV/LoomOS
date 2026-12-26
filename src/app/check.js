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
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openApp } = require('./frame.js');

const MOST = 12_000;      // lines in a log, so that it fits in one message
const LOOK = 200;         // ms between two looks at the words
const ANSWERS = 1000;     // ms that a page gets to show that it does not hang
const READ = { code: 'document.body ? document.body.innerText.slice(0, 300) : ""' };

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
  const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-check-')), 'copy');   // 0700
  const report = { log: [], problems: [], ended: null, data: structuredClone(data) };
  let frame, looking, began = performance.now();
  const note = (...line) => { if (report.log.length < MOST) report.log.push([Math.round((performance.now() - began) * speed), ...line]); };
  try {
    fs.mkdirSync(folder, { mode: 0o700 });
    fs.writeFileSync(path.join(folder, 'index.html'), speed === 1 ? html : inFront(html, faster(speed)), { mode: 0o600 });
    fs.writeFileSync(path.join(folder, 'app.json'), JSON.stringify({ id: 'copy', name: 'copy', needs }), { mode: 0o600 });
    const { width, height } = window.getContentBounds();
    const focused = webContents.getFocusedWebContents();
    const nothing = () => {};
    let ended;
    const end = new Promise((ok) => { ended = ok; });
    frame = openApp({
      folder, window,
      // One column of pixels stays on the screen. Fully outside it, Chromium gives a page no frames to draw in.
      bounds: { x: 1 - width, y: 0, width, height },
      store: { get: () => report.data, set: (_id, document) => { report.data = document; } },
      light: { shape: nothing, freeze: nothing, release: nothing }, sound: { play: nothing, silence: nothing },
      onProblem: (text) => { if (report.problems.length < 20) report.problems.push(text); },
      onEnd: (reason) => { if (!report.ended && reason !== 'stopped' && reason !== 'closed') report.ended = reason; ended(); },
      watch: {
        ask: (name, values, error) => note(name, name === 'data.set' ? null : values ?? null, ...(error ? [error] : [])),
        goodbye: steps.findLast(([step]) => step === 'stop')?.[1],
      },
    });
    fs.rmSync(path.dirname(folder), { recursive: true });       // openApp has read it, and nothing should stay behind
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
    fs.rmSync(path.dirname(folder), { recursive: true, force: true });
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
