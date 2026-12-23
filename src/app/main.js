// LoomOS shell: one full-screen window that owns the display.
// Everything the user sees is in scene.html / scene.js. This file only provides
// the window, the microphone permission, and the way out.
const { app, BrowserWindow, protocol, net, session, powerSaveBlocker, systemPreferences } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ORIGIN = 'loom://shell';
const ROOT = __dirname;
const windowed = process.argv.includes('--windowed');

// Her opening line must play without a click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// A real origin (rather than file://) so the microphone and audio analysis work.
protocol.registerSchemesAsPrivileged([
  { scheme: 'loom', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function serve(request) {
  const url = new URL(request.url);
  const file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
  if (url.host !== 'shell' || !file.startsWith(ROOT + path.sep)) {
    return new Response('Not found', { status: 404 });
  }
  return net.fetch(pathToFileURL(file).toString());
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    kiosk: !windowed,
    frame: windowed,
    show: false,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.removeMenu();
  win.once('ready-to-show', () => win.show());

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control || !input.alt) return;
    // By letter and by position, so it works on AZERTY and QWERTY.
    if (input.key.toLowerCase() === 'q' || input.code === 'KeyQ') { event.preventDefault(); app.quit(); }
  });
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('console-message', (e) => console.log(`[scene] ${e.message}`));
  // A crash must never leave a black screen that looks like silence.
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error(`[shell] scene stopped: ${details.reason}`);
    app.exit(1);
  });

  win.loadURL(`${ORIGIN}/scene.html`);
}

app.whenReady().then(async () => {
  protocol.handle('loom', serve);

  // Only our own scene, and only the microphone.
  const fromScene = (url) => typeof url === 'string' && url.startsWith(ORIGIN);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, allow, details) => {
    const audioOnly = permission === 'media' && !(details.mediaTypes || []).includes('video');
    allow(audioOnly && fromScene(details.requestingUrl));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) =>
    permission === 'media' && fromScene(origin));

  if (process.platform === 'darwin') await systemPreferences.askForMediaAccess('microphone');
  powerSaveBlocker.start('prevent-display-sleep');
  createWindow();
});

app.on('window-all-closed', () => app.quit());
