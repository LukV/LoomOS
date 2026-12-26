'use strict';
// The app that is always there, in a real Electron with a real core and a fake AI. Compares the page with the files by plain code (K30).
//   xvfb-run -a npx electron --no-sandbox test/us.electron.js [folder for pictures]
// (--no-sandbox only for root in a container)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { app, BaseWindow } = require('electron');
const { serve } = require('../core/serve.js');
const { connect } = require('../core/client.js');
const { openUs } = require('../app/us/index.js');
const { CLAY } = require('../core/look.js');
const FakeAI = require('./fake-ai.js');

const pictures = process.argv.slice(2).filter((a) => !a.startsWith('-') && !a.endsWith('.js'))[0];
const EVIL = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>{{7*7}}';
const SECRET = 'sk-test-SECRET-1234567890', SECOND = 'sk-test-SECOND-1234567890';
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
app.on('window-all-closed', () => {});

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-us-')), world = path.join(dir, 'world'), socket = path.join(dir, 'run', 'core.sock');
  process.env.LOOMOS_KEY_FILE = path.join(dir, 'key');
  const log = [];
  const running = await serve({ socket, dir: world, ai: new FakeAI(), log: (l) => log.push(l) });
  const core = await connect({ socket }), other = await connect({ socket });
  const { core: inside } = running;
  await core.ask('key', { key: SECRET });
  inside.world.meet();
  inside.settleName('you', { name: 'Noor', say: 'noor' });
  inside.settleName('her', { name: 'Tamsin', say: 'TAM-zin' });
  const page = (n) => ({ name: 'Breathing', html: FakeAI.page(n), needs: ['thread'], checked: 'passed' });
  inside.apps.create(page(4), "I've been rushing all day.");
  inside.apps.setData('breathing', { rounds: 12, last: '2026-12-25' });
  inside.apps.change('breathing', page(6), { asked: "It's too fast." });
  inside.apps.beforeRun('breathing');
  inside.apps.create({ ...page(5), name: 'Reading' }, EVIL);
  fs.mkdirSync(path.join(world, 'aside'));
  fs.writeFileSync(path.join(world, 'aside', '2026-12-24-ab12-names.json'), `{"you": ${EVIL}`);

  const win = new BaseWindow({ width: 1280, height: 800, show: true });
  let closed = 0, view;
  const open = async ({ hour = 20, width = 1280, height = 800 } = {}) => {
    if (view) { win.contentView.removeChildView(view); view.webContents.close(); }
    win.setContentSize(width, height);
    view = openUs({ core, bounds: { x: 0, y: 0, width, height }, onClose: () => { closed++; }, hour });
    win.contentView.addChildView(view);
    view.webContents.on('console-message', (e) => console.log(`[page] ${e.message}`));
    await until('document.body?.dataset.ready === "yes"');
  };
  const js = (code) => view.webContents.executeJavaScript(code);
  const until = async (code) => { for (let i = 0; i < 100; i++) { if (await js(code).catch(() => false)) return; await wait(50); } throw new Error(`never true: ${code}`); };
  const press = (id) => js(`[...document.querySelectorAll('button')].find((b) => b.dataset.id === ${JSON.stringify(id)}).click()`);
  const picture = async (name, down = 0) => { if (pictures) { await js(`document.getElementById('page').scrollTop = ${down}`); await wait(250); fs.writeFileSync(path.join(pictures, `${name}.png`), (await view.webContents.capturePage()).toPNG()); } };
  const text = () => js('document.documentElement.textContent + [...document.querySelectorAll("input")].map((i) => i.value).join()');
  const ids = () => js('[...document.querySelectorAll("[data-item]")].map((e) => e.dataset.item)');
  const disk = () => fs.readdirSync(world, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(world, path.join(e.parentPath, e.name))).sort();
  // The page against the folder and against `know`.
  const compare = async () => {
    const { items } = await other.ask('know');
    const seen = await js(`[...document.querySelectorAll("[data-item]")].map((e) => [e.dataset.item, e.querySelector('time')?.dateTime ?? null, e.querySelector('.value').textContent, e.querySelector('small').textContent, Boolean(e.querySelector('button'))])`);
    assert.deepEqual(seen.map((s) => s[0]).sort(), items.map((i) => i.id).sort());
    for (const i of items) {
      const [, time, value, under, button] = seen.find((s) => s[0] === i.id);
      assert.ok(value === i.value || value === `“${i.value}”` || time === i.value, i.id);
      assert.ok(under.includes(i.label) && (under.includes(i.from) || time === i.from), i.id);
      assert.equal(button, i.forget, i.id);
    }
    await js('document.getElementById("files").open = true; for (const d of document.querySelectorAll("#list details")) d.open = true');
    await until('[...document.querySelectorAll("#list pre")].every((p) => p.textContent)');
    const shown = await js('[...document.querySelectorAll("#list details")].map((d) => [d.dataset.file, d.querySelector("pre").textContent])');
    assert.deepEqual(shown.map((s) => s[0]).sort(), disk());
    for (const [f, t] of shown) assert.equal(t, fs.readFileSync(path.join(world, f), 'utf8'), f);
    await picture(`us-files-${shown.length}`, 700);
    await js('document.getElementById("files").open = false');
    return items.length;
  };
  // L12: the text against the pixels of the room it stands on, everywhere in the column where text can be, at every hour.
  // And there is no text outside that column.
  // The letters themselves, not the invisible edge of a button around them, within the part that reads() measures.
  const beside = () => js(`(() => { const k = document.getElementById('know').getBoundingClientRect(), walk = document.createTreeWalker(document.getElementById('page'), NodeFilter.SHOW_TEXT), out = [], part = document.createRange();
    for (let n; (n = walk.nextNode());) { part.selectNodeContents(n); if ([...part.getClientRects()].some((r) => r.width && (r.left < k.left - 8 || r.right > k.right + 8))) out.push(n.textContent.trim().slice(0, 60)); }
    return out.filter(Boolean); })()`);
  const reads = () => js(`(() => {
    const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const cv = document.getElementById('room'), g = cv.getContext('2d'), k = document.getElementById('know').getBoundingClientRect(), px = g.getImageData(k.left - 8, 0, k.width + 16, cv.height - 100).data;
    let least = 99;
    for (const sel of ['h1', 'small']) { const t = lum(getComputedStyle(document.querySelector(sel)).color.match(/[\\d.]+/g).slice(0, 3).map(Number));
      for (let i = 0; i < px.length; i += 4 * 997) { const b = lum([px[i], px[i + 1], px[i + 2]]); least = Math.min(least, (Math.max(t, b) + .05) / (Math.min(t, b) + .05)); } }
    return least; })()`);

  const done = [];
  const check = async (name, work) => { const more = await work(); done.push(name); console.log(`ok ${name}${more ? ` (${more})` : ''}`); };

  await open();
  await picture('us-20');
  await picture('us-20-below', 9999);
  await check('K30: the page, know and the files are the same', async () => `${await compare()} items, ${disk().length} files`);
  await check('text from the world never runs', async () => { assert.equal(await js('typeof window.hacked'), 'undefined'); assert.equal(await js('document.querySelectorAll("main img, main script").length'), 0); assert.ok((await text()).includes(EVIL)); });
  await check('the key appears nowhere', async () => { assert.ok(!/SECRET/.test(await text())); });
  await check('the page can ask for nothing else, and gets nowhere', async () => {
    assert.deepEqual(await js('[typeof require, typeof process, Object.keys(window.loomos).join()]'), ['undefined', 'undefined', 'ask,onChanged']);
    assert.match((await js('window.loomos.ask("pack", {})')).error, /do not know/);
    assert.match((await js('window.loomos.ask("forget.sure", { what: "you.name" })')).error, /Not asked/);
    assert.equal(await js('fetch("https://example.org").then(() => "out", () => "stopped")'), 'stopped');
    assert.equal(await js('fetch("file:///etc/passwd").then(() => "out", () => "stopped")'), 'stopped');
    const before = view.webContents.getURL();
    await js('location.href = "https://example.org"; window.open("https://example.org"); 0');
    await wait(200);
    assert.equal(view.webContents.getURL(), before);
  });
  await check('forget asks once, and then it is gone everywhere', async () => {
    await press('you.name');
    await until('document.querySelector(".ask")');
    await picture('us-asking');
    assert.match(await text(), /cannot be undone/);
    await press('you.name?no');
    assert.equal(inside.world.names.you.name, 'Noor');
    await press('you.name');
    await until('document.querySelector(".ask")');
    await press('you.name?yes');
    await until('!document.querySelector("[data-item=\\"you.name\\"]")');
    assert.deepEqual(inside.world.find('noor'), []);
    assert.ok(!(await other.ask('know')).items.some((i) => i.id === 'you.name'));
    assert.ok(!/Noor/.test(await text()));
    await compare();
  });
  await check('forgotten in the terminal is gone from the page', async () => {
    await other.ask('forget', { what: 'apps/reading', sure: true });
    await until('!document.querySelector("[data-item^=\\"apps/reading\\"]")');
    assert.deepEqual(inside.world.find('7*7').filter((f) => !f.startsWith('aside/')), []);
    await compare();
  });
  await check('the key is replaced and never shown', async () => {
    await press('key');
    await until('document.querySelector("input")');
    assert.equal(await js('document.querySelector("input").type'), 'password');
    await js(`document.querySelector("input").value = ${JSON.stringify(SECOND)}`);
    inside.settleName('you', { name: 'Ada' });     // a change meanwhile does not throw away what is being typed
    await until('document.querySelector("[data-item=\\"you.name\\"]")');
    assert.equal(await js('document.querySelector("input").value'), SECOND);
    await js('document.querySelector("input").value = "x"');
    await press('key?yes');
    await until('/look like a key/.test(document.getElementById("note").textContent)');
    assert.equal(fs.readFileSync(process.env.LOOMOS_KEY_FILE, 'utf8').trim(), SECRET);
    await js(`document.querySelector("input").value = ${JSON.stringify(SECOND)}`);
    await press('key?yes');
    await until('!document.querySelector("input")');
    assert.equal(fs.readFileSync(process.env.LOOMOS_KEY_FILE, 'utf8').trim(), SECOND);
    assert.ok(!/SECOND|SECRET/.test(await text() + JSON.stringify(log) + disk().map((f) => fs.readFileSync(path.join(world, f), 'utf8')).join()));
  });
  await check('Escape closes it, and the corner of the close icon stays free', async () => {
    view.webContents.focus();
    view.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    for (let i = 0; i < 40 && !closed; i++) await wait(50);
    assert.equal(closed, 1);
    for (const width of [1280, 420]) {
      await open({ width });
      assert.deepEqual(await js('[...document.querySelectorAll("h1, h2, p, li, button, summary")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth - 80; }).map((e) => e.textContent)'), []);
    }
  });
  await picture('us-narrow');
  const ink = (c) => [c, c, c], INK = { rest: ink([60, 40, 40]), you: ink([0, 90, 110]), her: ink([170, 60, 0]) };   // or it would not be seen on white, and be replaced
  await check('K29, L12: it follows the look, and reads at every hour with every look', async () => {
    let least = 99;
    const looks = { clay: CLAY,
      tech: { ...CLAY, room: { day: [[6, [58, 104, 112], [30, 66, 74], 0.6], [12, [52, 100, 108], [26, 60, 68], 0.6], [20, [20, 50, 58], [10, 28, 34], 1], [24, [8, 22, 26], [3, 10, 13], 1]] }, type: { ...CLAY.type, family: 'monospace' } },
      white: { ...CLAY, room: { day: [[0, [255, 255, 255], [255, 255, 255], 0], [24, [255, 255, 255], [255, 255, 255], 0]] }, light: INK, dark: INK, type: { ...CLAY.type, size: 60 } },
      harsh: { ...CLAY, room: { day: [[0, [255, 255, 255], [0, 0, 0], 0], [24, [0, 0, 0], [255, 255, 255], 0]] } },
      broken: { room: 'x', type: { size: -4 } } };
    for (const [name, look] of Object.entries(looks)) {
      fs.writeFileSync(path.join(world, 'look/versions/1.json'), JSON.stringify(look));
      inside.world.loadLook(true);
      for (const hour of [0, 6, 9, 12, 15, 17, 18.5, 20, 23]) {
        await open({ hour });
        const r = await reads();
        assert.deepEqual(await beside(), [], `${name}: text beside the column that was measured`);
        assert.ok(r >= 4.5, `${name} at ${hour}: ${r}`);
        least = Math.min(least, r);
        if ((name === 'clay' && [12, 17, 23].includes(hour)) || (hour === 20 && name !== 'broken')) { await picture(`us-${name}-${hour}`); if (name === 'white') await picture('us-white-below', 9999); }
      }
    }
    return `45 times, least contrast ${least.toFixed(1)}`;
  });
  await check('a world where everything was forgotten', async () => {
    fs.writeFileSync(path.join(world, 'look/versions/1.json'), JSON.stringify(CLAY));
    inside.world.loadLook(true);
    for (const i of (await other.ask('know')).items.filter((x) => x.forget)) await other.ask('forget', { what: i.id, sure: true }).catch(() => {});
    await open({ hour: 17 });
    await compare();
    await picture('us-empty');
  });
  view.webContents.close();
  await wait(100);
  assert.equal(core.listenerCount('*'), 0);
  await running.stop();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`${done.length} of ${done.length} passed`);
}
app.whenReady().then(run).then(() => app.exit(0), (err) => { console.error(err); app.exit(1); });
