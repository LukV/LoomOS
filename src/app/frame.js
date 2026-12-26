// The sealed frame that runs one of her apps (spec/apps.md, A1 to A6 and A18 to A20).
//
//   const frame = openApp({ id, html, needs, style, store, light, sound, window, bounds, onEnd, onDone, onProblem, onKey });
//   await frame.ready;               // rejects when the app does not load; the frame is closed by then
//   frame.start(); frame.pause(); frame.resume();
//   await frame.stop();              // takes the light back now, gives the app a moment to save, then closes
//   frame.close();                   // at once, also when the app hangs
//
//   style  a style sheet with the colours and type of the look; frame.dress(style) changes it
//   store  get(id), set(id, document)            may return a promise
//   light  shape(values), freeze(), release()    her light; `release` also ends a change under way
//   sound  play(values), silence()
//   window the app is shown in it. Without one it runs unseen, which is how a copy can be tried
//   onEnd(reason)      once, however the app ended; onDone() when the app asked `done`
//   onProblem(text)    an error in the app. May quote the app, so it does not belong in a log (W3)
//   watch  only for a check: ask(name, values, error) sees every request, goodbye: ms between `stop` and closing
//   onKey(input)       a key pressed while the app had the focus. The app itself gets no keys or pointer (A19)
const { WebContentsView, session, app } = require('electron');
const { Worker } = require('node:worker_threads');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const KB = 1024, MB = 1024 * KB;
const LIMITS = Object.freeze({
  page: 200 * KB, data: 256 * KB,
  rate: 120, rateSeconds: 5,        // A5
  raw: 1000,                        // messages a second that only a broken-out app could send
  seconds: 60,                      // the longest change of the light
  memory: 512 * MB, watchEvery: 100,
  blocked: 250, blockedAnyway: 1500, // ms the main process may stand still: with a busy app, and whoever is to blame
  slowFrame: 300, slowTicks: 6,     // her light is slow when two frames take this many ms; end the app after 0.6 s of that
  copyLeaves: 800,                  // ms that the work of a copy may still hold her light after it was ended
  freed: 500,                       // ms without two frames after the app has gone, before the graphics start again
  frames: 8,                        // pages inside its page. Each costs the main process 10 ms or more
  hangs: 20,                        // looks (of watchEvery) without an answer from its page: 2 s
  load: 5000, goodbye: 500,         // ms to load; ms to save after `stop`
});

const PAGE = 'loom-app:page';
// The type of LoomOS is handed to the page, because the page itself may load nothing (A6).
const FONTS = ['jost-latin-ext', 'jost-latin'].map((name) => fs.readFileSync(path.join(__dirname, 'fonts', `${name}.woff2`)));
const POLICY = [
  "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", 'img-src data:',
  // default-src does not cover these.
  "form-action 'none'", "base-uri 'none'", "frame-ancestors 'none'", 'sandbox allow-scripts',
].join('; ');
// Everything that is not cancelled earlier, WebRTC over TCP included, is sent to a door that does not exist.
const NOWHERE = { proxyRules: 'socks5://127.0.0.1:1', proxyBypassRules: '<-loopback>' };

const FORMS = ['line', 'circle'], TONES = ['soft', 'bell', 'low'];

function number(values, key, max) {
  const value = values[key];
  if (typeof value !== 'number' || Number.isNaN(value)) throw new Error(`"${key}" must be a number.`);
  return Math.min(max, Math.max(0, value));
}
function word(values, key, allowed) {
  if (!allowed.includes(values[key])) throw new Error(`"${key}" must be one of: ${allowed.join(', ')}.`);
  return values[key];
}

