'use strict';
// Goes through the first release candidate as a person would, and checks each step from outside. Started by run.sh.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const run = require('node:util').promisify(require('node:child_process').execFile);
const { spawn } = require('node:child_process');
const { connect } = require('../../core/client.js');

const { WORK, OUT, KIND, HOUR } = process.env, voice = KIND === 'voice';
process.env.PEER = path.join(WORK, 'peer.sock');
const ask = require('./ask.js');
const began = Number(fs.readFileSync(path.join(OUT, 'began'), 'utf8')) * 1000;
fs.writeFileSync(path.join(OUT, 'said.txt'), '');
const note = (who, text) => { const line = `${((Date.now() - began) / 1000).toFixed(1).padStart(6)}  ${who.padEnd(6)} ${text}`; console.log(line); fs.appendFileSync(path.join(OUT, 'said.txt'), `${line}\n`); };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function until(test, what, ms = 15_000) { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) { const v = await test(); if (v) return v; } throw new Error(`never happened: ${what}`); }
const hand = (...what) => run('python3', ['-I', path.join(__dirname, '../frame/hand.py'), ...what.map(String)]);
const key = (...names) => hand('key', ...names);
const picture = (name) => run('import', ['-window', 'root', path.join(OUT, 'pictures', `${name}.png`)]);
let good = 0;
const ok = (what) => { good++; note('ok', what); };

// One computer: a home of its own, with its own core and world.
let me, seen, layer, home;
async function computer(name, { withKey = true } = {}) {
  home = path.join(WORK, name);
  fs.mkdirSync(path.join(home, 'run'), { recursive: true, mode: 0o700 });
  Object.assign(process.env, { HOME: home, XDG_RUNTIME_DIR: path.join(home, 'run'), XDG_CONFIG_HOME: path.join(home, '.config'), XDG_STATE_HOME: path.join(home, '.local/state') });
  if (voice) process.env.LOOMOS_AI = path.join(__dirname, 'ai.js');
  if (withKey) { fs.mkdirSync(path.join(home, '.config/loomos'), { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(home, '.config/loomos/key'), KEY, { mode: 0o600 }); }
}
const KEY = process.env.TRY_KEY || 'sk-made-up-for-a-test';
const log = fs.openSync(path.join(OUT, 'log.txt'), 'w');
async function start() {
  // Electron itself starts the core here, as on a Mac. The installed LoomOS has a launcher that does it.
  layer = spawn(path.join(__dirname, '../../node_modules/electron/dist/electron'), [path.join(__dirname, voice ? 'app.js' : '../../app/main.js'), `--hour=${HOUR}`], { stdio: ['ignore', log, log], env: { ...process.env, TRY_KEY: undefined } });
  layer.over = new Promise((done) => layer.on('exit', (code) => done(code)));
  me = await until(() => connect({}).catch(() => null), 'the core', 20_000);
  seen = [];
  me.on('*', (m) => {
    seen.push(m);
    if (m.type === 'say') note('she', m.text); else if (m.type === 'turn') note(m.who === 'you' ? 'person' : 'she', m.text);
    else if (['app.opened', 'app.closed', 'made', 'put-back', 'trouble', 'world'].includes(m.type)) note('', `[${m.type}${m.app ? ` ${m.app}` : ''}${m.version ? ` ${m.version}` : ''}${m.why ? `, ${m.why}` : ''}${m.code ? `, ${m.code}` : ''}${m.state ? `, ${m.state}` : ''}]`);
  });
  for (const t of me.welcome.turns) { seen.push({ type: 'turn', ...t }); note(t.who === 'you' ? 'person' : 'she', t.text); }
}
const hers = () => seen.filter((m) => m.type === 'say' || m.type === 'turn' && m.who === 'her').map((m) => m.text);
const status = () => me.ask('status');
const greeted = async (line) => { await until(() => hers().includes(line), `"${line}"`, 40_000); ok(`greeted with "${line}"`); await wait(3500); };

// Said by the made-up microphone, or typed on the screen. Gives what she answered.
let said = 0;
// `her`: what the live voice answers by itself. Without it she hands the work to the core.
async function say(text, { answer = true, read = 3500, her = null } = {}) {
  const before = hers().length, from = seen.length;
  if (voice) {
    await ask('scene', 'fake.talk(true)');
    const parts = text.match(/\S+\s*/g);
    for (const w of parts) { await ask('peer', `hear(${JSON.stringify(w)})`); await wait(260); }
    await ask('scene', 'fake.talk(false)');
    await ask('peer', her ? `say(${JSON.stringify(her)})` : `delegate('d${++said}')`);
  } else { await hand('type', text); await wait(300); await key('Return'); }
  if (!answer) return '';
  // What appears or goes on the screen is an answer too: then she may say nothing.
  await until(() => hers().length > before || seen.slice(from).some((m) => ['icons', 'app.opened', 'app.closed'].includes(m.type)), `an answer to "${text}"`, 60_000);
  await wait(1200);
  await wait(read);
  return hers().slice(before).join(' ');
}
const open = async (app, version) => until(async () => { const o = (await status()).open; return o?.app === app && (!version || o.version === version); }, `${app} open`, 90_000);
const nothingOpen = () => until(async () => !(await status()).open, 'nothing open');
const world = () => { const at = path.join(home, 'world'), out = {}; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out[path.relative(at, p)] = fs.readFileSync(p, 'utf8'); } }; walk(at); return out; };
const app = async () => (await me.ask('apps')).icons.find((i) => i.kind === 'made')?.app;
// The text view is a page of the window. What is typed there goes to the terminal program.
const text = async (line, ms = 700) => { await hand('type', line); await wait(200); await key('Return'); await wait(ms); };
const TEXT = 'Control_L+Alt_L+t', LEAVE = 'Control_L+Alt_L+q';

