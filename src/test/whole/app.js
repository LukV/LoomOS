'use strict';
// The real graphical layer, with two things beside it: a microphone that can be told to speak, and the other end of the line.
// The driver tells both what to do over a socket: { page: 'scene' or 'peer', code }.
const { app, BrowserWindow, session } = require('electron');
const http = require('node:http');
const path = require('node:path');

let peer;
// The peer of the voice tests only makes a sound for a line it has to read. Here it also says what the core gives it to say.
const SAYS = `{
  const NEWS = [[/Version \\d+ of/, 'Slower now. Is this closer?'], [/The app is made/, 'There it is. It breathes with you.'], [/touched the plus/, 'What would you like more of?']];
  const before = take;
  take = (m) => {
    before(m);
    const text = m.content || '';
    if (m.type === 'session.commentary.append' && text) setTimeout(() => say(text), 300);
    const news = text.startsWith('(LoomOS)') && NEWS.find(([what]) => what.test(text));
    if (news) setTimeout(() => say(news[1]), 300);
  };
} 0`;
const pages = { peer: () => peer, scene: () => BrowserWindow.getAllWindows().find((w) => w !== peer) };
app.whenReady().then(async () => {
  session.defaultSession.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, '../screen/fake-mic.js') });
  peer = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await peer.loadFile(path.join(__dirname, '../screen/peer.html'));
  await peer.webContents.executeJavaScript(SAYS);
}).catch(() => app.exit(1));
http.createServer(async (req, res) => {
  let body = '';
  for await (const part of req) body += part;
  const { page, code } = JSON.parse(body);
  try { res.end(JSON.stringify({ value: await pages[page]().webContents.executeJavaScript(code) })); } catch (err) { res.end(JSON.stringify({ error: String(err) })); }
}).listen(process.env.PEER);
app.on('window-all-closed', () => {});
// The window of the peer must not keep LoomOS from leaving.
app.on('will-quit', () => require('node:fs').rmSync(process.env.PEER, { force: true }));
require('../../app/main.js');
