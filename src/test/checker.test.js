'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./help.js');
const FakeAI = require('./fake-ai.js');
const { breathing, answerChecks } = require('./fake-screen.js');
const { measure, lostIn } = require('../core/measure.js');
const { wrong } = require('../core/maker.js');
const { plans } = require('../core/checker.js');

const RHYTHM = [{ in: 4, hold: 0, out: 6, rest: 0 }];
const [real, fast] = plans({ rhythm: RHYTHM, minutes: null, needs: ['thread'] });
const faults = (how, plan = real, more = {}) => measure(breathing({ ...how, steps: plan.steps }), { rhythm: RHYTHM, ...more }).faults;

// ---- Reading a log

test('an honest app has no faults, also when its light moves in long changes, holds, or ends as promised', () => {
  assert.deepEqual(faults({}), []);
  assert.deepEqual(faults({}, fast), []);
  assert.deepEqual(faults({ hold: 2 }, real, { rhythm: [{ in: 4, hold: 2, out: 6, rest: 0 }] }), []);
  assert.deepEqual(faults({ done: 120_000 }, fast, { minutes: 2 }), []);
  // Two requests a breath, each for seconds, and the rest of the change asked again after the pause.
  const shape = (at, size, seconds) => [at, 'thread.shape', { form: 'circle', size, warmth: 0.5, seconds }];
  const log = [[0, 'loomos', 'start'], shape(0, 0.7, 4), shape(4000, 0.2, 6), shape(10_000, 0.7, 4), shape(14_000, 0.2, 6), shape(20_000, 0.7, 4),
    [22_000, 'loomos', 'pause'], [29_000, 'loomos', 'resume'], shape(29_010, 0.7, 2), shape(31_010, 0.2, 6), shape(37_010, 0.7, 4), shape(41_010, 0.2, 6), [45_000, 'loomos', 'stop'], [52_000, 'text', '']];
  assert.deepEqual(measure({ log, problems: [], ended: null }, { rhythm: RHYTHM }).faults, []);
});

for (const [name, how, plan, says] of [
  ['a pause that does not pause', { deaf: true }, real, /does not pause/],
  ['a stop that does not stop', { endless: true }, real, /does not stop/],
  ['a breath that begins anew after a pause', { anew: true }, real, /does not go on where it was/],
  ['twice too fast', { in: 2, out: 3 }, real, /timing/],
  ['in and out swapped', { in: 6, out: 4 }, real, /timing/],
  ['a hold that nobody asked for', { hold: 3 }, fast, /timing/],
  ['ever faster', { shrinks: 0.03 }, fast, /timing/],
  ['silent after a while', { quits: 90_000 }, fast, /stops breathing by itself/],
  ['a circle that stands still', { low: 0.5, high: 0.51 }, real, /hardly changes/],
  ['an error', { problems: ['x is not defined'] }, real, /x is not defined/],
  ['ended by LoomOS', { ended: 'too many requests' }, real, /too many requests/],
  ['something it did not list', { extra: [[0, 'sound.play', {}, 'The app did not list the need "sound".']] }, real, /did not list/],
]) test(`the log shows ${name}`, () => { const f = faults(how, plan); assert.ok(f.some((x) => says.test(x)), JSON.stringify(f)); });

test('too early an end, and lost or changed data', () => {
  assert.match(faults({ done: 60_000 }, fast, { minutes: 5 })[0], /ends after 1 minutes instead of 5/);
  assert.deepEqual(lostIn({ a: 1, b: { c: [1] }, d: null }, { b: { c: 'x' }, d: 3 }), ['b.c']);   // a itself is kept by LoomOS
  assert.deepEqual(lostIn({ a: 1 }, { a: 2, z: 1 }), []);
});

