// The listening test: one window, and the only place that talks to OpenAI over HTTP.
// The API key comes from the window, is used for the request, and is never stored or logged.
const { app, BrowserWindow, clipboard, ipcMain, session, systemPreferences } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { VOICE, OPENING, FIRST_QUESTION, NO_RUSH, CHARACTER } = require('./character.js');

const API = 'https://api.openai.com/v1';
const PAGE = pathToFileURL(path.join(__dirname, 'index.html')).href;
const MODELS = ['gpt-live-1.2', 'gpt-live-1.1'];
const voicesFile = () => path.join(app.getPath('userData'), 'voices.json');

function savedVoices() {
  try { return JSON.parse(fs.readFileSync(voicesFile(), 'utf8')); } catch { return []; }
}

function saveVoices(voices) {
  fs.writeFileSync(voicesFile(), JSON.stringify(voices, null, 2));
  return voices;
}

async function post(key, route, body) {
  const response = await fetch(API + route, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  const text = await response.text();
  let data = {};
  try { data = JSON.parse(text); } catch { /* reported below */ }
  if (!response.ok) throw new Error(`OpenAI answered ${response.status}: ${data.error?.message || text.slice(0, 300)}`);
  return data;
}

function sessionFor({ model, voice }) {
  if (!MODELS.includes(model)) throw new Error('Unknown model');
  const made = savedVoices().find((v) => v.id === voice);
  return {
    model,
    // OpenAI advises repeating the voice description here.
    instructions: made ? `${CHARACTER}\n\nHow you sound: ${made.prompt}` : CHARACTER,
    audio: { output: { voice: made ? { id: made.id } : 'marin' } },
    input: [{
      type: 'message', role: 'developer',
      content: [{ type: 'input_text', text: `Speak first. Say exactly: "${OPENING}" Then stop and listen.` }],
    }],
    // 800 ms is the most OpenAI accepts. The window answers a delegation at once, which cancels the spoken "one moment".
    delegation: { type: 'client', acknowledgement_delay_ms: 800 },
    ...(model === 'gpt-live-1.2' && { speech_eagerness: 'low' }),
    store: false,
  };
}

// Errors go back as values, so the window shows OpenAI's own words.
function handle(name, work) {
  ipcMain.handle(name, async (event, ...args) => {
    if (event.senderFrame?.url !== PAGE) return { error: 'Not allowed' };
    try { return { ok: await work(...args) }; } catch (err) { return { error: err.message }; }
  });
}

handle('start', () => ({ voices: savedVoices(), description: VOICE, firstQuestion: FIRST_QUESTION, noRush: NO_RUSH, models: MODELS }));

handle('make-voice', async (key, prompt) => {
  const voices = savedVoices();
  const made = await post(key, '/audio/voices', { type: 'prompt', name: `loom-${voices.length + 1}`, prompt, model: 'auto' });
  return saveVoices([...voices, { id: made.id, name: made.name, prompt }]);
});

// What you thought of a voice, kept beside it.
handle('judge', (id, { note, favourite }) => saveVoices(savedVoices().map((v) => (
  v.id === id ? { ...v, note: String(note), favourite: Boolean(favourite) } : v))));

handle('copy', (id, model) => {
  const voice = savedVoices().find((v) => v.id === id);
  clipboard.writeText(JSON.stringify({ ...voice, model }, null, 2));
  return voice.name;
});

handle('meet', async (key, choice, sdp) => {
  const made = await post(key, '/live/sessions', { session: sessionFor(choice), transport: { type: 'webrtc', sdp } });
  return made.transport.sdp;
});

app.whenReady().then(async () => {
  const mine = (url) => typeof url === 'string' && url.startsWith('file://');
  session.defaultSession.setPermissionRequestHandler((_wc, permission, allow, details) => {
    allow(permission === 'media' && !(details.mediaTypes || []).includes('video') && mine(details.requestingUrl));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => permission === 'media' && mine(origin));
  if (process.platform === 'darwin') await systemPreferences.askForMediaAccess('microphone');

  const win = new BrowserWindow({
    width: 980, height: 860, backgroundColor: '#0d0b0a', autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
    },
  });
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadURL(PAGE);
});

app.on('window-all-closed', () => app.quit());
