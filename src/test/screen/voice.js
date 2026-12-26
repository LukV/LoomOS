'use strict';
// The whole way of the live voice without OpenAI: the real app and core, a real WebRTC connection, a tone for a voice.
//   xvfb-run -a npx electron test/screen/voice.js --windowed --no-sandbox
const { app, BrowserWindow, session } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { serve } = require('../../core/serve.js');
const { connect } = require('../../core/client.js');
const { Refused } = require('../../core/fail.js');
const C = require('../../core/character.js');
const FakeAI = require('../fake-ai.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-voice-'));
process.env.LOOMOS_SOCKET = path.join(dir, 'run/core.sock');
process.env.LOOMOS_KEY_FILE = path.join(dir, 'key');
app.setPath('userData', path.join(dir, 'electron'));
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
let peer, scene, never = false;
const js = (w, code) => w.webContents.executeJavaScript(code);
class AI extends FakeAI {
  async openVoice(r) { await super.openVoice(r); if (this.unknown === r.session.audio.output.voice.id) throw new Refused('bad-voice', 'x');
    const first = /Say exactly: "(.*?)" Then/.exec(r.session.input.at(-1)?.content[0].text)?.[1];
    return { sdp: await js(peer, `answer(${JSON.stringify(r.sdp)}, ${JSON.stringify({ opening: first, never })})`) }; }
}
const ai = new AI({ down: 'no-key' });
const options = { ai, talk: { silence: [1500, 2500], retry: 300, voiceTime: 4000 }, log: (l) => console.log(`[core] ${l}`) };

let failed = 0, passed = 0;
async function check(name, work) {
  try { await work(); passed++; console.log(`ok   ${name}`); } catch (err) { failed++; console.log(`FAIL ${name}\n     ${err.message.split('\n').slice(0, 12).join('\n     ')}`); }
}
async function until(test, what, ms = 8000) { for (const end = Date.now() + ms; Date.now() < end;) { const v = await test(); if (v) return v; await wait(40); } throw new Error(`never happened: ${what}`); }
const words = () => js(scene, `document.getElementById('words').classList.contains('shown') ? document.getElementById('words').textContent : ''`);
const got = () => js(peer, 'got');
const muted = () => js(scene, 'player.volume === 0');
const picture = async (name) => { if (process.env.PICTURES) fs.writeFileSync(path.join(process.env.PICTURES, `${name}.png`), (await scene.webContents.capturePage()).toPNG()); };

// The core is there before the window asks for it, and the microphone is replaced before the page loads.
const serving = serve({ dir: path.join(dir, 'world'), ...options });
const prepared = app.whenReady().then(() => session.defaultSession.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'fake-mic.js') }));
require('../../app/main.js');