// What an app may ask, by need. A new need (a door, a shared part) is a new line here and nothing else.
// `it` is the app that asks: its id, its store, light and sound, and `running()`, which refuses while it is not.
const REQUESTS = {
  'clock.now': { need: 'clock', answer: (it) => performance.now() - it.opened },
  'thread.shape': { need: 'thread', answer(it, values) {
    const shape = {
      form: word(values, 'form', FORMS), size: number(values, 'size', 1),
      warmth: number(values, 'warmth', 1), seconds: number(values, 'seconds', LIMITS.seconds),
    };
    it.running();
    it.light.shape(shape);
  } },
  'sound.play': { need: 'sound', answer(it, values) {
    const play = { tone: word(values, 'tone', TONES), volume: number(values, 'volume', 1) };
    it.running();
    it.sound.play(play);
  } },
  'data.get': { need: 'data', answer: async (it) => (await it.store.get(it.id)) ?? null },
  'data.set': { need: 'data', async answer(it, text) {
    if (typeof text !== 'string' || Buffer.byteLength(text) > LIMITS.data) throw new Error('The document is larger than 256 KB.');
    await it.store.set(it.id, JSON.parse(text));
  } },
  done: { need: null, answer(it) { it.running(); it.done(); } },
};
const NEEDS = new Set(Object.values(REQUESTS).map((r) => r.need).filter(Boolean));

// Chromium never gives back what a session took, so a few are used again, by one app at a time. An app finds nothing in it: its page
// has no origin and so no storage, nothing is cached, and what could be there is cleared once its process has gone.
const spare = [];
let count = 0;
const borrowed = () => spare.pop() || sealed(session.fromPartition(`loom-app-${++count}`, { cache: false })); // in memory
function giveBack(it) {
  it.html = null;
  it.ses.closeAllConnections().then(() => it.ses.clearData()).then(() => spare.push(it), () => {});
}
function sealed(ses) {
  const it = { ses, html: null }; // `html` is given once for each app
  ses.setPermissionRequestHandler((_wc, _permission, allow) => allow(false));
  ses.setPermissionCheckHandler(() => false);
  ses.setDevicePermissionHandler(() => false);
  ses.setSpellCheckerLanguages([]); // Chromium downloads a dictionary for every session, past all of the below
  ses.setSpellCheckerEnabled(false);
  ses.on('will-download', (event) => event.preventDefault());
  ses.webRequest.onBeforeRequest((details, answer) => answer({ cancel: details.url !== PAGE || it.html === null }));
  ses.protocol.handle('loom-app', () => {
    const { html } = it;
    if (html === null) return new Response(null, { status: 404 });
    it.html = null;
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': POLICY } });
  });
  it.ready = ses.setProxy(NOWHERE);
  return it;
}

// Memory an app takes is mostly its own, but blobs and pictures land in processes it shares with her.
function memoryUse(pid) {
  let own = 0, shared = 0;
  for (const metric of app.getAppMetrics()) {
    const bytes = metric.memory.workingSetSize * KB;
    if (metric.pid === pid) own = bytes;
    else if (metric.type !== 'Tab') shared += bytes;
  }
  return { own, shared };
}

// An app can bury the main process in work. No timer runs there then, so no way out works either. This guard has a
// thread of its own: when the main process stops beating, it ends the apps. What was already sent still has to be
// worked off after that, so every tenth of a second counts, and it asks first whether the app is what keeps it busy.
const guard = { shared: new Int32Array(new SharedArrayBuffer(4 * 17)), worker: null }; // [beat, up to 16 process ids]
function guardApp(pid) {
  if (!guard.worker) {
    guard.worker = new Worker(`
      const { shared, blocked, anyway } = require('node:worker_threads').workerData;
      const fs = require('node:fs');
      const LOOK = 50;
      // Hundredths of a second of processor time so far. Without /proc nothing is known, and only the long wait counts.
      const used = (pid) => { try { const f = fs.readFileSync('/proc/' + pid + '/stat', 'utf8').split(') ')[1].split(' '); return +f[11] + +f[12]; } catch { return 0; } };
      let last = -1, still = 0;
      const before = new Map();
      setInterval(() => {
        const beat = Atomics.load(shared, 0);
        still = beat === last ? still + 1 : 0; // counted in looks, so a computer waking from sleep is no alarm
        last = beat;
        for (let i = 1; i < shared.length; i++) {
          const pid = Atomics.load(shared, i);
          if (!pid) continue;
          if (!still) { before.set(i, used(pid)); continue; }
          const busy = (used(pid) - (before.get(i) ?? Infinity)) * 10 > still * LOOK / 2;
          if (still * LOOK < (busy ? blocked : anyway)) continue;
          if (Atomics.compareExchange(shared, i, pid, 0) === pid) try { process.kill(pid, 'SIGKILL'); } catch {}
        }
      }, LOOK);`, { eval: true, workerData: { shared: guard.shared, blocked: LIMITS.blocked, anyway: LIMITS.blockedAnyway } });
    guard.worker.unref();
    setInterval(() => Atomics.add(guard.shared, 0, 1), 20).unref();
  }
  const free = guard.shared.indexOf(0, 1);
  if (free < 0) return false;
  Atomics.store(guard.shared, free, pid);
  return true;
}
function unguardApp(pid) {
  const slot = guard.shared.indexOf(pid, 1);
  if (pid && slot > 0) Atomics.store(guard.shared, slot, 0);
}

