'use strict';
// A bare graphical layer for the checks: a window, the sealed frame and the answers to `check`. No light, no icons.
//   LOOMOS_SOCKET=... xvfb-run -a node_modules/.bin/electron test/checks/screen.js
// Writes what happens on the screen as JSON lines, so that a test can see it.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { connect } = require('../../core/client.js');
const { openApp } = require('../../app/frame.js');
const { serveChecks } = require('../../app/check.js');

const tell = (what, more = {}) => process.stdout.write(`${JSON.stringify({ what, at: Date.now(), ...more })}\n`);
process.stdout.on('error', () => app.exit(0));      // the test that started it has gone
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  const window = new BrowserWindow({ width: 1000, height: 700, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
  await window.loadURL('data:text/html,<body>');
  window.webContents.focus();
  const core = await connect({ can: ['apps'] });
  await serveChecks({ core, window });
  let frame = null, open = null;
  core.on('app.opened', async (m) => {
    if (m.app === 'us') return;
    open = m.app;
    const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-shown-')), m.app);
    fs.mkdirSync(folder);
    const { html } = await core.ask('app.page', { app: m.app, version: m.version });
    fs.writeFileSync(path.join(folder, 'index.html'), html);
    fs.writeFileSync(path.join(folder, 'app.json'), JSON.stringify({ id: m.app, needs: m.needs }));
    let first = true;
    const mine = frame = openApp({
      folder, window,
      store: { get: async (id) => (await core.ask('data.get', { app: id })).data, set: (id, data) => core.ask('data.set', { app: id, data }).then(() => {}) },
      light: { shape: (v) => { if (first) { first = false; tell('light', { app: m.app, version: m.version }); } void v; }, freeze() {}, release() {} },
      sound: { play() {}, silence() {} },
      onEnd: () => fs.rmSync(path.dirname(folder), { recursive: true, force: true }),
    });
    await mine.ready;
    mine.start();
  });
  core.on('app.closed', () => { frame?.stop(); frame = open = null; });
  core.on('app.paused', () => frame?.pause());
  core.on('app.resumed', () => frame?.resume());
  setInterval(() => { if (window.webContents.isFocused() !== window.focusedBefore) { window.focusedBefore = window.webContents.isFocused(); tell('focus', { shell: window.focusedBefore }); } }, 20);
  core.on('gone', () => app.exit(0));
  tell('ready');
});