async function main() {
  await prepared;
  peer = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await peer.loadFile(path.join(__dirname, 'peer.html'));
  let running = await serving;
  const me = await connect({}), seen = [];
  me.on('*', (m) => seen.push({ ...m, when: Date.now() }));
  const turns = () => seen.filter((m) => ['say', 'turn'].includes(m.type)).map((m) => m.text);
  await until(() => (scene = BrowserWindow.getAllWindows().find((w) => w !== peer)), 'a window');
  await until(() => js(scene, 'typeof live !== "undefined"').catch(() => false), 'the scene');

  await check('no key: she asks for it on the screen, and says nothing', async () => {
    await until(async () => (await words()).includes(C.STORED['no-key']), 'the question for the key');
    await until(() => js(scene, `document.querySelector('#words input')?.type === 'password'`), 'a hidden field');
    assert.deepEqual(turns(), []);
    await wait(5000); await picture('no-key');
  });
  await check('a key typed there: her voice is made once, then her first line, said by the voice and not before the line is open (C25)', async () => {
    await js(scene, `{ const i = document.querySelector('#words input'); i.value = 'sk-test-1234567890'; i.form.requestSubmit(); }`);
    ai.down = null;   // after it: the core tries again by itself too, and would take the field away
    await until(() => seen.find((m) => m.type === 'turn' && m.text === C.OPENING), 'her first line');
    assert.equal(ai.made.length, 1);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'world/voice.json'))).id, 'voice_made_1');
    assert.equal(turns().filter((t) => t === C.OPENING).length, 1);
    assert.equal(await words(), '');
  });
  await check('nobody answers: the first line of C16 is spoken by the voice, and the light moves with her sound', async () => {
    await until(async () => (await got()).some((m) => m.content?.includes(C.FIRST_QUESTION)), 'the line');
    await until(() => js(scene, 'light.her > 0.3'), 'light for her voice');
    assert.ok(await js(scene, 'light.you < 0.1'));
  });
  await check('they begin during that line: silent within a second, and no other line after it (K23)', async () => {
    const t = Date.now();
    await js(scene, 'fake.talk(true)');
    await until(muted, 'silence', 1500);
    console.log(`     stopped after ${Date.now() - t} ms`);
    assert.ok(Date.now() - t < 1000);
    await until(() => js(scene, 'light.you > 0.3'), 'light for their voice');
    await wait(300);
    await js(peer, `hear('I am '); hear('Noor.')`);
    await js(scene, 'fake.talk(false)');
    await wait(3200);
    assert.ok(!(await got()).some((m) => m.content?.includes(C.NO_RUSH)));
    assert.equal(turns().filter((x) => x === 'I am Noor.').length, 1);
    assert.equal(await muted(), false);
  });
  await check('a name is written down behind her, without a word to her about it', async () => {
    await js(peer, `hear('call me Noor')`);
    await until(() => running.core.world.names.you.name === 'Noor', 'the name');
    assert.equal(running.core.world.names.you.spelling, 'guess');
    assert.ok(!(await got()).some((m) => m.type === 'session.commentary.append'));
  });
  await check('tools: a delegation is carried out, without "one moment"', async () => {
    await js(peer, `hear('what do you know about me'); delegate('d1')`);
    await until(async () => (await got()).some((m) => m.delegation_id === 'd1' && m.content), 'the answer');
    assert.equal((await got()).find((m) => m.delegation_id === 'd1').content, '');
  });
  await check('"mm, right" while she talks does not stop her', async () => {
    js(peer, `say('This is a longer sentence that goes on for a while, so that there is time.')`);
    await wait(900); await js(peer, `hear('Mm, '); hear('right.')`); await wait(1000);
    assert.equal(await muted(), false);
    await until(() => turns().some((x) => x.endsWith('there is time.')), 'the whole sentence');
  });
  await check('a real interruption stops her within a second, also when the model goes on, and only what was heard is kept', async () => {
    await js(peer, 'window.deaf = true');
    js(peer, `say('Here is another long sentence, and it will be cut off by someone who has something to say, I think.')`);
    await wait(1200); const t = Date.now(); await js(peer, `hear('Yes, but '); hear('wait a second')`);
    await until(muted, 'silence', 1500);
    console.log(`     stopped after ${Date.now() - t} ms`);
    assert.ok(Date.now() - t < 1000);
    const cut = await until(() => seen.find((m) => m.cut), 'the cut sentence', 9000);
    assert.ok(cut.text.startsWith('Here is another') && !cut.text.includes('someone who'), cut.text);
    await until(async () => !(await muted()), 'her voice to be heard again');
    await js(peer, 'window.deaf = false');
  });
  await check('typed in the terminal: the voice only gets to know it', async () => {
    await me.ask('tell', { text: 'and this I type' });
    await until(async () => (await got()).some((m) => m.type === 'session.thinking.append' && m.content.includes('and this I type')), 'the note');
    assert.equal(await words(), '');
  });
  await check('typed on the screen: answered there', async () => {
    scene.webContents.focus();
    scene.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'h' }); scene.webContents.sendInputEvent({ type: 'char', keyCode: 'h' });
    await until(() => js(scene, `document.querySelector('#words input')?.value === 'h'`), 'a line to type on');
    await js(scene, `{ const i = document.querySelector('#words input'); i.value = 'hello you'; i.form.requestSubmit(); }`);
    await until(async () => (await words()).includes('You said: hello you'), 'the answer');
    await wait(700); await picture('typed');
  });
  await check('the connection falls away: back by itself, in the same conversation, without greeting again', async () => {
    const before = ai.voices.length;
    await js(peer, 'vanish()');
    await until(() => ai.voices.length > before, 'a new session', 15_000);
    await until(() => js(scene, 'live.on'), 'the voice');
    const { input } = ai.voices.at(-1).session;
    assert.ok(input.some((i) => i.content[0].text.includes('call me Noor')));
    assert.ok(!input.some((i) => /Speak first/.test(i.content[0].text)));
    assert.equal(ai.made.length, 1);
  });
  await check('no internet: she says so once, on the screen, and comes back when it is there (C26)', async () => {
    ai.down = 'unreachable'; seen.length = 0;
    await js(peer, 'vanish()');
    await until(async () => (await words()).includes(C.STORED.lost), 'the stored line', 15_000);
    await wait(1200); await picture('lost');
    assert.equal(seen.filter((m) => m.type === 'trouble' && m.text).length, 1);
    ai.down = null;
    await until(() => js(scene, 'live.on'), 'the voice', 15_000);
    assert.equal(await words(), '');
  });
  await check('light and sound for the frame: shape, freeze, release', async () => {
    scene.webContents.send('light', 'shape', { form: 'circle', size: 0.8, warmth: 0.5, seconds: 1 });
    await wait(1500); scene.webContents.send('light', 'freeze', {}); await wait(150);
    const a = await js(scene, '[light.curl.v, light.t]'); await wait(300); assert.deepEqual(await js(scene, '[light.curl.v, light.t]'), a);
    scene.webContents.send('light', 'release', {});
    await until(() => js(scene, 'light.curl.v === 0'), 'the line');
    scene.webContents.send('sound', 'play', { tone: 'bell', volume: 0.5 }); scene.webContents.send('sound', 'silence', {});
  });
  await check('the text view shows the same conversation and takes commands (L11, L2)', async () => {
    const press = (w) => { for (const type of ['keyDown', 'keyUp']) w.sendInputEvent({ type, keyCode: 'T', modifiers: ['control', 'alt'] }); };
    press(scene.webContents);
    const view = await until(() => scene.contentView.children.find((v) => v.webContents?.getURL().endsWith('view.html')), 'the view');
    const text = () => view.webContents.executeJavaScript(`document.getElementById('log').textContent`);
    const put = (s) => view.webContents.executeJavaScript(`{ line.value = ${JSON.stringify(s)}; document.querySelector('form').requestSubmit(); }`);
    await until(async () => (await text()).includes('call me Noor'), 'the conversation so far');
    await put('know');
    await until(async () => (await text()).includes('names.json'), 'the list of files');
    await put('key');
    await until(() => view.webContents.executeJavaScript(`line.type === 'password'`), 'a hidden line');
    await put('sk-SECRET-42424242');
    await until(() => view.webContents.executeJavaScript(`line.type === 'text'`), 'an ordinary line');
    assert.ok(!(await text()).includes('SECRET'));
    if (process.env.PICTURES) fs.writeFileSync(path.join(process.env.PICTURES, 'text.png'), (await view.webContents.capturePage()).toPNG());
    press(view.webContents);
    await until(() => !scene.contentView.children.includes(view), 'the light again');
  });
  await check('the voice in the world does not work here: made again once, and she is told to say so (W22)', async () => {
    ai.unknown = 'voice_made_1';
    await js(peer, 'vanish()');
    await until(() => running.core.world.voice.id === 'voice_made_2', 'another voice', 15_000);
    await until(() => js(scene, 'live.on'), 'the voice');
    assert.ok(JSON.stringify(ai.voices.at(-1).session.input).includes('may sound different'));
  });
  await check('nobody there for a long time: the microphone stops going out, and a voice brings her back', async () => {
    await js(scene, 'lastVoice = -1e9');
    await until(() => !running.core.voice, 'the end of the session');
    await wait(600); assert.equal(await js(scene, 'live.on'), false);
    await js(scene, 'fake.talk(true)'); await until(() => js(scene, 'live.on'), 'the voice'); await js(scene, 'fake.talk(false)');
  });
  await check('the core stops and starts again: greeted by name', async () => {
    await wait(300); await running.stop();
    running = await serve({ dir: path.join(dir, 'world'), ...options });
    assert.ok(running);
    await until(() => ai.voices.at(-1).session.input.at(-1)?.content[0].text.includes('Hello, Noor.'), 'the greeting', 15_000);
    await until(() => running.core.talk.opened, 'the greeting said');
  });
  await check('microphone refused: she says so on the screen, greets in text and can be typed to', async () => {
    await running.core.leave();
    await js(scene, `sessionStorage.refuse = '1'`);
    scene.webContents.reload();
    await until(async () => (await words().catch(() => '')).includes("can't hear you"), 'the message', 15_000);
    await until(async () => (await words()).includes('Hello, Noor.'), 'the greeting', 15_000);
    await wait(4500); await picture("no-microphone");
  });
  await check('a session that never starts: her first line comes in text after all', async () => {
    await running.core.leave(); never = true;
    await js(scene, `sessionStorage.refuse = '0'`);
    scene.webContents.reload();
    await until(async () => (await words().catch(() => '')).includes('Hello, Noor.'), 'the greeting', 25_000);
  });
  console.log(`${passed} passed, ${failed} failed`);
  await running.stop();
  fs.rmSync(dir, { recursive: true, force: true });
  app.exit(failed ? 1 : 0);
}
main().catch((err) => { console.log(err.stack); app.exit(1); });
