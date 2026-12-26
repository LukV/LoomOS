// K28 and the rest of A10, A11, A26 to A30 and A37, in a whole LoomOS: a real core, real keys and clicks.
const { test, run, page, sleep, until } = require('./help.js');
const assert = require('node:assert/strict');
const { contrast, clean, CLAY } = require('../../core/look.js');
const { page: breathing } = require('../fake-ai.js');
const loom = require('./loom.js');

const events = (type) => loom.log.events.filter((m) => m.type === type);
const forget = () => { loom.log.events.length = loom.log.light.length = loom.log.lights.length = 0; };
const state = () => loom.apps.now();
const isOpen = (id) => until(() => state().app === id && !state().opening, 7000, `${id} open`);
const shown = () => until(async () => state().icons && await loom.see('icons.children.length > 0 && !icons.hidden'), 2000, 'the icons');
const focus = () => loom.see('document.activeElement.textContent.trim() || document.activeElement.id');
const middle = async (n) => loom.see(`(({ left, top, width, height }) => [left + width / 2, top + height / 3])(icons.children[${n}].getBoundingClientRect())`);
const words = (body) => `<!doctype html><body style="margin:0;height:100vh;display:grid;place-items:center"><p id="w">In met de avond, uit met de dag</p>${body}`;
let calm, hang;
const TEXT = '<!doctype html><body><p id="a" style="position:fixed;top:20px;left:60px;margin:0">Adem in</p><p id="b" style="position:fixed;bottom:20px;right:60px;margin:0">Adem uit</p>';

test('Tab asks for the icons: Us first, her apps, the plus last, with names a screen reader can say', async () => {
  await loom.key('Tab'); await shown();
  assert.deepEqual(await loom.see(`[...icons.children].map((b) => [b.className, b.textContent])`),
    [['always', 'Us'], ['made', 'Calm'], ['made', 'Hangs'], ['plus', 'Something new']]);
  const page = loom.shelf().webContents;
  page.debugger.attach();
  const { nodes } = await page.debugger.sendCommand('Accessibility.getFullAXTree');
  page.debugger.detach();
  const read = nodes.filter((n) => !n.ignored && ['toolbar', 'button'].includes(n.role?.value)).map((n) => `${n.role.value}: ${n.name.value}`);
  assert.deepEqual(read, ['toolbar: Your apps', 'button: Us', 'button: Calm', 'button: Hangs', 'button: Something new']);
});
test('arrows move, the focus can be seen, Escape puts the icons away', async () => {
  if (!state().icons) await loom.key('Tab');
  await shown(); await until(async () => await focus() === 'Us', 1000, 'the focus');
  await loom.key('Right'); assert.equal(await focus(), 'Calm');
  assert.notEqual(await loom.see(`getComputedStyle(document.activeElement.querySelector('svg')).outlineStyle`), 'none');
  await loom.key('Left', 'Left'); assert.equal(await focus(), 'Something new');
  await loom.key('Home'); assert.equal(await focus(), 'Us');
  await loom.key('Escape'); await loom.home();
  assert.equal(events('icons').at(-1).show, false);
  await sleep(400); assert.equal(loom.shelf().getVisible(), false);
});
test('asked for in words, as by voice, they come and go too', async () => {
  await loom.other.ask('tell', { text: 'Show me my apps', via: 'voice' }); await shown();
  await loom.other.ask('icons', { show: false }); await loom.home();
});
test('a click beside the icons puts them away', async () => {
  await loom.apps.showIcons(); await shown(); await loom.click(200, 150); await loom.home();
});

const ways = { 'the close icon': () => loom.click(1280 - 40, 40), 'its key': () => loom.key('Escape'), 'words': () => loom.other.ask('tell', { text: 'close it', via: 'voice' }) };
for (const hangs of [false, true]) for (const [way, close] of Object.entries(ways)) test(`ten times: open${hangs ? ' an app that hangs' : ''}, close with ${way}`, async () => {
  const took = [];
  for (let i = 0; i < 10; i++) {
    const id = hangs ? hang : calm;
    await loom.key('Tab'); await shown();
    if (i % 2) { await loom.key(...(hangs ? ['Right', 'Right'] : ['Right']), 'Return'); } else await loom.click(...await middle(hangs ? 2 : 1));
    await isOpen(id);
    await sleep(hangs ? 350 : 150);
    const from = performance.now();
    await close();
    await loom.home();
    took.push(performance.now() - from);
    await until(() => !loom.core.open, 1000, 'the core to know');
    assert.equal(events('app.closed').at(-1).why, 'asked');
  }
  assert.ok(Math.max(...took) < 3000);
  return { note: `back in ${Math.round(took.sort((a, b) => a - b)[4])} ms, at most ${Math.round(took.at(-1))} ms` };
});