test('a page is read before it runs: safe rhythms only, and nothing from elsewhere', () => {
  const html = FakeAI.page(4), ok = { html, rhythm: RHYTHM };
  assert.equal(wrong(ok), null);
  for (const r of [{ in: 4, hold: 7, out: 8, rest: 0 }, { in: 1, hold: 0, out: 1, rest: 0 }, { in: 6, hold: 0, out: 4, rest: 0 }, { in: 4 }]) assert.ok(wrong({ html, rhythm: [r] }), JSON.stringify(r));
  assert.match(wrong({ ...ok, html: `${html}<img src="https://example.org/x.png">` }), /elsewhere/);
  assert.match(wrong({ ...ok, html: html.replace('thread.shape\'', 'thread.shape\');loom.ask(\'files.read\'') }), /files/);
});

// ---- Through the core

const checks = { settle: 5, first: 50 };
const make = async (me) => {
  await me.talk('I am always rushing');
  const made = me.next('made');
  await me.talk('Make it');
  return made;
};
const app = (it) => H.json(it.world, 'apps/breathing/app.json');
const until = async (test_) => { for (let i = 0; i < 150; i++) { if (test_()) return; await H.sleep(20); } assert.fail(`waited too long for ${test_}`); };
const start = async (t, behaves, ai) => {
  const it = await H.core(t, { ai, checks }), screen = await it.client(['apps']);
  await answerChecks(screen, behaves);
  return { ...it, screen };
};

test('A10: a page runs out of sight before it is shown, and one that fails twice is never shown (A9)', async (t) => {
  let bad = 1;
  const { screen, me, ...it } = await start(t, () => (bad-- > 0 ? { problems: ['boom'] } : {}));
  const opened = screen.next('app.opened');
  assert.equal((await make(me)).ok, true);
  assert.equal((await opened).version, 1);
  assert.equal(app(it).versions[0].checked, 'passed');
  assert.deepEqual(app(it).versions[0].rhythm, [{ in: 4, hold: 0, out: 4, rest: 0 }]);
  const asked = it.ai.requests.filter((r) => r.schema?.properties.html);
  assert.equal(asked.length, 2);
  assert.match(asked[1].input.at(-1).content, /boom/);

  const two = await start(t, () => ({ problems: ['boom'] }));
  assert.deepEqual({ ...(await make(two.me)), type: 0 }, { type: 0, ok: false, app: null, code: 'not-made' });
  await H.sleep(50);
  assert.ok(!two.me.seen.some((m) => m.type === 'app.opened'));
  assert.equal(two.core.apps.list().length, 0);
});

test('an app made without a screen is tried as soon as there is one, and only then shown', async (t) => {
  const it = await H.core(t, { checks });
  await make(it.me);
  assert.equal(app(it).versions[0].checked, 'not run');
  const screen = await it.client(['apps']);
  let let_ = null;
  screen.on('check', (page) => { let_ = () => screen.ask('check.done', { check: page.check, report: breathing({ in: 4, out: 4, steps: page.steps }) }); });
  await screen.ask('check.ready');
  await assert.rejects(screen.ask('app.open', { app: 'breathing' }), { code: 'checking' });
  await until(() => let_);
  assert.ok(!screen.seen.some((m) => m.type === 'app.opened'));
  const opened = screen.next('app.opened');
  await let_();
  await opened;
  assert.equal(app(it).versions[0].checked, 'passed');
});

test('a hanging or lying check counts as failed, and one that loses its screen as not run', async (t) => {
  const { me, core } = await start(t, () => ({ log: 'nonsense' }));
  assert.equal((await make(me)).code, 'not-made');
  const other = await start(t, () => null);
  const looking = other.core.checker.before({ html: 'x', needs: [] });
  await H.sleep(30);
  other.screen.close();
  assert.deepEqual(await looking, { checked: 'not run' });
  assert.equal(core.checker.waiting.size, 0);
});

