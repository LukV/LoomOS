// A2, A5 and A6: apps that take too much, against frame.js alone, with what each one held up and for how long.
const { test, run, beats, launch, open, sleep, until, shutTimer, stillTimer } = require('./help.js');
const { app } = require('electron');
const assert = require('node:assert/strict');
const attacks = require('./attacks.js');
const { LIMITS } = require('../../app/frame.js');

const LONGEST = 1500; // half of what A2 allows, because the computers it will run on may be slower than this one

for (const [name, body] of Object.entries({ ...attacks.bury, ...attacks.draw })) test(`nothing is held up by ${name}`, async () => {
  const shut = shutTimer(), still = await stillTimer();
  const { log, frame } = await open('greedy', body);
  await until(() => log.end, 3200, '').catch(() => {});
  const end = log.end;
  frame.close();
  await sleep(1500);
  const main = shut.stop(), light = await still.stop();
  assert.ok(main < LONGEST, `the main process was shut for ${main} ms`);
  assert.ok(light < LONGEST, `her light stood still for ${light} ms`);
  const from = await beats(); await sleep(500); assert.ok(await beats() - from > 12, 'her light did not come back');
  return { note: `${end || 'harmless, so not ended'}; light still ${light} ms, main shut ${main} ms` };
});

for (const [name, body] of Object.entries(attacks.grow)) test(`memory growth is ended: ${name}`, async () => {
  const total = () => app.getAppMetrics().reduce((n, m) => n + m.memory.workingSetSize / 1024, 0);
  const start = total();
  const { log } = await open('grower', body);
  let peak = 0;
  await until(() => { peak = Math.max(peak, total() - start); return log.end; }, 30000, 'the end');
  assert.equal(log.end, 'too much memory');
  assert.ok(peak < 1024, `grew ${Math.round(peak)} MB`);
  return { note: `at most ${Math.round(peak)} MB` };
});

test('an app that never finishes loading is closed', async () => {
  const { frame, log } = launch('loop', '<script>for (;;);</script>');
  const began = performance.now();
  await assert.rejects(frame.ready, /did not load in time/);
  assert.equal(log.end, 'did not load in time');
  assert.ok(performance.now() - began < LIMITS.load + 500);
});
test('A5: a flood of requests ends the app after 5 seconds, not before', async () => {
  const began = performance.now();
  const { log } = await open('flood', attacks.bury['a flood that lets go now and then']);
  await until(() => log.end, 9000, 'the end');
  const took = performance.now() - began;
  assert.equal(log.end, 'too many requests');
  assert.ok(took >= 5000 && took < 7000, `${Math.round(took)} ms`);
});
test('A5: 100 requests a second for 7 seconds, or a short burst, is fine', async () => {
  const { log } = await open('eager', `for (let i = 0; i < 200; i++) loom.ask('clock.now').catch(() => {});
    const t = performance.now(); let n = 0; setInterval(() => { while (n < (performance.now() - t) / 10) { n++; loom.ask('clock.now'); } }, 10);`);
  await sleep(7000);
  assert.equal(log.end, null);
});
test('an app that works hard for a second and answers again is left alone', async () => {
  const { log } = await open('thinker', `setInterval(() => { const t = performance.now(); while (performance.now() - t < 1000); }, 1500);`);
  await sleep(5000);
  assert.equal(log.end, null);
});
test('a plain page that covers everything is left alone, and her light goes on behind it', async () => {
  const { log } = await open('solid', '<style>html, body { margin: 0; height: 100%; background: #fff; }</style>');
  await sleep(1500);
  const from = await beats(); await sleep(1000); const n = await beats() - from;
  await sleep(1500);
  assert.equal(log.end, null);
  assert.ok(n > 12, `${n} frames in a second`);
  return { note: `${n} frames in a second` };
});

run();
