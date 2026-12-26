// Shared by the tests in this folder: a window with a moving light, servers that count what arrives, and a runner.
// Everything runs in Electron itself, through run.sh.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const dgram = require('node:dgram'), dns = require('node:dns'), fs = require('node:fs');
const http = require('node:http'), net = require('node:net'), path = require('node:path');
const { openApp } = require('../../app/frame.js');

const OUT = process.env.OUT || require('node:os').tmpdir();
app.commandLine.appendSwitch('use-fake-device-for-media-stream'); // so that there is a microphone to be refused
app.on('window-all-closed', () => {});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(test, ms, what) {
  const end = performance.now() + ms;
  while (!await test()) { if (performance.now() > end) throw new Error(`waited ${ms} ms for: ${what}`); await sleep(15); }
}
const alive = (pid) => { // a killed process may wait to be collected; that no longer counts
  try { return !/^\d+ \(.*\) [ZX]/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; }
};

// --- The outside world -------------------------------------------------------------------------------------------

const out = { http: [], tcp: 0, udp: 0, dns: [] };
const asked = []; // every name, to know whose packets they are
const at = {}; // addresses of the servers
let web, dnsSeen = false;
async function servers() {
  web = http.createServer((req, res) => {
    if (req.url === '/control') { res.setHeader('content-type', 'text/html'); return res.end(web.page); }
    if (req.url !== '/favicon.ico') out.http.push(req.url);
    res.end('hello');
  });
  web.on('upgrade', (req, socket) => { out.http.push(req.url); socket.destroy(); });
  const turn = net.createServer((socket) => { out.tcp += 1; socket.on('error', () => {}); });
  const udp = dgram.createSocket('udp4').on('message', () => { out.udp += 1; });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  await new Promise((r) => turn.listen(0, '127.0.0.1', r));
  await new Promise((r) => udp.bind(0, '127.0.0.1', r));
  Object.assign(at, { HTTP: `127.0.0.1:${web.address().port}`, TURN: `127.0.0.1:${turn.address().port}`, UDP: `127.0.0.1:${udp.address().port}` });
  if (dns.getServers().join() !== '127.0.0.1') return;
  const names = dgram.createSocket('udp4').on('message', (message, from) => {
    const name = message.subarray(12).toString('latin1').replace(/[^\w-]+/g, '.');
    asked.push(name);
    if (name.includes('leak')) out.dns.push(name);
    const answer = Buffer.from(message); answer[2] = 0x81; answer[3] = 0x83; // no such name
    names.send(answer, from.port, from.address);
  });
  dnsSeen = await new Promise((r) => names.on('error', () => r(false)).bind(53, '127.0.0.1', () => r(true)));
}
// Every packet that watch.py saw since the last call. The kernel's own IPv6 greetings are not an app's doing.
let read = 0;
function packets() {
  let all = '';
  try { all = fs.readFileSync(path.join(OUT, 'packets'), 'utf8'); } catch { return null; }
  const since = all.slice(read).split('\n').filter((l) => l && !l.startsWith('icmp6'));
  read = all.length;
  return since;
}
async function quiet() { await sleep(150); packets(); Object.assign(out, { http: [], tcp: 0, udp: 0, dns: [] }); }
async function silent() {
  await sleep(100);
  assert.deepEqual(out, { http: [], tcp: 0, udp: 0, dns: [] });
  assert.deepEqual(packets(), [], `packets on the wire. Names asked lately: ${asked.slice(-9).join(', ')}`);
}
// The same attack from an ordinary page, which is allowed everything. If nothing arrives from there, silence proves nothing.
async function control(body, ms) {
  web.page = `<!doctype html><body><script>const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    (async () => { ${body} })().catch(() => {});</script>`;
  const win = new BrowserWindow({ show: false, webPreferences: { partition: 'control' } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'allow', overrideBrowserWindowOptions: { show: false } }));
  await win.loadURL(`http://${at.HTTP}/control`).catch(() => {});
  await sleep(ms);
  await win.webContents.session.closeAllConnections();
  for (const w of BrowserWindow.getAllWindows()) if (w !== it.shell) w.destroy();
}

// --- Apps --------------------------------------------------------------------------------------------------------

const NEEDS = ['clock', 'thread', 'sound', 'data'];
const docs = new Map(); // one store for all apps, as in LoomOS
const frames = [];
const it = { shell: null };
const beats = () => it.shell.webContents.executeJavaScript('beats');