test('closing gives her light back once, in one movement', async () => {
  forget(); await loom.open(calm); await until(() => loom.log.lights.length > 1, 3000, 'light');
  assert.equal(await loom.scene('form'), 'circle');
  await loom.key('Escape'); await loom.home(); await sleep(700);
  assert.deepEqual(loom.log.light.filter((c) => c !== 'shape'), ['release']);
  assert.equal(loom.log.light.at(-1), 'release');
});
test('the plus starts a conversation and nothing else', async () => {
  forget(); await loom.key('Tab'); await shown(); await loom.key('End', 'Return'); await loom.home();
  await until(() => events('say').length, 3000, 'her question');
  assert.equal(events('app.opened').length, 0);
});
test('the app that is always there takes keys itself, and the close icon, Escape and its own way out work', async () => {
  for (const close of [ways['the close icon'], ways['its key'], () => loom.usClose()]) {
    await loom.key('Tab'); await shown(); await loom.key('Return'); await isOpen('us');
    await loom.key('Tab', 'a');
    await until(async () => (await loom.usView.webContents.executeJavaScript('keys.join()')).includes('a'), 1000, 'its keys');
    const { x, ...rest } = loom.shelf().getBounds(); // a window without a frame can be a pixel narrower than asked
    assert.ok(Math.abs(x - 1200) < 2); assert.deepEqual(rest, { y: 0, width: 80, height: 80 });
    await close(); await loom.home(); await until(() => !loom.core.open, 1000, 'the core to know');
  }
});
test('keys pressed over an app land on the shelf, where main.js hears them', async () => {
  await loom.open(calm); loom.log.passed = null; await loom.key('q');
  await until(() => loom.log.passed === 'q', 1000, 'the key'); await loom.key('Escape'); await loom.home();
});

