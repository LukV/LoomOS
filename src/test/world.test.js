'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fork } = require('node:child_process');
const { World } = require('../core/world.js');
const { Apps } = require('../core/apps.js');
const { CLAY, clean, contrast } = require('../core/look.js');
const { folder, json, sleep } = require('./help.js');
const { page } = require('./fake-ai.js');

const made = (s = 4) => ({ name: 'Breathing', html: page(s), needs: ['thread'], checked: 'passed' });
function lived(dir) {
  const world = new World(dir), apps = new Apps(world);
  world.meet();
  world.settleName('you', { name: 'Noor', say: 'noor' });
  world.settleName('her', { name: 'Tamsin', say: 'TAM-zin' });
  apps.create(made(4), 'I am always rushing');
  apps.setData('breathing', { rounds: 3 });
  apps.change('breathing', made(6), { asked: 'too fast' });
  apps.beforeRun('breathing');
  return { world, apps };
}

test('a new world has the files of the spec, for this user only', (t) => {
  const dir = path.join(folder(t), 'world');
  const w = new World(dir);
  assert.deepEqual(w.files().map((f) => f.path).sort(), ['look/look.json', 'look/versions/1.json', 'names.json', 'voice.json', 'world.json']);
  assert.equal(json(dir, 'world.json').state, 'awake');
  assert.equal(json(dir, 'voice.json').id, null);
  assert.equal(json(dir, 'voice.json').description, require('../../experiments/listening-test/character.js').VOICE);
  assert.deepEqual(json(dir, 'look/versions/1.json'), CLAY);
  assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
  for (const f of w.files()) assert.equal(fs.statSync(path.join(dir, f.path)).mode & 0o777, 0o600);
  assert.deepEqual(w.missing, []);
  assert.equal(w.isEmpty, true);
});

test('Clay has the numbers of the reference', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../spec/look-reference.html'), 'utf8');
  const js = JSON.stringify;
  const night = JSON.parse(html.match(/const NIGHT=(\[.*?\]);/)[1].replace(/(?<![\d])\.(\d)/g, '0.$1'));
  const day = JSON.parse(`${html.match(/clay:\{day:(\[.*?),\.\.\.NIGHT\]/)[1]}]`.replace(/(?<![\d])\.(\d)/g, '0.$1'));
  assert.equal(js(CLAY.room.day), js([...day, ...night]));
  const set = (name) => JSON.parse(html.match(new RegExp(`const ${name}=(\\{.*?\\});`))[1].replace(/(\w+):/g, '"$1":'));
  assert.equal(js(CLAY.light), js(set('GOLD')));
  assert.equal(js(CLAY.dark), js(set('EMBER')));
});

test('an absurd look never gets through (W21, L12, L13)', () => {
  assert.deepEqual(clean(CLAY), { look: CLAY, replaced: [] });
  const white = [255, 255, 255];
  const bad = [null, 7, 'x', [], {}, { room: null }, { room: { day: 'never' } }, { room: { day: [[0, white, white, 0]] } }, { room: { day: [[1], [24]] } },
    { light: { rest: [white, white, white], you: [white, white, white], her: [white, white, white] } }, { lines: { count: 1e9, thinnest: -1 } },
    { lines: { count: NaN } }, { movement: { speed: Infinity } }, { type: { onDark: white, onLight: white } }, { type: { family: 'x;} body{display:none' } },
    { type: { size: 0 } }, { icons: { size: 1, colour: [300, 0, 0] } }, { lines: { thinnest: 4, thickest: 0.3 } }, { type: { family: null } }, { light: { you: CLAY.light.her } }];
  assert.equal(bad.length, 20);
  for (const b of bad) {
    const { look } = clean(b);
    assert.deepEqual(clean(look).replaced, []);
    assert.ok(contrast(look.type.onDark, look.type.onLight) >= 12);
    assert.notDeepEqual(look.light.you, look.light.her);
  }
});