function launch(id, html, { needs = NEEDS, ...more } = {}) {
  const log = { lights: [], sounds: [], calls: [], problems: [], keys: [], end: null, done: 0 };
  const frame = openApp({
    id, html, needs, window: it.shell,
    store: { get: (k) => docs.get(k), set: (k, doc) => { docs.set(k, doc); } },
    light: {
      shape: (v) => log.lights.push({ at: performance.now(), ...v }),
      freeze: () => log.calls.push('freeze'), release: () => log.calls.push('release'),
    },
    sound: { play: (v) => log.sounds.push(v), silence: () => log.calls.push('silence') },
    onEnd: (reason) => { assert.equal(log.end, null, 'onEnd twice'); log.end = reason; },
    onDone: () => { log.done += 1; }, onProblem: (p) => log.problems.push(p), onKey: (k) => log.keys.push(k.key), ...more,
  });
  frames.push(frame);
  return { frame, log };
}
// Runs `body` on start. What it returns lands in the store, which is how a test hears from inside the seal.
const page = (body) => `<!doctype html><body><script>
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const tried = async (f) => { try { return ['ok', await f()]; } catch (e) { return ['error', String(e.message || e)]; } };
  loom.on('start', async () => {
    const result = await tried(async () => { ${body} });
    if (result[0] === 'error' || result[1] !== undefined) await loom.ask('data.set', { result });
  });
</script>`;
async function open(id, body, options) {
  docs.delete(id);
  const a = launch(id, page(body), options);
  await a.frame.ready;
  a.frame.start();
  return a;
}
async function result(id, body, options, ms = 5000) {
  const a = await open(id, body, options);
  await until(() => docs.get(id)?.result || a.log.end, ms, `a result from ${id}`);
  assert.equal(a.log.end, null);
  const [state, value] = docs.get(id).result;
  assert.equal(state, 'ok', value);
  return { ...a, value };
}

// How long the main process, and so the way out, was shut at worst.
function shutTimer() {
  let last = performance.now(), worst = 0;
  const look = () => { worst = Math.max(worst, performance.now() - last); last = performance.now(); };
  const timer = setInterval(look, 10);
  return { stop() { look(); clearInterval(timer); return Math.round(worst); } };
}
// The longest her light stood still, seen from inside the scene.
const stillTimer = async () => {
  await it.shell.webContents.executeJavaScript('worst = 0');
  return { stop: () => it.shell.webContents.executeJavaScript('Math.round(Math.max(worst, performance.now() - last))') };
};

// --- Run ---------------------------------------------------------------------------------------------------------

const tests = [];
const test = (name, run) => tests.push([name, run]);
const SCENE = `data:text/html,<body style="margin:0;background:rgb(188,126,106)"><canvas width=1280 height=800></canvas><script>
  let beats = 0, worst = 0, last = performance.now(); const g = document.querySelector('canvas').getContext('2d');
  (function f() { const n = performance.now(); worst = Math.max(worst, n - last); last = n; beats++;
    g.clearRect(0, 0, 1280, 800); g.strokeStyle = 'white'; for (let j = 0; j < 30; j++) { g.beginPath(); for (let i = 0; i <= 1280; i += 20) g.lineTo(i, 400 + 9 * Math.sin(i / 90 + n / 900 + j)); g.stroke(); }
    requestAnimationFrame(f); })()</script>`.replace(/\n\s*/g, ' ');
function run({ scene = true, before, after } = {}) {
  app.whenReady().then(async () => {
    let failed = 0, skipped = 0, passed = 0;
    try {
      await servers();
      if (scene) {
        it.shell = new BrowserWindow({ width: 1280, height: 800, frame: false, webPreferences: { backgroundThrottling: false } });
        await it.shell.loadURL(SCENE);
      }
      if (before) await before();
      await sleep(500);
      const only = process.env.ONLY;
      const part = Number(/^part (\d)$/.exec(only || '')?.[1]); // "part 1" and "part 2": halves, to run side by side
      for (const [i, [name, body]] of tests.entries()) {
        if (part ? i % 2 !== part - 1 : only && !name.includes(only)) continue;
        try {
          const said = await body();
          if (typeof said === 'string') { skipped += 1; console.log(`NOT RUN  ${name}: ${said}`); }
          else { passed += 1; console.log(`ok       ${name}${said ? ` (${said.note})` : ''}`); }
        } catch (error) { failed += 1; console.log(`FAILED   ${name}\n         ${String(error.stack).split('\n').slice(0, 14).join('\n         ')}`); }
        while (frames.length) frames.pop().close();
        await sleep(150);
      }
      if (after) await after();
    } catch (error) { failed += 1; console.log(`FAILED   ${error.stack}`); }
    const sandbox = app.commandLine.hasSwitch('no-sandbox') ? 'off' : 'on';
    console.log(`${passed} passed, ${failed} failed, ${skipped} not run. User ${process.getuid()}, sandbox ${sandbox}, DNS ${dnsSeen ? 'watched' : 'not watched'}, packets ${packets() ? 'watched' : 'not watched'}.`);
    fs.writeFileSync(path.join(OUT, 'code'), failed ? '1' : '0');
    app.exit(failed ? 1 : 0);
  });
}

module.exports = { OUT, NEEDS, at, out, it, docs, frames, sleep, until, alive, control, quiet, silent, packets, beats, launch, page, open, result, shutTimer, stillTimer, test, run };