test('A10: a version that failed its check is not opened', async () => {
  const bad = loom.make('Bad', words('<script>loom.ask("data.set", { ran: 1 })</script>'), ['data'], 'failed');
  forget(); await assert.rejects(loom.other.ask('app.open', { app: bad }), { code: 'broken' });
  assert.equal(events('app.opened').length, 0);
  // The screen refuses too, whatever the core says.
  loom.client.emit('app.opened', { app: bad, name: 'Bad', version: 1, needs: ['data'] });
  await until(() => !state().opening && !state().app, 3000, 'the end'); await sleep(300);
  assert.equal(state().app, null); assert.equal(loom.core.apps.data(bad), null);
  loom.core.apps.remove(bad); await loom.home();
});
test('an app that breaks on the way is closed, and the core knows why', async () => {
  const id = loom.make('Broken', page('for (;;) new Blob([new Uint8Array(3e7)]).size, document.body.append(document.createElement("iframe"));'));
  forget(); await loom.other.ask('app.open', { app: id });
  await until(() => events('app.closed').length, 6000, 'the end');
  assert.equal(events('app.closed')[0].why, 'failed'); await loom.home(); loom.core.apps.remove(id);
});
const version = (n) => words(`<script>loom.on('start', () => { loom.ask('thread.shape', { form: 'circle', size: ${n / 10}, warmth: 0, seconds: 0 }); loom.ask('data.set', { v${n}: 1 }); });</script>`);
const made = (n) => ({ name: 'x', html: version(n), needs: ['thread', 'data'], checked: 'passed' });
test('a change they asked for takes over when it is ready, and her light does not uncurl in between', async () => {
  const id = loom.make('Change', version(1), ['thread', 'data']);
  await loom.open(id); await until(() => loom.log.lights.at(-1)?.size === 0.1, 1000, 'version 1'); forget();
  loom.core.apps.change(id, made(2), { asked: 'slower' }); loom.core.openApp({ app: id });
  await until(() => loom.log.lights.at(-1)?.size === 0.2, 4000, 'version 2');
  assert.deepEqual(loom.log.light, ['freeze', 'shape']); assert.equal(state().version, 2);
});
test('A11: a repair nobody asked for waits for a pause', async () => {
  const id = 'change'; forget();
  loom.core.apps.change(id, made(3), { repair: 'the pause' }); loom.core.openApp({ app: id });
  await sleep(1500); assert.equal(state().version, 2, 'it changed under their hands'); assert.deepEqual(loom.log.light, []);
  await loom.other.ask('app.pause'); await sleep(300); assert.deepEqual(loom.log.light, ['freeze']);
  await loom.other.ask('app.resume'); await until(() => loom.log.lights.at(-1)?.size === 0.3, 4000, 'version 3');
  assert.equal(state().version, 3); assert.ok(!loom.log.light.includes('release'));
  // One that went in quietly, as the second check will do it.
  loom.core.apps.change(id, made(4), { repair: 'the count' }); await sleep(500); assert.equal(state().version, 3);
  await loom.other.ask('app.pause'); await loom.other.ask('app.resume'); await until(() => state().version === 4, 4000, 'version 4');
  await loom.other.ask('app.put-back', { app: id, version: 1 }); await until(() => state().version === 1 && !state().opening, 4000, 'version 1');
  assert.deepEqual(loom.core.apps.data(id), { v1: 1, v2: 1, v3: 1, v4: 1 });
  await loom.key('Escape'); await loom.home();
});
test('paused while it opens, it stays paused', async () => {
  forget(); await loom.other.ask('app.open', { app: calm }); await loom.other.ask('app.pause'); await isOpen(calm); await sleep(400);
  const n = loom.log.lights.length; await sleep(1200); assert.equal(loom.log.lights.length, n);
  await loom.other.ask('app.resume'); await until(() => loom.log.lights.length > n, 1500, 'light'); await loom.key('Escape'); await loom.home();
});
test('Escape right after opening, and opening again at once, leaves nothing behind', async () => {
  for (let i = 0; i < 6; i++) { await loom.other.ask('app.open', { app: i % 2 ? hang : calm }); await sleep(i * 40); await loom.key('Escape'); await loom.home(); }
  await sleep(900); assert.equal(require('./help.js').it.shell.contentView.children.length, 1, 'a page stayed in the window');
});
test('asking for the icons over an open app: Escape first puts them away, then closes the app', async () => {
  await loom.open(calm); await loom.other.ask('icons'); await shown(); await sleep(500); await loom.shot('icons-over-app');
  await loom.key('Escape'); await until(() => !state().icons, 1000, 'no icons'); assert.equal(state().app, calm);
  await loom.key('Escape'); await loom.home();
});
test('the window changes size: the close icon stays in its corner', async () => {
  const { it } = require('./help.js');
  await loom.open(calm); it.shell.setSize(1000, 700); await sleep(500);
  await loom.click(1000 - 40, 40); await loom.home(); it.shell.setSize(1280, 800); await sleep(300);
});
test('L12: words read at every hour, measured on the screen', async () => {
  // The colour of the letters against what lies between them, with the letters taken away and their shade left.
  const measure = async (wc, what, [x, y, w, h]) => {
    const box = [Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h)];
    const on = await loom.pixels(...box);
    const paint = (c) => wc.executeJavaScript(`void (document.querySelector('${what}').style.color = '${c}')`);
    await paint('transparent'); await sleep(150);
    const off = await loom.pixels(...box); await paint('');
    const text = (await wc.executeJavaScript(`getComputedStyle(document.querySelector('${what}')).color`)).match(/\d+/g).slice(0, 3).map(Number);
    const under = off.filter((c, i) => contrast(c, on[i]) > 1.6).map((c) => contrast(c, text)).sort((a, b) => a - b);
    assert.ok(under.length > 40, `no letters found (${under.length})`);
    return under[Math.floor(under.length * 0.05)];
  };
  const { it } = require('./help.js'), found = [], text = loom.make('Text', TEXT, []);
  for (const hour of [7, 10, 12, 14, 16, 17, 18, 19, 20, 23]) {
    await loom.at(hour);
    await loom.other.ask('icons'); await shown(); await sleep(900);
    const at = await loom.see(`(({ left, top, width, height }) => [left, top, width, height])(icons.lastChild.querySelector('span').getBoundingClientRect())`);
    const icon = await measure(loom.shelf().webContents, '.plus span', at);
    await loom.other.ask('icons', { show: false });
    await loom.open(text); await sleep(300);
    const view = it.shell.contentView.children.find((v) => v.webContents?.getURL() === 'loom-app:page');
    const app = [];
    for (const id of ['a', 'b']) app.push(await measure(view.webContents, `#${id}`, await view.webContents.executeJavaScript(`(({ left, top, width, height }) => [left, top, width, height])(${id}.getBoundingClientRect())`)));
    await loom.key('Escape'); await loom.home();
    found.push([hour, icon, ...app]);
  }
  loom.core.apps.remove(text); await loom.at(12);
  const note = found.map(([h, ...c]) => `${h}h ${c.map((v) => v.toFixed(1)).join('/')}`).join(', ');
  assert.ok(found.every(([, ...c]) => c.every((v) => v >= 4.5)), note);
  return { note };
});
test('another look changes icons and an open app without any code', async () => {
  const look = clean({ ...CLAY, type: { ...CLAY.type, size: 40 }, icons: { line: 3, size: 100, colour: [120, 255, 200] } }).look;
  loom.client.ask = ((ask) => (type, more) => (type === 'look' ? Promise.resolve({ look }) : ask.call(loom.client, type, more)))(loom.client.ask);
  await loom.key('Tab'); await shown(); await sleep(300);
  assert.deepEqual(await loom.see(`(() => { const s = getComputedStyle(icons.children[1].querySelector('svg')); return [s.width, s.stroke, getComputedStyle(document.documentElement).getPropertyValue('--stroke')]; })()`), ['100px', 'rgb(120, 255, 200)', '3']);
  await loom.shot('icons-other-look'); await loom.key('Escape'); await loom.home();
});
test('the core goes away: the app closes and nothing hangs', async () => {
  await loom.open(calm); await loom.stop(); await loom.home();
  await loom.key('Tab'); await sleep(200); assert.equal(state().icons, false);
});

run({ scene: false, before: async () => {
  await loom.start();
  calm = loom.make('Calm', breathing(0.5)); hang = loom.make('Hangs', page('for (;;);'));
} });
