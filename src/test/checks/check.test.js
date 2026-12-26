'use strict';
// The checks of app/check.js with real pages in the real sealed frame. No AI service is called.
//   npm run test:checks      needs Electron, and xvfb-run or a screen
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const { rig, sleep } = require('./rig.js');
const { plans } = require('../../core/checker.js');
const { measure } = require('../../core/measure.js');
const FakeAI = require('../fake-ai.js');

// A test page that never ships. `at` turns the time that passed into a request.
const page = ({ pause = 'clearTimeout(timer); past += performance.now() - since;', stop = 'clearTimeout(timer);', before = '', tick = '' } = {}) => `<!doctype html><p id="w"></p><script>${before}
let past = 0, since = 0, timer;
const step = () => {
  const t = (past + performance.now() - since) % 5000, rises = t < 2500;
  loom.ask('thread.shape', { form: 'circle', size: 0.2 + 0.5 * (rises ? t / 2500 : 2 - t / 2500), warmth: 0.5, seconds: 0.1 }).catch(() => {});
  w.textContent = rises ? 'In' : 'Out'; ${tick}
  timer = setTimeout(step, 100);
};
const go = () => { since = performance.now(); step(); };
loom.on('start', go); loom.on('resume', go);
loom.on('pause', () => { ${pause} }); loom.on('stop', () => { ${stop} });
</script>`;
const RHYTHM = [{ in: 2.5, hold: 0, out: 2.5, rest: 0 }];
const [real, fast] = plans({ rhythm: RHYTHM, needs: ['thread'] });
const left = () => fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('loomos-check-'));

test('pages in the sealed frame', { timeout: 200_000 }, async (t) => {
  const before = left().length;
  const it = await rig({ ai: new FakeAI({ page: () => ({ name: 'Breathing', html: page(), rhythm: RHYTHM }) }), checks: { settle: 100 } });
  t.after(() => it.stop());
  await it.until(() => it.core.checker.client(), 5000, 'the checker');
  const run = (html, plan, more = {}) => it.core.checker.run({ html, needs: ['thread'], data: null, ...plan, ...more });
  const first = (html, needs = ['thread']) => it.core.checker.before({ html, needs });
  const together = async (list) => { await Promise.all(list.map((f) => f())); };

  await t.test('an honest page passes, in real time and faster', async () => {
    const [a, b] = await Promise.all([run(page(), real), run(page(), fast)]);
    assert.deepEqual(measure(a, { rhythm: RHYTHM }).faults, []);
    assert.deepEqual(measure(b, { rhythm: RHYTHM }).faults, []);
    assert.ok(measure(b, { rhythm: RHYTHM }).breaths.length > 40);
    assert.match(measure(a, { rhythm: RHYTHM }).lines, /While it grows the screen says "In", while it shrinks "Out"/);
  });
  await t.test('a pause and a stop that are ignored are seen', async () => {
    const r = await run(page({ pause: '', stop: '' }), real);
    const { faults } = measure(r, { rhythm: RHYTHM });
    assert.ok(faults.some((f) => /does not pause/.test(f)) && faults.some((f) => /does not stop/.test(f)), faults.join());
  });
  await t.test('the first check: fine, broken, not listed, silent, hanging, going out', async () => {
    const from = Date.now();
    assert.deepEqual(await first(page()), { checked: 'passed' });
    assert.ok(Date.now() - from < 3000);
    await together([
      async () => assert.match((await first(page({ before: 'const loom = window.loom;' }))).fault, /already been declared/),
      async () => assert.match((await first(page({ before: 'nothing.here();' }))).fault, /nothing is not defined/),
      async () => assert.match((await first(page({ tick: "loom.ask('sound' + '.play', { tone: 'bell', volume: 1 }).catch(() => {});" }))).fault, /did not list the need "sound"/),
    ]);
    assert.match((await first('<p>Hello')).fault, /does not move the light/);
    const hung = Date.now();
    assert.ok((await first(page({ tick: 'for (;;);' }))).fault);
    assert.ok(Date.now() - hung < 12_000);
  });
  await t.test('data goes in as a copy and comes back in the report only', async () => {
    const html = page({ before: "loom.on('start', async () => { const d = await loom.ask('data.get'); await loom.ask('data.set', { n: d.n + 1 }); });" });
    const r = await it.core.checker.run({ html, needs: ['thread', 'data'], data: { n: 1 }, speed: 1, steps: [['start', 500]] });
    assert.deepEqual(r.data, { n: 2 });
    assert.equal(it.shown.filter((m) => m.what === 'focus').at(-1).shell, true);     // the keyboard is back where it was
    assert.equal(it.core.apps.list().length, 0);
  });
  await t.test('made, shown and looked at again through the whole core', async () => {
    await it.me.ask('tell', { text: 'I am always rushing' });
    await sleep(100);
    await it.me.ask('tell', { text: 'Make it' });
    const light = await it.until(() => it.shown.find((m) => m.what === 'light'), 10_000, 'light');
    assert.equal(light.version, 1);
    assert.equal(it.core.apps.version('breathing').checked, 'passed');
    await it.until(() => it.core.apps.version('breathing').second, 60_000, 'the second look');
    assert.equal(it.core.apps.version('breathing').second, 'passed');
  });
  assert.equal(left().length, before);                      // nothing of a copy stays on the disk
  assert.deepEqual(it.log, []);
});