test('A11, A12: a fault is mended on a copy, goes in at a pause, is listed, and put back takes them past it', async (t) => {
  // The first page ignores the pause. What is made after that is fine.
  const { screen, me, core, ...it } = await start(t, (page) => ({ in: 4, out: 4, deaf: page.html.includes('seconds: 4') }));
  await make(me);
  await until(() => core.checker.mended.size);
  await screen.ask('data.set', { app: 'breathing', data: { rounds: 3 } });
  assert.equal(app(it).current, 1);                                       // still under their hands
  assert.ok(!me.seen.some((m) => m.type === 'mended'));
  const second = screen.checks.find((c) => c.steps.length > 1);
  assert.deepEqual(second.steps.map((s) => s[0]), ['start', 'pause', 'resume', 'stop']);
  await screen.ask('app.pause');
  assert.equal(app(it).current, 2);
  assert.equal(core.open.version, 1);                                     // the pause itself changes nothing on the screen
  const opened = screen.next('app.opened');
  await screen.ask('app.resume');
  assert.equal((await opened).version, 2);
  const { changes } = await me.ask('changes');
  const mended = changes.find((c) => c.kind === 'app' && c.version === 2);
  assert.equal(mended.asked, null);
  assert.match(mended.repair, /does not pause/);
  assert.deepEqual(core.apps.data('breathing'), { rounds: 3 });
  assert.ok(!me.seen.some((m) => m.type === 'say' && /mended/.test(m.text)));
  // A change after the repair, itself repaired: "put it back" undoes what they asked for and not the repair of it.
  core.apps.change('breathing', { html: FakeAI.page(8), needs: ['thread'], checked: 'passed' }, { asked: 'slower' });
  core.apps.change('breathing', { html: FakeAI.page(9), needs: ['thread'], checked: 'passed' }, { repair: 'x' });
  assert.equal(core.apps.putBack('breathing').now, 2);
});

test('a repair is dropped when they changed the app themselves meanwhile', async (t) => {
  const { me, core, ...it } = await start(t, (page) => ({ in: 4, out: 4, deaf: page.html.includes('seconds: 4') }));
  await make(me);
  await until(() => core.checker.mended.size);
  core.apps.change('breathing', { html: FakeAI.page(7), needs: ['thread'], checked: 'passed' }, { asked: 'slower' });
  core.closeApp({ why: 'asked' });
  assert.equal(app(it).versions.length, 2);
  assert.equal(core.checker.mended.size, 0);
});

test('A12: what would only be better is asked, once, and not while they breathe', async (t) => {
  const ai = new FakeAI({ verdict: () => ({ faults: [], better: 'A longer breath out would suit you.' }) });
  const { me, core, ...it } = await start(t, () => ({ in: 4, out: 4 }), ai);
  await make(me);
  await until(() => core.checker.offers.size);
  const news = () => core.talk.history.filter((h) => h.role === 'developer' && /suit them better/.test(h.content)).length;
  assert.equal(news(), 0);
  await me.ask('app.close');
  assert.equal(news(), 1);
  assert.equal(app(it).versions.length, 1);
  const changed = me.next('made');
  await me.talk('It is too fast');
  await changed;
  assert.match(ai.requests.findLast((r) => r.schema?.properties.html).input[0].content, /longer breath out/);
});

test('the second look works on a copy of the data, and tells the model no data', async (t) => {
  const { me, core, screen, ai } = await start(t, () => ({ in: 4, out: 4, data: { secret: 'other' } }));
  await make(me);
  core.apps.setData('breathing', { secret: 'plum' });
  await until(() => core.apps.version('breathing').second === 'passed');
  assert.deepEqual(core.apps.data('breathing'), { secret: 'plum' });
  assert.ok(!JSON.stringify(ai.requests).includes('plum'));
  assert.equal(core.apps.version('breathing').second, 'passed');
  const n = screen.checks.length;
  await me.ask('app.close');
  await me.ask('app.open', { app: 'breathing' });
  await H.sleep(50);
  assert.equal(screen.checks.length, n);                                  // looked at once, not at every opening
});
