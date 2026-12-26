'use strict';
// What she remembers after a restart, and what is really gone. With a core as a process of its own, as on a real computer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const H = require('./help.js');
const { connect } = require('../core/client.js');
const { World } = require('../core/world.js');
const { Apps } = require('../core/apps.js');
const C = require('../core/character.js');

async function start(t, dir) {
  const env = { ...process.env, LOOMOS_WORLD: path.join(dir, 'world'), LOOMOS_SOCKET: path.join(dir, 'run', 'core.sock'), LOOMOS_KEY_FILE: path.join(dir, 'key'), LOOMOS_AI: path.join(__dirname, 'fake-ai.js') };
  const log = fs.openSync(path.join(dir, 'core.log'), 'a');
  const p = spawn(process.execPath, [path.join(__dirname, '../core/serve.js')], { env, stdio: ['ignore', log, log] });
  fs.closeSync(log);
  const gone = new Promise((ok) => p.once('close', ok));
  t.after(() => { p.kill('SIGKILL'); return gone; });
  let me;
  for (let i = 0; !me; i++) try { me = await connect({ socket: env.LOOMOS_SOCKET }); } catch (e) { if (i > 100) throw e; await H.sleep(40); }
  const said = [];
  me.on('say', (m) => said.push(m));
  const talk = (text) => new Promise((ok, no) => {
    const f = (m) => { if (m.kind === 'reply') { me.off('say', f); ok(m.text); } };
    me.on('say', f);
    me.ask('tell', { text }).catch(no);
  });
  return { me, said, talk, end: async (how) => { if (how === 'stop') await me.ask('stop'); else p.kill(how); await gone; } };
}

test('K7: twenty restarts after different meetings, and the right greeting every time', { timeout: 60_000 }, async (t) => {
  const name = (n) => `call me ${n}`, hers = (n) => `you are ${n}`;
  const lives = [   // what is said in each life, and how she must greet after it
    [[], C.OPENING], [['hello there'], C.AGAIN], [['I would rather not say'], C.AGAIN], [[hers('Tamsin')], C.AGAIN], [[name('Noor')], 'Hello, Noor.'],
    [[], 'Hello, Noor.'], [[name('Zoë')], 'Hello, Zoë.'], [['forget my name', 'sure'], C.AGAIN], [[], C.AGAIN], [[name('Jean-Luc')], 'Hello, Jean-Luc.'],
  ];
  const ways = ['stop', 'SIGTERM', 'SIGKILL'];
  let restarts = 0;
  await Promise.all([0, 1].map(async (round) => {
    const dir = H.folder(t);
    let core = await start(t, dir);
    await core.me.ask('begin');
    assert.equal(core.said[0].text, C.OPENING);
    for (const [i, [words, greeting]] of lives.entries()) {
      for (const w of words) await core.talk(w);
      await core.end(ways[(i + round) % 3]);
      core = await start(t, dir);
      restarts++;
      await core.me.ask('begin');
      assert.deepEqual(core.said.map((m) => m.text), [greeting], `after ${JSON.stringify(words)}`);
    }
    await core.end('stop');
  }));
  assert.equal(restarts, 20);
});

test('K9: after forgetting each thing in turn, no trace in the world folder or the log', async (t) => {
  const dir = H.folder(t), world = path.join(dir, 'world');
  let core = await start(t, dir);
  await core.me.ask('begin');
  await core.talk('call me Quillon');
  await core.talk('you are Ysolde');
  await core.talk('I am Quillon and always rushing past the zeppelin');
  let made = new Promise((ok) => core.me.once('made', ok));
  await core.talk('Make it');
  assert.equal((await made).ok, true);
  await H.sleep(100);
  made = new Promise((ok) => core.me.once('made', ok));
  await core.talk('It is too fast for a xylophone');
  assert.equal((await made).ok, true);
  await core.me.ask('data.set', { app: 'breathing', data: { place: 'Vladivostok' } });
  await core.me.ask('voice.id', { voice: 'voice_wolfram' });
  await core.me.ask('know');
  // Every file of the folder and beside it, whatever its name, and the names themselves.
  const everything = () => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).map((e) => e.name + (e.isFile() ? fs.readFileSync(path.join(e.parentPath || e.path, e.name), 'latin1') : '')).join('\n').toLowerCase();
  const list = [['you.name', 'quillon'], ['apps/breathing/asked/2', 'xylophone'], ['apps/breathing/data', 'vladivostok'], ['apps/breathing/because', 'zeppelin'], ['voice.id', 'wolfram'], ['her.name', 'ysolde'], ['apps/breathing', 'breathing']];
  for (const [what, text] of list) {
    assert.ok(everything().includes(text), `${text} was there`);
    assert.equal((await core.me.ask('forget', { what })).asked, true);
    assert.ok(everything().includes(text), 'the question itself removes nothing');
    assert.deepEqual((await core.me.ask('forget', { what, sure: true })).remains, []);
    assert.ok(!everything().includes(text), `${text} is still somewhere`);
  }
  await core.end('stop');
  core = await start(t, dir);
  await core.me.ask('begin');
  assert.equal(core.said[0].text, C.AGAIN);
  for (const [, text] of list) assert.ok(!everything().includes(text), text);
  assert.deepEqual((await core.me.ask('know')).items.filter((i) => i.forget), []);
});

test('K10: with each file damaged in turn she starts, greets, and says once what is missing', async (t) => {
  const base = H.folder(t), good = path.join(base, 'good');
  const w = new World(good), a = new Apps(w);
  w.meet();
  w.settleName('you', { name: 'Noor' });
  const made = (n) => ({ name: 'Breathing', html: `<p>${n}</p>`, needs: ['thread'], checked: 'passed' });
  a.create(made(1), 'rushing');
  a.setData('breathing', { rounds: 3 });
  a.change('breathing', made(2), { asked: 'too fast' });
  a.beforeRun('breathing');
  a.flush();
  const files = w.files().map((f) => f.path);
  assert.equal(files.length, 10);
  for (const [i, f] of files.entries()) {
    const dir = path.join(base, String(i));
    fs.cpSync(good, path.join(dir, 'world'), { recursive: true });
    if (f.endsWith('.html')) fs.rmSync(path.join(dir, 'world', f)); else fs.truncateSync(path.join(dir, 'world', f), 9);
    const one = await H.core(t, { dir });
    await one.me.ask('begin');
    const said = one.me.seen.filter((m) => m.type === 'say').map((m) => m.text);
    assert.equal(said[0], f === 'names.json' ? C.AGAIN : 'Hello, Noor.', f);
    assert.match(said[1] || '', /^Something I kept was damaged/, f);
    const { items } = await one.me.ask('know');
    assert.ok(items.some((x) => x.id === 'apps/breathing'), f);
    if (!f.endsWith('.html')) assert.ok(items.some((x) => x.id.startsWith('aside/')), f);
    await one.stop();
    const two = await H.core(t, { dir });
    await two.me.ask('begin');
    assert.equal(two.me.seen.filter((m) => m.type === 'say').length, 1, `${f}: told twice`);
    await two.stop();
  }
});
