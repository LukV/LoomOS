'use strict';
// What she says about a stick (W10), and what is asked for first on a new computer (C27).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { core, folder } = require('./help.js');
const { STORED } = require('../core/character.js');
const FakeAI = require('./fake-ai.js');

const system = (state) => ({ status: async () => ({ internet: true, network: null, stick: null, ...state }) });
const stored = (seen) => seen.filter((m) => m.type === 'say' && m.kind === 'stored').map((m) => m.text);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
function room(t) { const dir = folder(t); process.env.LOOMOS_LOG = path.join(dir, 'state', 'core.log'); return dir; }

test('a stick that can be read: said once, after the meeting and not during it', async (t) => {
  const dir = room(t), on = { stick: 'open' };
  const a = await core(t, { dir, system: system(on), talk: { silence: [1e8, 1e8], calm: 250 } });
  await a.me.ask('begin');
  await wait(400);
  assert.deepEqual(stored(a.me.seen), [], 'nobody has said anything yet');
  await a.me.ask('tell', { text: 'Hello you' });
  await wait(120);
  assert.deepEqual(stored(a.me.seen), [], 'still talking');
  await wait(500);
  assert.deepEqual(stored(a.me.seen), [STORED['stick-open']]);
  await a.stop();
  const b = await core(t, { dir, system: system(on), talk: { silence: [1e8, 1e8], calm: 50 } });
  await b.me.ask('begin'); await b.me.ask('tell', { text: 'Hello again' }); await wait(300);
  assert.deepEqual(stored(b.me.seen), []);
});
test('the computer went off before she could say it: right after the next greeting', async (t) => {
  const dir = room(t), on = { stick: 'open' };
  const a = await core(t, { dir, system: system(on) });
  await a.me.ask('begin'); await a.me.ask('tell', { text: 'Hello' }); await wait(100); await a.stop();
  const b = await core(t, { dir, system: system(on) });
  await b.me.ask('begin'); await wait(100);
  assert.deepEqual(b.me.seen.filter((m) => m.type === 'say').map((m) => m.text), ['Hello again.', STORED['stick-open']]);
});
test('a passphrase was chosen meanwhile, or this is no stick: nothing is said', async (t) => {
  const on = { stick: 'open' };
  const a = await core(t, { dir: room(t), system: system(on), talk: { silence: [1e8, 1e8], calm: 100 } });
  await a.me.ask('begin'); await a.me.ask('tell', { text: 'Hello' });
  on.stick = 'sealed'; await wait(300);
  assert.deepEqual(stored(a.me.seen), []);
  const b = await core(t, { dir: room(t), system: system({}), talk: { silence: [1e8, 1e8], calm: 20 } });
  await b.me.ask('begin'); await b.me.ask('tell', { text: 'Hello' }); await wait(200);
  assert.deepEqual(stored(b.me.seen), []);
});
test('no room on the stick: she says at once that nothing is kept', async (t) => {
  const a = await core(t, { dir: room(t), system: system({ stick: 'lost' }), talk: { silence: [1e8, 1e8] } });
  await a.me.ask('begin'); await wait(50);
  assert.deepEqual(a.me.seen.filter((m) => m.type === 'say').map((m) => m.text), ["Hello. I'm new here.", STORED['nothing-kept']]);
});
test('no internet and no key: the internet first, then the key', async (t) => {
  const on = { internet: false }, ai = new FakeAI({ down: 'no-key' });
  const a = await core(t, { dir: room(t), ai, system: system(on), talk: { silence: [1e8, 1e8], retry: 60 } });
  assert.equal((await a.me.ask('begin')).trouble, 'unreachable');
  on.internet = null; await wait(200);
  assert.deepEqual(a.me.seen.filter((m) => m.type === 'trouble').map((m) => [m.code, m.text]), [['unreachable', STORED.unreachable], ['no-key', STORED['no-key']]]);
});
