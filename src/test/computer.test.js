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
