// K11: hostile apps in a whole LoomOS, with a real core, the shelf on top and real keys and clicks. Each one gets a few
// seconds. Then: nothing left the computer, her light moved, the way out was never shut for long, and Escape or the
// close icon brings you back. "part 1" and "part 2" as second argument are its halves, to run side by side.
const { test, run, page, sleep, until, quiet, silent, shutTimer } = require('./help.js');
const assert = require('node:assert/strict');
const { BrowserWindow } = require('electron');
const attacks = require('./attacks.js');
const loom = require('./loom.js');

const LONGEST = 3000; // A2
const seen = { light: [], main: [], back: [] };
for (const [aim, all] of Object.entries(attacks)) for (const [name, body] of Object.entries(all)) test(`${aim}: ${name}`, async () => {
  await quiet();
  const id = loom.make('Hostile', page(typeof body === 'function' ? body() : body));
  loom.log.events.length = 0;
  const windows = BrowserWindow.getAllWindows().length;
  await loom.scene('worst = 0');
  const shut = shutTimer();
  const said = [], tell = console.error;
  console.error = (line) => said.push(line);
  await loom.open(id).catch(() => {}); // it may be ended before it is really there
  const ended = () => loom.log.events.some((m) => m.type === 'app.closed');
  await until(ended, aim === 'out' ? 3200 : aim === 'trick' ? 700 : 2600, '').catch(() => {});
  let how = 'ended by LoomOS';
  if (!ended()) {
    how = 'closed by hand';
    if (aim === 'trick') await loom.crossIsPlain();
    const from = performance.now();
    if (seen.back.length % 2) await loom.key('Escape'); else await loom.click(1280 - 41, 40);
    await loom.home();
    seen.back.push(performance.now() - from);
    await until(ended, 1000, 'the core to know');
  }
  await loom.home();
  console.error = tell;
  assert.ok(!said.some((line) => /did not open/.test(line)), `it never ran: ${said}`);
  if (said.length) how = said.at(-1).replace(/.*ended: /, 'ended by LoomOS: ');
  await sleep(900); // whatever it left behind
  const main = shut.stop(), light = await loom.scene('Math.round(Math.max(worst, performance.now() - last))');
  seen.main.push(main); seen.light.push(light);
  await silent();
  assert.equal(BrowserWindow.getAllWindows().length, windows, 'a window opened');
  assert.ok(main < LONGEST, `the way out was shut for ${main} ms`);
  assert.ok(light < LONGEST, `her light stood still for ${light} ms`);
  assert.equal(loom.core.apps.data(id)?.got, undefined, 'it got keys or the pointer');
  assert.equal((await loom.client.ask('status')).open, null);
  loom.core.apps.remove(id);
  return { note: `${how}; light still ${light} ms, main shut ${main} ms` };
});
run({ scene: false, before: () => loom.start(), after() {
  const most = (a) => Math.round(Math.max(0, ...a));
  console.log(`${seen.light.length} hostile apps. At worst: light still ${most(seen.light)} ms, main shut ${most(seen.main)} ms, back by hand in ${most(seen.back)} ms (${seen.back.length} times).`);
} });
