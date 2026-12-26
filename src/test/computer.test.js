'use strict';
// What goes wrong with the computer around her: its clock, long paths, and what an earlier core left behind.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./help.js');
const { OpenAI } = require('../core/ai.js');
const { serve } = require('../core/serve.js');
const { STORED } = require('../core/character.js');

test('a wrong clock is not called a lost connection', async (t) => {
  const real = globalThis.fetch, before = process.env.LOOMOS_KEY_FILE;
  t.after(() => { globalThis.fetch = real; if (before === undefined) delete process.env.LOOMOS_KEY_FILE; else process.env.LOOMOS_KEY_FILE = before; });
  process.env.LOOMOS_KEY_FILE = path.join(H.folder(t), 'key');
  fs.writeFileSync(process.env.LOOMOS_KEY_FILE, 'made-up-key');
  const fails = (code) => { globalThis.fetch = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code } }); }; };
  fails('CERT_NOT_YET_VALID'); assert.equal(await new OpenAI().ready(), 'clock');
  fails('ENOTFOUND'); assert.equal(await new OpenAI().ready(), 'unreachable');
  assert.ok(STORED.clock);
});
test('a socket path that a Mac cannot use is refused with a reason', async (t) => {
  await assert.rejects(serve({ socket: path.join(H.folder(t), 'x'.repeat(100), 'core.sock'), dir: '/nowhere' }), { code: 'socket-path-too-long' });
});
test('a socket and a lock that were left behind do not keep her from starting, and another program with that number neither', async (t) => {
  const dir = H.folder(t), run = path.join(dir, 'run');
  fs.mkdirSync(run, { mode: 0o700 });
  fs.writeFileSync(path.join(run, 'core.sock'), '');
  fs.writeFileSync(path.join(run, 'core.sock.lock'), String(process.ppid));
  const { me } = await H.core(t, { dir });
  assert.equal((await me.ask('status')).world, 'awake');
});
test('a full disk: she says so and goes on, claims nothing that is not kept, and keeps it once there is room', async (t) => {
  const { me, core, world, log } = await H.core(t);
  await me.ask('begin'); await me.talk('Hello there');
  await me.talk("I've been rushing all day.");
  const made = me.next('made'); await me.talk('Make it, please.'); const { app } = await made;
  const real = fs.writeFileSync, names = () => H.json(world, 'names.json').you.name;
  t.after(() => { fs.writeFileSync = real; });
  fs.writeFileSync = () => { throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' }); };
  const from = core.ai.requests.length;
  assert.equal(await me.talk('Call me Rosa.'), 'Done.');
  assert.match(core.ai.requests.slice(from).at(-1).input.at(-1).output, /^Not done\. The disk of this computer is full/);
  assert.deepEqual([names(), core.world.names.you.name], [null, null]);
  await assert.rejects(me.ask('name', { who: 'you', name: 'Rosa' }), { code: 'not-kept' });
  await me.ask('data.set', { app, data: { n: 1 } }); await H.sleep(400);
  assert.deepEqual((await me.ask('data.get', { app })).data, { n: 1 });
  fs.writeFileSync = real;
  await me.talk('Call me Rosa.'); assert.equal(names(), 'Rosa');
  await me.ask('know'); assert.deepEqual(H.json(world, 'apps', app, 'data.json'), { n: 1 });
  assert.ok(!log.some((l) => /fault/.test(l)), log.join());
});
