'use strict';
// Runs on the stick in place of her light, as her user, against the real core. After everything that was kept it writes what is
// there now straight to an unused spot of the stick, without asking the stick to flush: from then on it was promised.
const { spawnSync } = require('node:child_process');
const { connect } = require('/opt/loomos/current/core/client.js');
const state = require('./state.js');
const DISK = '/run/cut-disk', FIRST = 3072, ROOM = 1000;
const [, OPS, SEAL] = /cut\.ops=(\d+)(,seal)?/.exec(require('node:fs').readFileSync('/proc/cmdline', 'utf8'));
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const now = () => state('/home/loom/world');
const say = (what, more = '') => console.log(`CUT ${what} ${more}`);
let n = 0, count = 0;      // n goes on over restarts, because the clock does
function promised(what) {
  n = Math.max(n + 1, Date.now());
  const record = Buffer.alloc(512); record.write(JSON.stringify({ n, what, ...now() }));
  const r = spawnSync('dd', [`of=${DISK}`, 'bs=512', 'count=1', `seek=${FIRST + (count++ % ROOM)}`, 'oflag=direct', 'conv=notrunc', 'status=none'], { input: record });
  if (r.status) say('NO-PROMISE', String(r.stderr));
}
(async () => {
  const core = await connect({ start: true, wait: 60_000 });
  const made = () => new Promise((ok, no) => { core.once('made', (m) => (m.ok ? ok(m) : no(new Error(m.code)))); });
  const apps = async () => (await core.ask('apps')).icons.filter((i) => i.kind === 'made').map((i) => i.app);
  await core.ask('begin'); await wait(300);
  say('START', JSON.stringify(now()));
  promised('start');
  const names = ['Noor', 'Rosa', 'Tibe', 'Lena', 'Mats', 'Anna'], pick = (list) => list[Math.floor(Math.random() * list.length)];
  const kinds = {
    async name() { await core.ask('name', { who: 'you', name: `${pick(names)} ${n}` }); },
    async 'her name'() { await core.ask('name', { who: 'her', name: `${pick(names)} ${n}` }); },
    async voice() { await core.ask('voice.id', { voice: `made-up-${n}` }); },
    async app() {
      if ((await apps()).length > 5) return kinds.forget();
      const there = made(); await core.ask('tell', { text: "I've been rushing all day." }); await wait(200); await core.ask('tell', { text: 'Make it, please.' }); await there;
    },
    async change() { const all = await apps(); if (!all.length) return kinds.app(); const app = pick(all), there = made(); await core.ask('app.change', { app, asked: `Slower, ${n}.` }); await there; },
    async back() { const all = await apps(); if (all.length) await core.ask('app.put-back', { app: pick(all) }).catch((e) => { if (e.code !== 'nothing-earlier') throw e; }); },
    // An app may save many times a second, so the core writes it a moment later. "At most the last few seconds" (W6).
    async data() { const all = await apps(); if (!all.length) return kinds.app(); await core.ask('data.set', { app: pick(all), data: { n, words: 'x'.repeat(Math.random() * 20_000) } }); await wait(1300); },
    async forget() { const all = await apps(); if (all.length) await core.ask('forget', { what: `apps/${pick(all)}`, sure: true }); },
  };
  const ops = async (count) => { for (let i = 0; i < count; i++) { const kind = pick([...Object.keys(kinds), 'app', 'change', 'change']); try { await kinds[kind](); promised(kind); } catch (e) { say('WRONG', `${kind} ${e.code} ${e.message}`); } } };
  await ops(OPS);
  if (SEAL) { say('SEALING'); await core.ask('passphrase', { passphrase: 'eight or more' }); promised('sealed'); say('SEALED'); await ops(10); }
  say('DONE', String(n));
})().catch((e) => { say('WRONG', e.stack); process.exit(1); });