async function meet() {
  await computer('first', { withKey: voice });
  await start();
  if (!voice) {
    await until(() => seen.some((m) => m.type === 'trouble') || hers().length, 'the question for the key', 30_000);
    await wait(5000); await picture('key'); await text(KEY); ok('the key is typed on the screen');
  }
  await greeted("Hello. I'm new here.");
  await picture('first-line');
  if (voice) {
    await say('Call me Noor.', { her: "Noor. I don't have a name yet, myself." }); await say('I think you are Fenna.', { her: 'Fenna. Yes. That sounds like someone.' });
  } else {
    await say("I'm Noor.");
    // She may bring a name of her own, or turn this one down once (C12). Then it is insisted on.
    await say('I would like to call you Fenna.');
    if (!JSON.parse(world()['names.json']).her.name) await say('Yes, really. You are Fenna to me.');
  }
  const names = () => JSON.parse(world()['names.json']);
  await until(() => names().you.name === 'Noor' && names().her.name === 'Fenna', 'both names on disk', 20_000).catch(() => { throw new Error(`names: ${JSON.stringify(names())}`); });
  ok('both names are kept');

  await say("I've been rushing all day.", { her: 'All that hurry. I want to make you something to breathe with. May I?' });
  if (!voice && !seen.some((m) => m.type === 'offer')) await say('My breath is all over the place. Is there something for that?');
  if (!voice) await until(() => seen.some((m) => m.type === 'offer'), 'an offer', 5000).then(() => ok(`she offers it because of "${seen.find((m) => m.type === 'offer').because}"`));
  const from = Date.now();
  await say(voice ? 'Make it, please.' : 'Yes, please make that.', { read: 0 });
  await until(app, 'an app', 90_000); await open(await app(), 1);
  ok(`the app is on the screen ${((Date.now() - from) / 1000).toFixed(1)} s after the yes was begun`);
  await wait(9000); await picture('app-1'); await wait(9000);
}
async function change() {
  const id = await app();
  await say(voice ? "It's too fast." : "It's too fast for me.", { read: 0 });
  await open(id, 2); ok('a slower version took its place'); await wait(9000); await picture('app-2'); await wait(9000);
  await say('Put it back.', { read: 1000 });
  await open(id, 1); ok('the first version is back'); await wait(8000);
  const before = hers().length;
  await hand('click', 1240, 40); await nothingOpen(); ok('closed with the close icon');
  const asked = await until(() => hers().length > before && hers().slice(before).join(' '), 'her question whether to keep it', 40_000);
  if (voice) assert.equal(asked, 'Shall I keep this?'); else assert.match(asked, /\?/);
  ok(`after the first close she asks: "${asked}"`); await wait(4500);
}
async function icons() {
  const id = await app();
  await say('Show me my apps.', { read: 1500 });
  await until(() => seen.some((m) => m.type === 'icons' && m.show), 'icons'); ok('the icons are there'); await wait(2500); await picture('icons');
  await key('Return'); await open('us'); ok('Us is open'); await wait(3500); await picture('us');
  await key('Page_Down'); await wait(2500); await picture('us-below'); await wait(1000);
  await key('Escape'); await nothingOpen(); ok('closed with Escape'); await wait(3000);
  const before = hers().length;
  await key('Tab'); await wait(1800); await key('End'); await wait(900); await key('Return');
  await until(() => hers().length > before, 'her question', 40_000); ok('the plus starts a conversation'); await wait(4500);
  await key('Tab'); await wait(1500); await key('Right'); await wait(700); await key('Return'); await open(id); ok('opened from its icon'); await wait(9000);
  await key('Escape'); await nothingOpen(); await wait(4000);
}
async function leave() {
  await key(LEAVE);
  const code = await Promise.race([layer.over, wait(6000).then(() => 'no end')]);
  assert.equal(code, 0); ok('left with a key, and it ended with 0'); await wait(1500);
}
async function move() {
  const file = path.join(WORK, 'her.loom');
  await key(TEXT); await wait(3000); await picture('text');
  await text('know', 2500);
  await text(`pack ${file}`); await text('a long enough phrase'); await text('a long enough phrase', 0);
  await until(() => fs.existsSync(file), 'the file', 30_000); await wait(3500); await picture('packed');
  const before = world();
  await text('yes', 2500);
  assert.equal((await status()).world, 'asleep'); ok('packed, and this world sleeps');
  await key(TEXT); await wait(4000); await picture('asleep');
  await leave(); await me.ask('stop').catch(() => {});

  await computer('second', { withKey: voice }); await start();
  if (voice) await greeted("Hello. I'm new here."); else { await until(() => seen.some((m) => m.type === 'trouble') || me.welcome.status.trouble, 'the question for the key', 30_000); await wait(3000); await key('Escape'); }
  ok('another computer, where nobody was met yet');
  await key(TEXT); await wait(2500);
  await text(`unpack ${file}`); await text('a long enough phrase', 0);
  if (!voice) { await until(() => seen.some((m) => m.type === 'world'), 'her world', 30_000); await wait(1500); await text('key'); await text(KEY); }
  await until(() => JSON.parse(world()['names.json'] || '{}').you?.name === 'Noor', 'the names');
  const now = world();
  for (const f of Object.keys(before)) if (f !== 'voice.json' || !voice) assert.equal(now[f], before[f], `${f} changed on the way`);
  ok(`${Object.keys(before).length} files are the same as before`);
  await wait(1500); await picture('unpacked');
  await key(TEXT);
  await greeted('Hello, Noor.');
  await key('Tab'); await wait(2500); await picture('icons-there');
  await key('Right'); await key('Return'); await open(await app()); ok('her app is there and opens'); await wait(12_000);
  await key('Escape'); await nothingOpen(); await wait(3000);
  await leave(); await me.ask('stop').catch(() => {});
}
(async () => {
  await meet(); await change(); await icons(); await leave();
  await start(); await greeted('Hello, Noor.'); await picture('greeted');
  await move();
  note('', `${good} steps good`);
})().catch(async (err) => { note('FAIL', err.stack); await picture('failed').catch(() => {}); layer?.kill(); await me?.ask('stop').catch(() => {}); process.exitCode = 1; }).finally(() => { me?.close(); setTimeout(() => process.exit(), 1000).unref(); });