test('a sure spelling is not changed by what she hears', (t) => {
  const w = new World(path.join(folder(t), 'world'));
  w.settleName('you', { name: 'Sara', say: 'SAH-ra' });
  assert.equal(w.names.you.spelling, 'guess');
  w.settleName('you', { name: 'Sarah', typed: true });
  assert.deepEqual(w.names.you, { name: 'Sarah', say: 'SAH-ra', spelling: 'sure' });
  assert.equal(w.settleName('you', { name: 'Sara' }).kept, true);
  assert.equal(new World(w.dir).names.you.name, 'Sarah');
  w.settleName('you', { name: 'Ben', another: true });
  assert.deepEqual(w.names.you, { name: 'Ben', say: null, spelling: 'guess' });
  for (const name of ['', ' ', 'x'.repeat(61), 'a\nb\u0007', '<b>']) assert.throws(() => w.settleName('you', { name }), { code: 'bad-value' });
});

test('K10: every file damaged or gone in turn, and nothing else is lost', (t) => {
  const base = folder(t);
  lived(path.join(base, 'good')).apps.flush();
  const all = new World(path.join(base, 'good')).files().map((f) => f.path);
  assert.equal(all.length, 10);
  for (const damage of ['', '{"half', '\u0000\u0000', '[]', null]) for (const f of all) {
    const dir = path.join(base, 'one');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.cpSync(path.join(base, 'good'), dir, { recursive: true });
    const page1 = f.endsWith('.html');
    if (damage === null) fs.rmSync(path.join(dir, f));
    else if (page1) continue;     // any text is a page: the first check judges those
    else fs.writeFileSync(path.join(dir, f), damage);
    const w = new World(dir), a = new Apps(w);
    const about = `${f} with ${JSON.stringify(damage)}`;
    // What an app keeps has no fixed shape, so [] is fine there. When it is gone altogether nothing shows that it was there.
    const silent = /data\.json|before-/.test(f) && (damage === null || damage === '[]');
    if (!silent) assert.ok(w.missing.length >= 1, `nothing missed: ${about}`);
    if (damage !== null && !silent) assert.equal(fs.readdirSync(path.join(dir, 'aside')).length, 1, `not set aside: ${about}`);
    if (f !== 'names.json') assert.equal(w.names.you.name, 'Noor', about);
    if (f !== 'world.json') assert.equal(w.world.id, json(base, 'good', 'world.json').id, about);
    assert.equal(w.hasMet, true, about);
    assert.equal(a.list().length, 1, about);
    assert.equal(a.get('breathing').current, page1 && f.includes('/2/') ? 1 : 2, about);
    if (!page1) { assert.equal(a.page('breathing', 1), page(4), about); assert.equal(a.page('breathing', 2), page(6), about); }
    if (!f.endsWith('data.json')) assert.deepEqual(a.data('breathing'), { rounds: 3 }, about);
    assert.deepEqual(new World(dir).missing.filter((m) => m.file === f), [], `told twice: ${about}`);
  }
});

test('a damaged world.json does not wake a world that has moved', (t) => {
  const dir = path.join(folder(t), 'world');
  new World(dir).setState('asleep');
  fs.appendFileSync(path.join(dir, 'world.json'), 'x');
  assert.equal(new World(dir).world.state, 'asleep');
});

test('W8: a newer world is refused untouched, an older one is copied first', (t) => {
  const base = folder(t), dir = path.join(base, 'world');
  lived(dir).apps.flush();
  const raw = json(dir, 'world.json');
  fs.writeFileSync(path.join(dir, 'world.json'), JSON.stringify({ ...raw, format: 2 }));
  fs.writeFileSync(path.join(dir, '.new-x'), 'half');
  const before = fs.readdirSync(dir, { recursive: true }).map((f) => [f, fs.statSync(path.join(dir, f)).mtimeMs]);
  assert.throws(() => new World(dir), { code: 'newer-world' });
  assert.deepEqual(fs.readdirSync(dir, { recursive: true }).map((f) => [f, fs.statSync(path.join(dir, f)).mtimeMs]), before);

  fs.writeFileSync(path.join(dir, 'world.json'), JSON.stringify({ ...raw, format: 0 }));
  assert.throws(() => new World(dir), { code: 'older-world' });
  const steps = { 0: (w) => fs.writeFileSync(w.file('world.json'), JSON.stringify(raw)) };
  assert.equal(new World(dir, { steps }).world.format, 1);
  assert.equal(json(`${dir}.format-0`, 'world.json').format, 0);
  assert.equal(json(`${dir}.format-0`, 'names.json').you.name, 'Noor');
});

