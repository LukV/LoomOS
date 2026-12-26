'use strict';
// A day of use pressed together: talking, typing, apps made, changed, put back, opened, closed and forgotten, icons, Us and the text view.
const fs = require('node:fs');
const path = require('node:path');
const run = require('node:util').promisify(require('node:child_process').execFile);
const { spawn } = require('node:child_process');
const { connect } = require('../../core/client.js');
const { WORK, OUT, MINUTES } = process.env, KEEP = 12;
process.env.PEER = path.join(WORK, 'peer.sock');
const ask = require('../whole/ask.js');
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const key = (...names) => run('python3', ['-I', path.join(__dirname, '../frame/hand.py'), 'key', ...names]);
const began = Date.now(), counts = {}, slow = [];
const count = (what) => { counts[what] = (counts[what] || 0) + 1; };
const log = fs.openSync(path.join(OUT, 'log.txt'), 'w');
const note = (text) => { const l = `${((Date.now() - began) / 60000).toFixed(1).padStart(6)}  ${text}`; console.log(l); fs.appendFileSync(path.join(OUT, 'done.txt'), `${l}\n`); };
async function until(test, what, ms = 20_000) { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) { const v = await test(); if (v) return v; } throw new Error(`never happened: ${what}`); }

const lately = [];
let me, hers = 0, said = 0;
async function say(text, voice) {
  const before = hers, at = Date.now();
  if (voice) {
    await ask('scene', 'fake.talk(true)');
    for (const w of text.match(/\S+\s*/g)) { await ask('peer', `hear(${JSON.stringify(w)})`); await wait(200); }
    await ask('scene', 'fake.talk(false)');
    await ask('peer', `delegate('d${++said}'); got.length = 0`);
  } else await me.ask('tell', { text });
  await until(() => hers > before, `an answer to "${text}"`, 30_000);
  count(voice ? 'spoken' : 'typed'); slow.push(Date.now() - at);
  await wait(300);
}
const status = () => me.ask('status');
const made = async () => (await me.ask('apps')).icons.filter((i) => i.kind === 'made').map((i) => i.app);
const closed = () => until(async () => !(await status()).open, 'nothing open');
const live = async () => (await status()).voice;

async function round(n) {
  const voice = n % 2 === 0 && await live();
  await say(`Something ordinary, number ${n}.`, voice);
  await say(`And another thing about today, ${n}.`, voice);
  if (n % 3 === 0) {
    await say("I've been rushing all day.", voice);
    const had = await made();
    await say('Make it, please.', voice);
    await until(async () => (await made()).length > had.length, 'a new app', 40_000); count('made');
    await until(async () => (await status()).open, 'it opens');
  } else { const all = await made(); if (all.length) { await me.ask('app.open', { app: all[n % all.length] }); count('opened'); } }
  const { open } = await status();
  if (open) {
    await wait(3000);
    if (n % 3 === 1) {
      await me.ask('app.change', { app: open.app, asked: "It's too fast." });
      await until(async () => { const o = (await status()).open; return o?.version > open.version && !(await status()).making; }, 'a changed app', 40_000); count('changed');
      await wait(1500); await me.ask('app.put-back', { app: open.app }); count('put back'); await wait(1500);
    }
    if (n % 10 === 9) await wait(60_000);                                   // long enough for the second look
    await key('Escape'); await closed(); count('closed');
  }
  await key('Tab'); await wait(700);
  await key('Return'); await until(async () => (await status()).open?.app === 'us', 'Us'); await wait(800); count('Us');
  await key('Escape'); await closed();
  if (n % 5 === 0) { await key('Control_L+Alt_L+t'); await wait(1500); await key('Control_L+Alt_L+t'); await wait(300); count('text view'); }
  const all = await made();
  if (all.length > KEEP) { await me.ask('forget', { what: `apps/${all[n % all.length]}`, sure: true }); count('forgotten'); }
}
(async () => {
  fs.mkdirSync(process.env.XDG_RUNTIME_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.join(WORK, '.config/loomos'), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(WORK, '.config/loomos/key'), 'sk-made-up-for-a-test', { mode: 0o600 });
  const layer = spawn(path.join(__dirname, '../../node_modules/electron/dist/electron'), [path.join(__dirname, 'app.js'), '--hour=17.5'], { stdio: ['ignore', log, log] });
  layer.on('exit', (code) => { if (!done) { note(`FAIL the graphical layer ended with ${code}`); process.exit(1); } });
  let done = false;
  me = await until(() => connect({}).catch(() => null), 'the core');
  me.on('*', (m) => { lately.push(`${((Date.now() - began) / 1000).toFixed(1)} ${m.type} ${m.app || ''} ${m.version || ''} ${m.why || ''} ${m.who || ''} ${m.text || ''}`); lately.splice(0, lately.length - 25); });
  me.on('say', () => hers++); me.on('turn', (m) => { if (m.who === 'her') hers++; });
  me.on('gone', () => { if (!done) { note('FAIL the core is gone'); process.exit(1); } });
  await until(() => hers, 'her first line', 40_000); await wait(4000);
  let bad = 0;
  for (let n = 1; Date.now() - began < MINUTES * 60_000; n++) {
    try { await round(n); } catch (err) { bad++; note(`FAIL round ${n}: ${err.message} ${JSON.stringify((await status()).open)}\n        ${lately.join('\n        ')}`); await run('import', ['-window', 'root', path.join(OUT, `wrong-${n}.png`)]).catch(() => {}); if (bad > 20) break; await key('Escape').catch(() => {}); await wait(2000); }
    if (n % 10 === 0) { const s = slow.splice(0).sort((a, b) => a - b); note(`${n} rounds, ${JSON.stringify(counts)}, answers in ${s[s.length >> 1]} ms, slowest ${s.at(-1)}, voice ${await live()}`); }
  }
  await say('Are you still there?', false); note(`she still answers. ${bad} rounds went wrong. ${JSON.stringify(counts)}`);
  done = true; await key('Control_L+Alt_L+q'); await wait(2500); await me.ask('stop').catch(() => {}); process.exit(bad ? 1 : 0);
})().catch((err) => { note(`FAIL ${err.stack}`); process.exit(1); });
