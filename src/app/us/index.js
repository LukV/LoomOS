'use strict';
// The one app that is always there (A36 to A40), as a view of its own: what she keeps, how she is, and this computer.
//   const view = openUs({ core, bounds, onClose })
// `core` is a client from core/client.js. The caller adds the view to a window, draws the close icon over its top right corner,
// and closes it with view.webContents.close(). `onClose` is called when the person presses Escape in it.
// `hour` is only for pictures: the light of that hour instead of now.
const path = require('node:path');
const { WebContentsView, session } = require('electron');
const { pathToFileURL } = require('node:url');

const HERE = pathToFileURL(__dirname + path.sep).href;
const FONTS = pathToFileURL(path.join(__dirname, '../fonts') + path.sep).href;
const PAGE = `${HERE}us.html`;
const ROOM = pathToFileURL(path.join(__dirname, '../room.js')).href;
const CHANGES = ['forgotten', 'names', 'made', 'put-back', 'app.closed', 'key.changed', 'voice.changed', 'trouble', 'back', 'world'];

function openUs({ core, bounds, onClose = () => {}, hour = null }) {
  const own = session.fromPartition('loomos-us');     // in memory: nothing is kept outside the world
  own.setSpellCheckerLanguages([]);
  own.setPermissionRequestHandler((_wc, _what, allow) => allow(false));
  own.setPermissionCheckHandler(() => false);
  own.webRequest.onBeforeRequest(({ url }, go) => go({ cancel: !url.startsWith(HERE) && !url.startsWith(FONTS) && url !== ROOM }));

  const view = new WebContentsView({ webPreferences: {
    preload: path.join(__dirname, 'preload.js'), session: own, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, webviewTag: false,
  } });
  const page = view.webContents;
  view.setBackgroundColor('#00000000');                // her light shows through at the bottom
  if (bounds) view.setBounds(bounds);
  page.on('will-navigate', (e) => e.preventDefault());
  page.setWindowOpenHandler(() => ({ action: 'deny' }));

  // Everything the page can ask for. It gets answers and never the core itself.
  let asked = null;
  const ANSWERS = {
    know: () => core.ask('know'),
    file: ({ path: file }) => core.ask('file', { path: String(file) }),
    look: async () => ({ look: (await core.ask('look')).look, hour }),
    computer: async () => { const s = await core.ask('status'); return { internet: s.system.internet, network: s.system.network, stick: s.system.stick, key: s.key, trouble: s.trouble }; },
    forget: async ({ what }) => { const r = await core.ask('forget', { what: String(what) }); asked = String(what); return { text: r.text }; },
    // Only after the question was shown for the same thing (A40).
    'forget.sure': async ({ what }) => {
      if (asked !== what) throw new Error('Not asked yet.');
      asked = null;
      return { remains: (await core.ask('forget', { what, sure: true })).remains };
    },
    key: async ({ key }) => { await core.ask('key', { key: String(key) }); return {}; },
    close: async () => { onClose(); return {}; },
  };
  page.ipc.handle('us', async (event, type, more) => {
    if (event.senderFrame !== page.mainFrame || !Object.hasOwn(ANSWERS, type)) return { error: 'I do not know that.' };
    try { return await ANSWERS[type](more || {}); } catch (err) { return { error: err.message }; }
  });

  const changed = (m) => { if (CHANGES.includes(m.type) && !page.isDestroyed()) page.send('us.changed', m.type); };
  core.on('*', changed);
  page.once('destroyed', () => core.off('*', changed));
  page.loadURL(PAGE);
  return view;
}

module.exports = { openUs };