// All pages are drawn by one graphics process, so a page that is heavy to draw slows her light too.
// Answers true once that has lasted. Says nothing when her light was already slow or is not on screen.
// While a copy runs out of sight (app/check.js) it is the first to be suspected, and the app in use gets a fresh start after it.
let copies = 0, copyGone = -Infinity;
function lightWatch(window, isCopy) {
  let since = 0, slow = 0, limit = 0; // 0 until her light has been seen moving
  const twoFrames = 'new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))';
  const probe = () => {
    if (window.isDestroyed()) return;
    since = performance.now();
    window.webContents.executeJavaScriptInIsolatedWorld(990, [{ code: twoFrames }]).then(() => {
      const took = performance.now() - since;
      if (!limit && took < LIMITS.slowFrame) limit = Math.min(2.5 * LIMITS.slowFrame, Math.max(LIMITS.slowFrame, took * 4)); // a heavy look on a slow computer is not the app's doing, but A2 holds there too
      if (took < limit) slow = 0;
      since = 0;
    }, () => { since = 0; });
  };
  probe(); // before the app draws anything
  const slowFor = () => (since && limit ? performance.now() - since : 0);
  const tick = () => {
    if (window.isDestroyed() || !window.isVisible() || window.isMinimized()) { slow = 0; return false; }
    if (!since) probe();
    else if (!isCopy && (copies || performance.now() - copyGone < LIMITS.copyLeaves)) slow = 0;
    else if (slowFor() > limit) slow += 1;
    return slow >= LIMITS.slowTicks;
  };
  // Work the app left in the graphics process can hold her light for many seconds more. Chromium starts that process
  // again when it ends, but after a few times within the hour it falls back to slow drawing, so this happens at most twice.
  const free = async () => {
    if (!since) probe();
    await new Promise((resolve) => setTimeout(resolve, LIMITS.freed));
    if (window.isDestroyed() || slowFor() < LIMITS.freed - 50) return;
    const now = performance.now();
    while (restarts.length && now - restarts[0] > 3600e3) restarts.shift();
    const gpu = app.getAppMetrics().find((metric) => metric.type === 'GPU');
    if (!gpu || restarts.length >= 2) return;
    restarts.push(now);
    try { process.kill(gpu.pid, 'SIGKILL'); } catch { /* it had just ended */ }
  };
  return { tick, free };
}
const restarts = [];

