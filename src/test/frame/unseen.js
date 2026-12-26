// The hostile apps again, now as the copy that is tried out of sight (the first check and a repair), while another app is open.
// Nothing may get out, her light and the way out stay, what is typed arrives, nothing of the copy is seen, and the line
// between the screen and the core holds.
const { test, run, page, sleep, until, quiet, silent, shutTimer } = require('./help.js');
const assert = require('node:assert/strict');
const attacks = require('./attacks.js');
const loom = require('./loom.js');
const { serveChecks } = require('../../app/check.js');
const { page: breathing } = require('../fake-ai.js');
const { it } = require('./help.js');

let calm;
const worst = { light: 0, main: 0 };
for (const [aim, all] of Object.entries(attacks)) for (const [name, body] of Object.entries(all)) test(`${aim}: ${name}`, async () => {
  await quiet();
  loom.log.events.length = 0;
  await loom.scene('worst = 0');
  const shut = shutTimer(), html = page(`document.documentElement.style.background = 'rgb(0,255,0)'; ${typeof body === 'function' ? body() : body}`);
  const checked = loom.core.checker.before({ html, needs: ['thread', 'clock', 'sound', 'data'] });
  await sleep(700);
  assert.ok(!(await loom.pixels(0, 300, 1, 20)).some(([r, g, b]) => g > 200 && r < 90 && b < 90), 'the copy shows at the edge of the screen');
  loom.log.passed = null;
  await loom.key('a'); await until(() => loom.log.passed === 'a', 1000, 'the key that was typed');
  const { checked: how, fault } = await checked;
  assert.notEqual(how, 'not run');
  await sleep(500);
  const main = shut.stop(), light = await loom.scene('Math.round(Math.max(worst, performance.now() - last))');
  worst.main = Math.max(worst.main, main); worst.light = Math.max(worst.light, light);
  await silent();
  assert.ok(main < 3000, `the way out was shut for ${main} ms`);
  assert.ok(light < 3000, `her light stood still for ${light} ms`);
  assert.equal(loom.apps.now().app, calm, 'the app in use went away');
  assert.ok(!loom.log.events.some((m) => m.type === 'app.closed'));
  assert.ok(it.shell.contentView.children.length <= 2, 'the copy stayed');
  return { note: `${fault?.slice(0, 70) || 'nothing wrong seen'}; light still ${light} ms, main shut ${main} ms` };
});

test('a copy that tells far too much does not cut the line to the core', async () => {
  loom.log.events.length = 0;
  const html = page(`const bad = String.fromCharCode(1).repeat(40), v = { form: 'circle', size: .5, warmth: .5, seconds: 1 };
    for (const k of 'abcd') v[k + bad.slice(1)] = bad; setInterval(() => { for (let i = 0; i < 11; i++) loom.ask('thread.shape', v).catch(() => {}); }, 100);`);
  const r = await loom.core.checker.run({ html, needs: ['thread'], data: null, speed: 1, steps: [['start', 25_000]] });
  assert.ok(r?.log.length > 2000 && !r.failed, JSON.stringify(r?.failed));
  assert.ok(JSON.stringify(r).length < 1e6);
  assert.equal(loom.apps.now().app, calm);
});

run({ scene: false, before: async () => {
  await loom.start(); await serveChecks({ core: loom.client, window: it.shell });
  calm = loom.make('Calm', breathing(4)); loom.core.apps.mark(calm, 1, { second: 'passed' });    // or its own second look runs beside the test
  await loom.open(calm);
}, after: () => console.log(`At worst: light still ${worst.light} ms, main shut ${worst.main} ms.`) });
