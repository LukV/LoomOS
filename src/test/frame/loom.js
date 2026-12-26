// A small LoomOS for the tests of apps.js: a real core with the fake AI and a fresh world, a stand-in for her light,
// and real keys and clicks of the X server, so that the way they travel is the way they will.
const { BrowserWindow, app } = require('electron');
const fs = require('node:fs'), path = require('node:path');
const run = require('node:util').promisify(require('node:child_process').execFile); // never the kind that waits: the guard would see a main process that stands still
const { serve } = require('../../core/serve.js');
const { connect } = require('../../core/client.js');
const FakeAI = require('../fake-ai.js');
const { contrast } = require('../../core/look.js');
const { attach } = require('../../app/apps.js');
const { OUT, it, sleep, until } = require('./help.js');

const log = { lights: [], light: [], sounds: [], events: [], us: 0 };
const loom = { log, hour: 12 };
const at = () => { const d = new Date(2026, 5, 1); d.setHours(Math.floor(loom.hour), (loom.hour % 1) * 60); return d; };

// The app that is always there is built elsewhere. This one has a page, keys of its own and a way to close itself.
async function standInUs({ onClose }) {
  const { WebContentsView } = require('electron');
  const view = new WebContentsView();
  view.setBackgroundColor('#00000000');
  view.setBounds(it.shell.contentView.getBounds());
  await view.webContents.loadURL('data:text/html,<body style="margin:0;padding:60px;color:white;font:28px sans-serif">What I know about you<p><button onclick="document.title=\'touched\'">Forget</button><script>keys=[];onkeydown=(e)=>{keys.push(e.key);if(e.key==="Escape")document.title="close"}</script>');
  view.webContents.on('page-title-updated', (_e, title) => { if (title === 'close') onClose(); });
  log.us += 1; loom.usView = view; loom.usClose = onClose;
  return view;
}

loom.start = async ({ apps = [] } = {}) => {
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'loom-'));
  const served = await serve({ socket: path.join(dir, 'run/core.sock'), dir: path.join(dir, 'world'), ai: new FakeAI(), talk: { silence: [60e3, 60e3], retry: 1000 }, log() {} });
  loom.core = served.core; loom.stop = served.stop;
  for (const a of apps) loom.make(...a);
  it.shell = new BrowserWindow({ width: 1280, height: 800, x: 0, y: 0, frame: false, backgroundColor: '#ac6e5c', webPreferences: { backgroundThrottling: false, spellcheck: false } });
  await it.shell.loadFile(path.join(__dirname, 'scene.html'));
  const scene = async (code) => (it.shell.isDestroyed() ? undefined : it.shell.webContents.executeJavaScript(code).catch(() => {}));
  const light = {
    shape(v) { log.lights.push(v); log.light.push('shape'); scene(`shape(${JSON.stringify(v)})`); },
    freeze() { log.light.push('freeze'); scene('freeze()'); }, release() { log.light.push('release'); scene('release()'); },
  };
  const sound = { play: (v) => log.sounds.push(v), silence() {} };
  loom.client = await connect({ socket: path.join(dir, 'run/core.sock'), can: ['apps'] });
  loom.client.on('*', (m) => log.events.push(m));
  loom.other = await connect({ socket: path.join(dir, 'run/core.sock') }); // the terminal, or her voice
  loom.apps = attach({ window: it.shell, core: loom.client, light, sound, openUs: standInUs, now: at });
  it.shell.webContents.on('before-input-event', (e, input) => { if (loom.apps.onKey(input)) e.preventDefault(); });
  it.shell.contentView.children[0].webContents.on('before-input-event', (_e, input) => { log.passed = input.key; }); // as main.js does, on every page
  loom.scene = scene;
  it.shell.show(); it.shell.focus(); it.shell.webContents.focus();
};
loom.make = (name, html, needs = ['thread', 'clock', 'sound', 'data'], checked = 'passed') => loom.core.apps.create({ name, html, needs, checked }, 'test').id;
loom.shelf = () => it.shell.contentView.children.find((v) => v.webContents?.getURL().endsWith('shelf.html'));
loom.see = (code) => loom.shelf().webContents.executeJavaScript(code);
loom.at = (hour) => { loom.hour = hour; return loom.scene(`hour = ${hour}`); };
loom.open = async (id) => { await loom.other.ask('app.open', { app: id }); await until(() => loom.apps.now().app === id && !loom.apps.now().opening, 7000, `${id} open`); };
// Back with her: nothing is open, and no page of an app is left on the screen.
loom.home = () => until(() => !loom.apps.now().app && !loom.apps.now().icons && it.shell.contentView.children.length === 1, 3000, 'back with her');

// Real input: from the X server, not from Electron.
const xtest = (...what) => run('python3', ['-I', path.join(__dirname, 'hand.py'), ...what.map(String)]);
loom.key = (...names) => xtest('key', ...names);
loom.click = (x, y) => xtest('click', x, y);
loom.move = (x, y) => xtest('move', x, y);
loom.shot = async (name) => { await run('import', ['-window', 'root', path.join(OUT, `${name}.png`)]); };

// The colours of the screen, as rows of [r, g, b], from the X server: what is really there, whoever drew it.
loom.pixels = async (x, y, w, h) => {
  const { stdout } = await run('import', ['-window', 'root', '-crop', `${w}x${h}+${x}+${y}`, '-depth', '8', 'rgb:-'], { encoding: 'buffer', maxBuffer: 1e8 });
  return Array.from({ length: w * h }, (_, i) => [...stdout.subarray(i * 3, i * 3 + 3)]);
};
// The real close icon can be told from what is around it: a light cross on dark glass, whatever is painted there.
loom.crossIsPlain = async () => {
  await loom.move(1239, 300); await sleep(350);
  const all = await loom.pixels(1229, 30, 20, 20); // the cross is in here
  const by = all.map((c) => [contrast(c, [0, 0, 0]), c]).sort((a, b) => a[0] - b[0]);
  const plain = contrast(by[40][1], by.at(-12)[1]);
  if (plain < 3) throw new Error(`the close icon has only ${plain.toFixed(1)} to 1 contrast`);
  return plain;
};

module.exports = loom;