function openApp({ id, html, needs, style = '', store, light, sound, window, bounds, onEnd, onDone, onProblem, onKey, watch: seen = {} }) {
  if (typeof id !== 'string' || !id) throw new Error('An app needs an id.');
  if (typeof html !== 'string' || Buffer.byteLength(html) > LIMITS.page) throw new Error(`The page is larger than ${LIMITS.page / KB} KB.`);
  if (!Array.isArray(needs)) throw new Error('"needs" must be a list.');
  const unknown = needs.find((need) => !NEEDS.has(need));
  if (unknown !== undefined) throw new Error(`Unknown need "${String(unknown).slice(0, 40)}".`);
  const allowed = new Set(needs);

  const seal = borrowed();
  const view = new WebContentsView({
    webPreferences: {
      session: seal.ses,
      preload: path.join(__dirname, 'frame-preload.js'),
      additionalArguments: [`--loom-style=${encodeURIComponent(style)}`],
      nodeIntegrationInSubFrames: true, // gives no Node here: it runs the preload script in frames inside the app too
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      devTools: false, spellcheck: false, disableDialogs: true,
      focusOnNavigation: false,    // the keyboard is never for an app (A19), and a copy that loads would swallow what is being typed
      webgl: false,                // an endless shader would stop the graphics process she draws with
      backgroundThrottling: false, // its timing must not depend on what is in front
    },
  });
  view.setBackgroundColor('#00000000'); // A20
  // Behind a page that covers everything Chromium draws her only once a second: her voice would falter, and the app would be
  // taken for one that slows her light. A corner nobody sees keeps a few of her pixels in the picture.
  view.setBorderRadius(2);
  const wc = view.webContents;
  let state = 'loading'; // loading, ready, running, paused, stopped, closed
  const isCopy = Boolean(seen.ask);
  const watch = window && lightWatch(window, isCopy);
  if (isCopy) copies += 1;
  let pid = 0, watchTimer, loadTimer, goodbyeTimer, failReady, closed;
  const whenClosed = new Promise((resolve) => { closed = resolve; });

  // What the caller passes in must never keep us from closing.
  const safely = (fn, ...args) => {
    try { if (fn) fn(...args); } catch (error) { console.error(`[shell] apps: a callback failed: ${error.name}`); }
  };
  const problem = (text) => safely(onProblem, String(text).slice(0, 300));
  const tell = (event) => { if (!wc.isDestroyed()) wc.send('loom:event', event); };
  const freeze = () => { safely(() => light.freeze()); safely(() => sound.silence()); };
  const release = () => { safely(() => light.release()); safely(() => sound.silence()); };

  function close(reason = 'closed') {
    if (state === 'closed') return;
    const last = state;
    if (isCopy) { copies -= 1; copyGone = performance.now(); }
    if (pid && !guard.shared.includes(pid, 1)) reason = 'kept LoomOS from its work';
    state = 'closed';
    clearInterval(watchTimer); clearTimeout(loadTimer); clearTimeout(goodbyeTimer);
    // An app that never ran never had her light.
    if (last === 'running' || last === 'paused') release();
    if (window && !window.isDestroyed()) safely(() => window.contentView.removeChildView(view));
    unguardApp(pid);
    if (!wc.isDestroyed()) {
      // A hanging app does not answer a polite request. The process is its own: no other page shares its session.
      try { process.kill(wc.getOSProcessId() || pid || NaN, 'SIGKILL'); } catch { wc.forcefullyCrashRenderer(); }
      wc.close({ waitForBeforeUnload: false });
    }
    if (watch) watch.free();
    failReady(new Error(`The app did not open: ${reason}.`));
    closed(reason);
    safely(onEnd, reason);
  }

  // --- What it may ask -------------------------------------------------------------------------------------------

  const it = {
    id, store, light, sound, opened: performance.now(),
    running() { if (state !== 'running') throw new Error(state === 'paused' ? 'The app is paused.' : 'The app is not running.'); },
    done: () => safely(onDone),
  };

  // A5. Seconds are counted from the first request in them; a quiet second starts the count again.
  let second = -Infinity, asked = 0, busy = 0;
  function tooMany() {
    const now = performance.now();
    if (now - second >= 1000) {
      busy = asked > LIMITS.rate && now - second < 2000 ? busy + 1 : 0;
      second = now; asked = 0;
    }
    asked += 1;
    return busy >= LIMITS.rateSeconds || asked > LIMITS.raw;
  }

  wc.ipc.handle('loom:ask', async (event, name, values) => {
    if (state === 'closed' || event.senderFrame !== wc.mainFrame) return { error: 'The app is closed.' };
    if (tooMany()) { close('too many requests'); return { error: 'Too many requests.' }; }
    const request = Object.hasOwn(REQUESTS, name) ? REQUESTS[name] : null;
    const told = (answer) => { safely(seen.ask, String(name).slice(0, 40), values, answer.error); return answer; };
    if (!request) return told({ error: `There is no request "${String(name).slice(0, 40)}".` });
    if (request.need && !allowed.has(request.need)) return told({ error: `The app did not list the need "${request.need}".` });
    try { return told({ value: await request.answer(it, values ?? {}) }); }
    catch (error) { return told({ error: String(error && error.message) }); }
  });
  wc.ipc.on('loom:problem', (_event, text) => problem(text));

  // --- What it may not do ----------------------------------------------------------------------------------------

  wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  wc.setAudioMuted(true); // sound is LoomOS's to give, and to silence
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-frame-navigate', (event) => event.preventDefault());
  wc.on('will-navigate', (event) => event.preventDefault());
  wc.on('did-navigate', (_event, url) => { if (url !== PAGE) close('left its page'); });
  wc.on('before-input-event', (event, input) => { event.preventDefault(); safely(onKey, input); });
  wc.on('before-mouse-event', (event) => event.preventDefault());
  let inside = 0;
  wc.on('frame-created', () => { if (++inside > LIMITS.frames + 1) close('too many frames'); }); // the page itself is one
  wc.on('render-process-gone', (_event, details) => close(`crashed (${details.reason})`));
  wc.on('destroyed', () => { close('closed itself'); giveBack(seal); });

  const guarded = () => {
    const now = wc.isDestroyed() ? 0 : wc.getOSProcessId();
    if (!now || now === pid || state === 'closed') return;
    unguardApp(pid);
    pid = now;
    // Her light, her voice and the way out go first. A quiet app does not notice, a greedy one gets what is left.
    try { os.setPriority(pid, 10); } catch { /* it had just ended */ }
    if (!guardApp(pid)) close('too many apps are open');
  };
  wc.on('dom-ready', () => { if (!wc.isDestroyed()) wc.send('loom:fonts', FONTS); });
  wc.on('did-start-navigation', guarded);
  wc.on('did-navigate', guarded);

  let sharedBefore = null, unanswered = 0;
  wc.ipc.on('loom:here', () => { unanswered = 0; });
  watchTimer = setInterval(() => {
    guarded();
    const { own, shared } = memoryUse(pid);
    sharedBefore ??= shared;
    if (own + Math.max(0, shared - sharedBefore) > LIMITS.memory) close('too much memory');
    else if (watch && watch.tick()) close('slows her light');
    else if (state !== 'loading' && !unanswered++) wc.send('loom:there');
    else if (unanswered > LIMITS.hangs) close('hangs');
  }, LIMITS.watchEvery);

  // --- Open ------------------------------------------------------------------------------------------------------

  const ready = new Promise((resolve, reject) => {
    failReady = reject;
    loadTimer = setTimeout(() => close('did not load in time'), LIMITS.load);
    seal.ready.then(() => { if (state === 'loading') { seal.html = html; return wc.loadURL(PAGE); } }).then(() => {
      if (state !== 'loading') return;
      clearTimeout(loadTimer);
      state = 'ready';
      resolve();
    }).catch((error) => close(`did not load (${error.code || error.name})`));
  });
  ready.catch(() => {}); // onEnd has told it too
  if (window) {
    window.contentView.addChildView(view);
    const { width, height } = window.getContentBounds();
    view.setBounds(bounds || { x: 0, y: 0, width, height });
  }

  return {
    id, view, ready,
    get state() { return state; },
    start() { if (state === 'ready') { state = 'running'; tell('start'); } },
    // A18: her light and sound first, then the app hears of it.
    pause() { if (state === 'running') { state = 'paused'; freeze(); tell('pause'); } },
    resume() { if (state === 'paused') { state = 'running'; tell('resume'); } },
    // `keepLight` leaves the light where it stands, for the version that comes right after this one.
    stop({ keepLight = false } = {}) {
      if (state === 'loading' || state === 'ready') close('stopped');
      else if (state !== 'stopped' && state !== 'closed') {
        state = 'stopped';
        if (keepLight) freeze(); else release();
        tell('stop');
        goodbyeTimer = setTimeout(() => close('stopped'), seen.goodbye ?? LIMITS.goodbye);
      }
      return whenClosed;
    },
    close: () => close(),
    dress(css) { if (!wc.isDestroyed()) wc.send('loom:style', css); },
  };
}

module.exports = { openApp, LIMITS };
