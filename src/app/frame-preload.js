// The only thing an app can see of LoomOS: `loom.ask` and `loom.on`.
// It also keeps large and endless messages out of the main process. frame.js checks every request again.
const { contextBridge, ipcRenderer, webFrame } = require('electron');

// Runs in the page before its own code, and in every frame the app makes inside it.
contextBridge.executeInMainWorld({ func: () => {
  // WebRTC looks up the names of its servers whatever the network settings are, and a name can carry a message out.
  for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection']) delete globalThis[name];
  // Nobody reads these, and each call is work for the main process.
  const nothing = () => {};
  for (const name of Object.keys(console)) if (typeof console[name] === 'function') console[name] = nothing;
  for (const name of ['open', 'alert', 'confirm', 'prompt', 'print', 'stop', 'moveTo', 'resizeTo', 'focus', 'blur']) globalThis[name] = () => null;
} });

const EVENTS = ['start', 'pause', 'resume', 'stop'];
const DATA_BYTES = 256 * 1024;
const FORWARDED = 250; // a second. Twice the allowed rate, so frame.js sees a flood without drowning in it.

const handlers = Object.fromEntries(EVENTS.map((name) => [name, []]));
const DOCUMENTS = 1024 * 1024; // bytes a second that may be saved. Every byte passes through the main process and the core.
let bytes = 2 * DOCUMENTS, weighed = performance.now();
let tokens = FORWARDED, filled = performance.now();
let reports = 20; // errors that are still worth telling

function forwards() {
  const now = performance.now();
  tokens = Math.min(FORWARDED, tokens + (now - filled) / 1000 * FORWARDED);
  filled = now;
  if (tokens < 1) return false;
  tokens -= 1;
  return true;
}
function problem(text) {
  if (reports-- > 0) ipcRenderer.send('loom:problem', String(text).slice(0, 300));
}

// Requests other than data carry a few numbers and short words. Nothing else crosses.
function small(values) {
  if (values === undefined || values === null) return {};
  if (typeof values !== 'object') throw new Error('The second argument must be an object.');
  return Object.fromEntries(Object.entries(values).slice(0, 8).filter(([key, value]) =>
    key.length <= 40 && (typeof value === 'number' || (typeof value === 'string' && value.length <= 40))));
}
function document(value) {
  const text = JSON.stringify(value);
  if (text === undefined) throw new Error('data.set needs a JSON document.');
  const size = text.length > DATA_BYTES ? Infinity : new TextEncoder().encode(text).length;
  if (size > DATA_BYTES) throw new Error('The document is larger than 256 KB.');
  const now = performance.now();
  bytes = Math.min(2 * DOCUMENTS, bytes + (now - weighed) / 1000 * DOCUMENTS);
  weighed = now;
  if (bytes < size) throw new Error('Too much to keep at once. Try again in a second.');
  bytes -= size;
  return text;
}

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('loom', {
    async ask(request, values) {
      if (!forwards()) throw new Error('Too many requests.');
      const name = String(request).slice(0, 40);
      const answer = await ipcRenderer.invoke('loom:ask', name, name === 'data.set' ? document(values) : small(values));
      if (answer.error) throw new Error(answer.error);
      return answer.value;
    },
    on(event, handler) {
      if (!EVENTS.includes(event)) throw new Error(`There is no event "${String(event).slice(0, 40)}".`);
      if (typeof handler !== 'function') throw new Error('loom.on needs a function.');
      handlers[event].push(handler);
    },
  });
  // Only the page's own world hears its errors. What it can do with this is tell errors that are not there.
  contextBridge.executeInMainWorld({ args: [problem], func: (tell) => {
    addEventListener('error', (e) => tell(String(e.message)));
    addEventListener('unhandledrejection', (e) => tell(`A promise failed: ${e.reason?.message}`));
  } });

  // Colour and type of the look. As a user style, so the app's own style wins (A15, A32).
  let style;
  const dress = (css) => { if (style) webFrame.removeInsertedCSS(style); style = webFrame.insertCSS(css, { cssOrigin: 'user' }); };
  const first = process.argv.find((arg) => arg.startsWith('--loom-style='));
  if (first) dress(decodeURIComponent(first.slice(13)));
  ipcRenderer.on('loom:style', (_e, css) => dress(css));
  // The first holds the rarer letters, the second the ordinary ones.
  ipcRenderer.on('loom:fonts', (_e, [rare, plain]) => {
    globalThis.document.fonts.add(new FontFace('Jost', rare, { unicodeRange: 'U+100-2AF, U+1E00-1EFF, U+2020, U+20BD' }));
    globalThis.document.fonts.add(new FontFace('Jost', plain, { unicodeRange: 'U+0-FF, U+131, U+152-153, U+2C6-2DC, U+300-308, U+2013-201F, U+2022-2215' }));
  });

  ipcRenderer.on('loom:there', () => ipcRenderer.send('loom:here'));
  ipcRenderer.on('loom:event', (_e, event) => {
    // It fades while it saves, as her light uncurls. frame.js takes it away in any case.
    if (event === 'stop') webFrame.insertCSS('html{opacity:0!important;transition:opacity .35s!important}');
    for (const handler of handlers[event]) {
      try { handler(); } catch (error) { problem(`${event}: ${error && error.message}`); }
    }
  });
}
