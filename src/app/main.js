'use strict';
// The graphical layer: one window that owns the display, and a client of the core.
// Drawing and listening happen in scene.html. Here are the window, the line to the core, the way out and the text view.
const { app, BrowserWindow, WebContentsView, ipcMain, protocol, net, session, powerSaveBlocker, systemPreferences } = require('electron');
const { execFile, spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { connect } = require('../core/client.js');
const { CLAY } = require('../core/look.js');
const { STORED, BORROWED } = require('../core/character.js');
const { attach } = require('./apps.js');
const { serveChecks } = require('./check.js');

const ORIGIN = 'loom://shell';
const windowed = process.argv.includes('--windowed');
const hour = process.argv.map((a) => /^--hour=([\d.]+)$/.exec(a)).find(Boolean);   // to see the room at another time

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');       // she speaks without a click
// A real origin (rather than file://) so the microphone and audio analysis work.
protocol.registerSchemesAsPrivileged([{ scheme: 'loom', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const PAGES = new Set(['scene.html', 'scene.js', 'room.js', 'light.js', 'sound.js', 'live.js', 'words.js', 'view.html', 'view.js',
  'fonts/jost.css', 'fonts/jost-latin.woff2', 'fonts/jost-latin-ext.woff2']);

// W3: every line starts with [shell] and holds a code, never a sentence that may have been said or typed.
const log = (line) => console.error(`[shell] ${line}`);
const fault = (err) => `${err?.name} ${err?.code || ''} ${String(err?.stack).split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 4).map((l) => l.trim()).join(' | ')}`;
// Otherwise Electron would show a box with the error in it, over everything.
process.on('uncaughtException', (err) => { log(`stopped: ${fault(err)}`); app.exit(1); });
process.on('unhandledRejection', (err) => log(`fault: ${fault(err)}`));

function serve(request) {
  const url = new URL(request.url), file = url.pathname.slice(1);
  if (url.host !== 'shell' || !PAGES.has(file)) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(path.join(__dirname, file)).toString());
}

// ---- The line to the core. It stays the same object when the core has to be started again.

class Core extends EventEmitter {
  constructor(can) { super(); this.setMaxListeners(0); this.can = can; this.here = false; }
  async open() {
    for (let wait = 500; ; wait = Math.min(wait * 2, 10_000)) {
      try { this.line = await connect({ can: this.can, start: true }); break; } catch (err) {
        log(`no core yet: ${err.code || err.name}`);
        await new Promise((ok) => setTimeout(ok, wait));
      }
    }
    this.line.on('*', (m) => { this.emit(m.type, m); this.emit('*', m); });
    this.line.on('gone', () => { this.here = false; this.emit('gone', {}); if (!leaving) setTimeout(() => this.open(), 500); });
    this.here = true;
    this.emit('here', {});
  }
  async ask(type, more) {
    if (!this.here) throw Object.assign(new Error('LoomOS is starting.'), { code: 'gone' });
    return this.line.ask(type, more);
  }
}
// The same hour for the icons, the apps and Us.
const atHour = (h) => ({ now: () => new Date(new Date().setHours(Math.floor(h), (h % 1) * 60)), openUs: (options) => require('./us').openUs({ ...options, hour: h }) });
let asking = false, leaving = false, scene = null, apps = null;
// Leaving ends the conversation (C22), also when LoomOS is started again within the minute.
app.on('before-quit', (event) => {
  if (leaving) return;
  leaving = true;
  event.preventDefault();
  Promise.race([core.ask('leave').catch(() => {}), new Promise((ok) => setTimeout(ok, 700))]).then(() => app.quit());
});
const core = new Core(['voice', 'apps']);
const toScene = (...given) => { if (scene && !scene.isDestroyed()) scene.webContents.send(...given); };

// Her light and the sounds, for whoever draws the apps. The values are limited in the page.
const light = Object.fromEntries(['shape', 'freeze', 'release', 'step-back'].map((name) => [name, (given = {}) => toScene('light', name, given)]));
const sound = Object.fromEntries(['play', 'silence'].map((name) => [name, (given = {}) => toScene('sound', name, given)]));

// What our own pages may ask. The rest of the protocol is for the terminal and the frame.
const ALLOWED = new Set(['begin', 'stir', 'tell', 'spoken', 'look', 'key', 'networks', 'network.join',
  'voice.start', 'voice.stop', 'voice.heard', 'voice.said', 'voice.act']);
const ours = (event) => event.senderFrame?.url.startsWith(`${ORIGIN}/`) && event.senderFrame.parent === null;
ipcMain.handle('ask', async (event, type, more) => {
  if (!ours(event) || !ALLOWED.has(type)) return { ok: false, code: 'unknown', message: 'Not allowed' };
  try { return { ...await core.ask(type, more), ok: true }; } catch (err) { return { ok: false, code: err.code || 'fault', message: err.message }; }
});
ipcMain.handle('boot', async (event) => {
  if (!ours(event)) return null;
  let look = CLAY;                       // only until the core is there, and when her world cannot be read
  if (core.here) ({ look } = await core.ask('look').catch(() => ({ look: CLAY })));
  // Put in place by install.sh: there is a desktop beside it. On the stick there is none.
  const installed = __dirname.startsWith('/opt/loomos/') && !fs.existsSync('/usr/local/sbin/loomos-seal');
  return { look, stored: STORED, borrowed: BORROWED, installed, here: core.here, hour: hour ? Number(hour[1]) : null };
});

// ---- The text view (L11): the real terminal program, inside the window

const text = {
  view: null, run: null, shown: false,
  make() {
    this.view = new WebContentsView({ webPreferences: PREFERENCES() });
    this.view.setBackgroundColor('#1d1210');
    this.view.setBorderRadius(2);                // she goes on at full speed behind it, see frame.js
    stay(this.view.webContents);
    this.view.webContents.loadURL(`${ORIGIN}/view.html`);
  },
  place() { const { width, height } = scene.getContentBounds(); this.view.setBounds({ x: 0, y: 0, width, height }); },
  start() {
    this.run = spawn(process.execPath, [path.join(__dirname, '../terminal/loom.js')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', LOOMOS_VIEW: '1', TERM: 'xterm', NO_COLOR: undefined } });
    const mine = this.run;
    for (const out of [mine.stdout, mine.stderr]) { out.setEncoding('utf8'); out.on('data', (s) => this.view.webContents.send('text', s)); }
    mine.stdin.on('error', () => {});
    mine.on('exit', () => { if (this.run === mine) { this.run = null; this.hide(); this.view?.webContents.send('text', null); } });
  },
  async show() {
    if (!this.view) { this.make(); await new Promise((ok) => this.view.webContents.once('did-finish-load', ok)); }
    if (!this.run) this.start();
    this.place();
    scene.contentView.addChildView(this.view);   // on top, also above an app
    this.shown = true;
    this.view.webContents.focus();
  },
  hide() {
    if (!this.shown) return;
    this.shown = false;
    if (scene && !scene.isDestroyed()) { scene.contentView.removeChildView(this.view); scene.webContents.focus(); }
  },
};
ipcMain.on('type', (event, line) => { if (ours(event) && event.sender === text.view?.webContents) text.run?.stdin.write(`${String(line).replace(/[\r\n]+/g, ' ')}\n`); });
// What was asked for in text should be seen.
core.on('app.opened', () => text.hide());
core.on('icons', ({ show }) => { if (show) text.hide(); });

// ---- Keys, wherever the focus is

function louder(up) {
  // The volume of the computer, so that it holds for everything. Without it, the volume of this page.
  execFile('wpctl', ['set-volume', '-l', '1.5', '@DEFAULT_AUDIO_SINK@', up ? '5%+' : '5%-'], (err) => { if (err) toScene('volume', up ? 1.15 : 1 / 1.15); });
}
// What is typed in the text view or in Us can be a passphrase or the key. When LoomOS puts that page away in the middle of it,
// for instance because an app is ready, the rest must not land in what is said to her. It is dropped until there is a pause.
let elsewhere = 0;
const PAUSE = 1500;
function keys(contents, event, input) {
  if (input.type !== 'keyDown') return;
  const with2 = input.control && input.alt;
  // By letter and by position, so it works on AZERTY and QWERTY.
  const is = (letter) => with2 && (input.key.toLowerCase() === letter || input.code === `Key${letter.toUpperCase()}`);
  const done = () => event.preventDefault();
  if (is('q')) { done(); return app.quit(); }
  if (is('t')) { done(); elsewhere = 0; if (!input.isAutoRepeat) { if (text.shown) text.hide(); else text.show(); } return; }
  if (input.key === 'AudioVolumeUp' || with2 && input.key === 'ArrowUp') { done(); return louder(true); }
  if (input.key === 'AudioVolumeDown' || with2 && input.key === 'ArrowDown') { done(); return louder(false); }
  const letter = input.key.length === 1 && !input.control && !input.alt && !input.meta;
  if (contents === scene?.webContents || apps?.isShelf(contents)) {
    if ((letter || input.key === 'Enter') && Date.now() - elsewhere < PAUSE) { elsewhere = Date.now(); return done(); }
  } else elsewhere = letter ? Date.now() : 0;
  // The frame sees the keys of our page. For its own pages it listens itself.
  if (contents === scene?.webContents) { if (!asking && apps?.onKey(input)) done(); return; }
  // An app gets no keys (A19), so what is typed over it is meant for her. Us and the text view have fields of their own.
  if (apps?.isShelf(contents) && letter && (input.key !== ' ' || asking)) {
    done();
    scene.webContents.focus();
    toScene('pressed', input.key);
  }
}
ipcMain.on('asking', (event, on) => { if (ours(event) && event.sender === scene?.webContents) asking = on; });
app.on('web-contents-created', (_e, contents) => { contents.on('before-input-event', (event, input) => keys(contents, event, input)); });

// ---- The window

const PREFERENCES = () => ({ preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false });
// Our pages stay where they are.
function stay(contents) { contents.on('will-navigate', (e) => e.preventDefault()); contents.setWindowOpenHandler(() => ({ action: 'deny' })); }
function createWindow() {
  const win = scene = new BrowserWindow({
    width: 1280, height: 800, kiosk: !windowed, frame: windowed, show: false, backgroundColor: '#000000', autoHideMenuBar: true, webPreferences: PREFERENCES(),
  });
  win.removeMenu();
  win.once('ready-to-show', () => win.show());
  win.on('resize', () => { if (text.shown) text.place(); });
  stay(win.webContents);
  // Its own notes have a fixed form. Of anything else only the place is written down, because the text may hold what was said.
  win.webContents.on('console-message', (e) => {
    if (/^(voice ended|voice did not start|microphone|live): [\w -]{0,60}$/.test(e.message)) log(e.message);
    else if (e.level === 'error') log(`an error in the page, ${path.basename(e.sourceId || '')}:${e.lineNumber}`);
  });
  // A crash must never leave a black screen that looks like silence.
  win.webContents.on('render-process-gone', (_e, details) => { log(`the page stopped: ${details.reason}`); app.exit(1); });
  win.loadURL(`${ORIGIN}/scene.html`);
  return win;
}

app.whenReady().then(async () => {
  session.defaultSession.setSpellCheckerLanguages([]);   // Chromium would download a dictionary, unasked (C23)
  protocol.handle('loom', serve);
  // Only our own pages, and only the microphone.
  const fromScene = (url) => typeof url === 'string' && url.startsWith(ORIGIN);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, allow, details) => {
    const audioOnly = permission === 'media' && !(details.mediaTypes || []).includes('video');
    allow(audioOnly && fromScene(details.requestingUrl));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => permission === 'media' && fromScene(origin));
  if (process.platform === 'darwin') await systemPreferences.askForMediaAccess('microphone');
  powerSaveBlocker.start('prevent-display-sleep');

  core.on('*', (m) => toScene(m.type, m));
  core.on('gone', () => toScene('gone', {}));
  core.on('here', () => toScene('here', {}));
  const window = createWindow();
  apps = attach({ window, core, light, sound, ...(hour && atHour(Number(hour[1]))) });
  // From the first moment, so that no app is shown that did not run out of sight. A core that started again has to be told again.
  let listening = false;
  core.on('here', () => {
    (listening ? core.ask('check.ready') : serveChecks({ core, window })).catch(() => {});
    listening = true;
  });
  // The light comes at once. She speaks when the page and the core are both there.
  core.open();
}).catch((err) => { log(`did not start: ${fault(err)}`); app.exit(1); });
app.on('window-all-closed', () => app.quit());
app.on('quit', () => text.run?.kill());