test('K14 in small: change and put back ten times, byte for byte, with all data', (t) => {
  const w = new World(path.join(folder(t), 'world')), a = new Apps(w);
  a.create(made(4), 'rushing');
  for (let i = 0; i < 10; i++) {
    const was = a.get('breathing').current, html = a.page('breathing');
    a.setData('breathing', { [`f${i}`]: i });
    a.change('breathing', made(10 + i), { asked: `change ${i}` });
    a.beforeRun('breathing');
    assert.equal(json(w.dir, `apps/breathing/before-${i + 2}.json`)[`f${i}`], i);
    assert.equal(a.putBack('breathing').now, was);   // to where they were, also after an earlier put back
    assert.equal(a.page('breathing'), html);
    assert.equal(a.putBack('breathing', i + 2).now, i + 2);
    if (i % 2) a.putBack('breathing');
  }
  a.flush();
  const again = new Apps(new World(w.dir));
  assert.deepEqual(Object.keys(again.data('breathing')), Array.from({ length: 10 }, (_, i) => `f${i}`));
  assert.equal(again.get('breathing').versions.length, 11);
});

test('an app cannot keep more than 256 KB or a page of more than 200 KB', (t) => {
  const a = new Apps(new World(path.join(folder(t), 'world')));
  a.create(made(), 'x');
  assert.throws(() => a.setData('breathing', 'x'.repeat(256 * 1024)), { code: 'too-large' });
  assert.throws(() => a.change('breathing', { ...made(), html: 'x'.repeat(200 * 1024 + 1) }), { code: 'too-large' });
  assert.equal(a.get('breathing').versions.length, 1);
});

// K8 in small. Killing the process is not cutting the power: the order of writes and fsync is what covers the rest.
test('K8: killed at 50 random moments while saving, nothing that was settled is lost', { timeout: 60_000 }, async (t) => {
  const base = folder(t);
  let halves = 0, sure = 0;
  const round = async (i) => {
    const dir = path.join(base, String(i));
    const child = fork(path.join(__dirname, 'saver.js'), [dir], { silent: true });
    const seen = { name: null, versions: 0, data: null, apps: 0 };
    child.on('message', (m) => Object.assign(seen, m));
    await new Promise((ok) => child.once('message', ok));
    await sleep(Math.random() * 120);
    await new Promise((ok) => { child.once('close', ok); child.kill('SIGKILL'); });
    if (fs.readdirSync(dir, { recursive: true }).some((f) => f.includes('.new-'))) halves++;
    const w = new World(dir), a = new Apps(w);
    assert.deepEqual(w.missing, []);
    assert.deepEqual(w.files().filter((f) => /\.new-|aside/.test(f.path)), []);
    if (seen.name !== null) { sure++; assert.ok(Number(w.names.you.name.slice(1)) >= seen.name, `name ${w.names.you.name} after ${seen.name}`); }
    assert.ok(a.list().length >= seen.apps);
    if (seen.versions) {
      const app = a.get('breathing');
      assert.ok(app.versions.length >= seen.versions);
      for (const v of app.versions) assert.equal(a.page('breathing', v.n), page(v.n));
    }
    if (seen.data !== null) assert.ok(a.data('breathing').n >= seen.data);
  };
  for (let i = 0; i < 50; i += 5) await Promise.all([0, 1, 2, 3, 4].map((j) => round(i + j)));
  t.diagnostic(`${sure} of 50 were killed after something was settled, ${halves} left a half-written file`);
  assert.ok(sure >= 25);
});
