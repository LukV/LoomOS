'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const H = require('./help.js');
const { page } = require('./fake-ai.js');
const { World } = require('../core/world.js');
const { Apps } = require('../core/apps.js');
const { CLAY } = require('../core/look.js');
const age = require('../core/age.js');
const tar = require('../core/tar.js');
const { pack, unpack } = require('../core/pack.js');

const PASS = 'correct hörse 9';
const quick = { work: 4 };     // the real one takes a second and 256 MB each time
const made = (s) => ({ name: 'Breathing', html: page(s), needs: ['thread'], checked: 'passed' });

// A world with something of everything, and a look and voice that are not the first ones.
function lived(dir) {
  const w = new World(dir), a = new Apps(w);
  w.meet();
  w.settleName('you', { name: 'Zoë', say: 'ZO-ee' });
  w.settleName('her', { name: 'Tamsin', say: 'TAM-zin' });
  a.create(made(4), 'Zoë is always rushing');
  a.setData('breathing', { rounds: 3, note: '☕ quiet' });
  a.change('breathing', made(6), { asked: 'too fast' });
  a.beforeRun('breathing');
  a.create({ ...made(5), name: 'Reading' }, 'I read at night');
  a.setData('reading', { pages: 7 });
  a.change('reading', made(9), { asked: 'softer please' });
  a.beforeRun('reading');
  a.flush();
  w.setVoiceId('voice_example');
  const look = structuredClone(CLAY);
  look.room.day[0][1] = [10, 60, 90]; look.type.size = 26;
  fs.writeFileSync(path.join(dir, 'look/versions/2.json'), JSON.stringify(look));
  fs.writeFileSync(path.join(dir, 'look/look.json'), JSON.stringify({ current: 2, versions: [w.looks.versions[0], { n: 2, made: w.stamp(), asked: 'more like the sea' }] }));
  return new World(dir);
}
const tree = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory())
  .map((e) => { const p = path.join(e.parentPath || e.path, e.name); return [path.relative(dir, p), fs.readFileSync(p).toString('base64')]; }).sort());
const code = (c) => (e) => { assert.equal(e.code, c, e.stack); return true; };
const real = (program, pass, ...args) => spawnSync('python3', ['-I', path.join(__dirname, 'age.py'), pass, program, ...args], { timeout: 30_000 });
const AGES = ['/usr/bin/age', '/usr/local/bin/age'].filter((p) => fs.existsSync(p));

test('K20, K29: packed and unpacked on a clean folder, everything is identical, look and voice too', async (t) => {
  const dir = H.folder(t), file = path.join(dir, 'her.loom');
  const before = lived(path.join(dir, 'one'));
  fs.writeFileSync(path.join(dir, 'one', '.DS_Store'), 'left by a Mac');
  const r = await pack({ dir: before.dir, file, passphrase: PASS });
  assert.deepEqual(r, { file, bytes: fs.statSync(file).size });
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  await unpack({ dir: path.join(dir, 'two'), file, passphrase: PASS });
  fs.rmSync(path.join(dir, 'one', '.DS_Store'));
  assert.deepEqual(tree(path.join(dir, 'two')), tree(path.join(dir, 'one')));
  const after = new World(path.join(dir, 'two')), apps = new Apps(after);
  assert.deepEqual([after.look, after.voice, after.names, after.missing], [before.look, before.voice, before.names, []]);
  assert.equal(after.look.type.size, 26);
  assert.equal(apps.page('breathing', 1), page(4));
  assert.deepEqual(apps.data('breathing'), { rounds: 3, note: '☕ quiet' });
  assert.deepEqual(fs.readdirSync(dir).sort(), ['her.loom', 'one', 'two']);
  assert.equal(fs.readFileSync(file).includes('Tamsin'), false);
});

test('the ordinary age tool opens it, and she opens what age and tar made', { skip: AGES.length === 0 && 'age is not installed' }, async (t) => {
  const dir = H.folder(t), file = path.join(dir, 'her.loom');
  lived(path.join(dir, 'world'));
  await pack({ dir: path.join(dir, 'world'), file, passphrase: PASS });
  for (const [i, program] of AGES.entries()) {
    const out = path.join(dir, `out${i}`);
    fs.mkdirSync(out);
    assert.equal(real(program, PASS, '-d', '-o', path.join(out, 'x.tar'), file).status, 0, program);
    execFileSync('tar', ['-xf', path.join(out, 'x.tar'), '-C', out]);
    assert.deepEqual(tree(path.join(out, 'world')), tree(path.join(dir, 'world')));
    execFileSync('tar', ['-cf', path.join(out, 'y.tar'), '-C', dir, 'world']);
    assert.equal(real(program, PASS, '-p', '-o', path.join(out, 'y.loom'), path.join(out, 'y.tar')).status, 0, program);
    await unpack({ dir: path.join(out, 'again'), file: path.join(out, 'y.loom'), passphrase: PASS });
    assert.deepEqual(tree(path.join(out, 'again')), tree(path.join(dir, 'world')));
  }
  t.diagnostic(`tried with ${AGES.map((p) => `${p} ${execFileSync(p, ['--version'], { encoding: 'utf8' }).trim()}`).join(' and ')}`);
});

test('the sizes around a chunk of the age format', async () => {
  for (const n of [0, 1, 65535, 65536, 65537, 131072]) {
    const plain = Buffer.alloc(n, 7);
    const sealed = await age.encrypt(plain, 'x', { work: 2 });
    assert.ok((await age.decrypt(sealed, 'x')).equals(plain));
    if (n > 65536) await assert.rejects(age.decrypt(sealed.subarray(0, sealed.length - (n - 65536) - 16), 'x'), code('damaged-file'));   // cut exactly after a chunk
  }
});

test('W15: a wrong passphrase, a damaged or a foreign file changes nothing', async (t) => {
  const dir = H.folder(t), file = path.join(dir, 'her.loom'), here = path.join(dir, 'here');
  lived(path.join(dir, 'world'));
  await pack({ dir: path.join(dir, 'world'), file, passphrase: PASS, ...quick });
  lived(here).setState('asleep');
  const before = tree(here), good = fs.readFileSync(file);
  await assert.rejects(unpack({ dir: here, file, passphrase: 'another one' }), code('wrong-passphrase'));
  await assert.rejects(unpack({ dir: here, file, passphrase: '' }), code('bad-value'));
  await assert.rejects(unpack({ dir: here, file: path.join(dir, 'none'), passphrase: PASS }), code('no-file'));
  await assert.rejects(unpack({ dir: here, file: dir, passphrase: PASS }), code('not-a-world'));
  const wrong = path.join(dir, 'wrong');
  const spots = [0, 30, 50, 70, 100, 130, 140, 200, 5000, good.length - 1, ...Array.from({ length: 40 }, () => Math.floor(Math.random() * good.length))];
  const all = [...spots.map((at) => { const b = Buffer.from(good); b[at] ^= 1; return b; }), ...[0, 20, 150, 170, 5000, good.length - 1].map((n) => good.subarray(0, n)), Buffer.concat([good, good]), Buffer.from('hello')];
  for (const b of all) {
    fs.writeFileSync(wrong, b);
    await assert.rejects(unpack({ dir: here, file: wrong, passphrase: PASS }), (e) => { assert.ok(['wrong-passphrase', 'damaged-file', 'not-a-world'].includes(e.code), e.stack); return true; });
  }
  assert.deepEqual(tree(here), before);
  const hungry = Buffer.from(good.toString('latin1').replace(/^(-> scrypt \S+) \d+/m, '$1 30'), 'latin1');
  fs.writeFileSync(wrong, hungry);
  await assert.rejects(unpack({ dir: here, file: wrong, passphrase: PASS }), code('damaged-file'));
});

test('W14: hostile archives are refused before anything is touched', async (t) => {
  const dir = H.folder(t), file = path.join(dir, 'x.loom'), here = path.join(dir, 'here');
  lived(here).setState('asleep');
  const before = tree(here);
  const world = JSON.stringify({ format: 1, id: 'x', met: null, state: 'awake' });
  const base = [{ path: 'world/world.json', content: Buffer.from(world) }];
  const plus = (p, content = 'x') => tar.write([...base, { path: p, content: Buffer.from(content) }]);
  // Changes a header in the second entry and makes its checksum right again.
  const header = (edit) => {
    const b = Buffer.from(plus('world/evil')), h = b.subarray(1024, 1536);
    edit(h);
    let n = 0;
    for (let i = 0; i < 512; i++) n += i >= 148 && i < 156 ? 32 : h[i];
    h.write(`${n.toString(8).padStart(6, '0')}\0 `, 148);
    return b;
  };
  const kind = (c) => header((h) => { h[156] = c.charCodeAt(0); h.write('/etc/passwd\0', 157); });
  const list = {
    absolute: plus('/etc/evil'), up: plus('world/../../evil'), 'up at the end': plus('world/apps/..'), dot: plus('world/./evil'), empty: plus('world//evil'), outside: plus('evil'),
    beside: plus('worldly/evil'), backslash: plus('world/..\\evil'), colon: plus('world/C:evil'), hidden: plus('world/.arriving/x'), unfinished: plus('world/.new-1'), control: plus('world/a\nb'),
    twice: plus('world/world.json'), 'twice on a Mac': plus('world/World.json'), 'a file as folder': plus('world/world.json/x'),
    symlink: kind('2'), hardlink: kind('1'), device: kind('3'), pipe: kind('6'), 'long name of GNU': kind('L'), 'pax header': kind('x'),
    'larger than the file': header((h) => h.write('77777777777\0', 124)), 'a negative size': header((h) => h.write('-0000000001\0', 124)), 'a size in another notation': header((h) => { h[124] = 0x80; }),
    'not text': header((h) => { h[2] = 0xff; }), 'a wrong checksum': (() => { const b = Buffer.from(base[0].content.length ? plus('world/evil') : ''); b[1030] ^= 1; return b; })(),
    'no end': plus('world/evil').subarray(0, 2048), 'something after the end': Buffer.concat([plus('world/evil'), Buffer.from('x')]),
    'no world': tar.write([{ path: 'world/names.json', content: Buffer.from('{}') }]), nothing: tar.write([]), 'not tar': Buffer.from('hello'),
    'a world of nonsense': tar.write([{ path: 'world/world.json', content: Buffer.from('{"format":1}') }]),
  };
  for (const [name, archive] of Object.entries(list)) {
    fs.writeFileSync(file, await age.encrypt(archive, PASS, { work: 2 }));
    await assert.rejects(unpack({ dir: here, file, passphrase: PASS }), code('not-a-world'), name);
    assert.deepEqual(tree(here), before, name);
  }
  fs.writeFileSync(file, await age.encrypt(tar.write([{ path: 'world/world.json', content: Buffer.from(world.replace('1', '2')) }]), PASS, { work: 2 }));
  await assert.rejects(unpack({ dir: here, file, passphrase: PASS }), code('newer-world'));
  fs.truncateSync(file, 400 * 1024 * 1024);
  await assert.rejects(unpack({ dir: here, file, passphrase: PASS }), code('too-large'));
  assert.deepEqual(tree(here), before);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['here', 'x.loom']);
  t.diagnostic(`${Object.keys(list).length + 2} archives`);
});

test('pack refuses what it cannot do well, and leaves no file behind', async (t) => {
  const dir = H.folder(t), world = path.join(dir, 'world'), file = path.join(dir, 'her.loom');
  lived(world);
  const job = { dir: world, file, passphrase: PASS, ...quick };
  await assert.rejects(pack({ ...job, passphrase: 'short' }), code('bad-value'));
  await assert.rejects(pack({ ...job, file: 'her.loom' }), code('bad-value'));
  await assert.rejects(pack({ ...job, file: path.join(world, 'her.loom') }), code('bad-value'));
  await assert.rejects(pack({ ...job, file: path.join(dir, 'nowhere', 'her.loom') }), code('no-file'));
  fs.symlinkSync('/etc/passwd', path.join(world, 'link'));
  await assert.rejects(pack(job), code('bad-value'));
  fs.rmSync(path.join(world, 'link'));
  const old = process.env.LOOMOS_KEY_FILE;
  process.env.LOOMOS_KEY_FILE = path.join(world, 'key');
  try { await assert.rejects(pack(job), code('bad-value')); } finally { if (old === undefined) delete process.env.LOOMOS_KEY_FILE; else process.env.LOOMOS_KEY_FILE = old; }
  // W12: the world changes under its hands
  const packing = pack(job);
  fs.writeFileSync(path.join(world, 'names.json'), '{}');
  await assert.rejects(packing, code('not-the-same'));
  assert.deepEqual(fs.readdirSync(dir), ['world']);
  await pack(job);
  const bytes = fs.readFileSync(file);
  await assert.rejects(pack(job), code('exists'));      // an earlier backup is never overwritten
  assert.ok(fs.readFileSync(file).equals(bytes));
});

test('K20: a full disk changes nothing, for packing and unpacking', async (t) => {
  const disk = H.folder(t), dir = H.folder(t);
  const mounted = spawnSync('mount', ['-t', 'tmpfs', '-o', 'size=128k', 'tmpfs', disk]);
  if (mounted.status !== 0) return t.skip('not run, because a small disk can only be made as root');
  try {
    lived(path.join(dir, 'world'));
    fs.writeFileSync(path.join(dir, 'world', 'apps/breathing/versions/1/index.html'), 'x'.repeat(150_000));
    const file = path.join(dir, 'her.loom');
    await assert.rejects(pack({ dir: path.join(dir, 'world'), file: path.join(disk, 'her.loom'), passphrase: PASS, ...quick }), code('full'));
    assert.deepEqual(fs.readdirSync(disk), []);
    await pack({ dir: path.join(dir, 'world'), file, passphrase: PASS, ...quick });
    const here = path.join(disk, 'world');
    new World(here).setState('asleep');
    const before = tree(here);
    await assert.rejects(unpack({ dir: here, file, passphrase: PASS }), code('full'));
    assert.deepEqual(tree(here), before);
    assert.deepEqual(new World(here).missing, []);
    // The folder itself may be a disk of its own, as on the stick.
    fs.rmSync(here, { recursive: true });
    fs.writeFileSync(path.join(dir, 'world', 'apps/breathing/versions/1/index.html'), page(4));
    await pack({ dir: path.join(dir, 'world'), file: `${file}2`, passphrase: PASS, ...quick });
    new World(disk);
    await unpack({ dir: disk, file: `${file}2`, passphrase: PASS });
    assert.deepEqual(tree(disk), tree(path.join(dir, 'world')));
  } finally { spawnSync('umount', [disk]); }
});

test('through the core: pack, leave, unpack elsewhere, greeted there. The key is in none of it (W3, W12 to W14)', async (t) => {
  const old = process.env.LOOMOS_KEY_FILE, dir = H.folder(t), secret = 'sk-test-SECRET-1234567890';
  process.env.LOOMOS_KEY_FILE = path.join(dir, 'key');
  t.after(() => { if (old === undefined) delete process.env.LOOMOS_KEY_FILE; else process.env.LOOMOS_KEY_FILE = old; });
  const one = await H.core(t), file = path.join(dir, 'her.loom');
  await one.me.ask('key', { key: secret });
  await one.me.ask('begin');
  await one.me.talk('call me Noor');
  await one.me.ask('pack', { file, passphrase: PASS });
  await one.me.talk('call me Nora');
  await assert.rejects(one.me.ask('sleep'), { code: 'changed' });
  fs.rmSync(file);
  await one.me.ask('pack', { file, passphrase: PASS });
  await one.me.ask('sleep');
  assert.equal(H.json(one.world, 'world.json').state, 'asleep');
  const inside = await age.decrypt(fs.readFileSync(file), PASS);
  assert.ok(inside.includes('Nora') && !inside.includes('SECRET') && !inside.includes('core.log'));

  const two = await H.core(t);
  await two.me.ask('begin');
  const world = two.me.next('world');
  await two.me.ask('unpack', { file, passphrase: PASS });
  assert.equal((await world).state, 'awake');
  await two.me.ask('begin');
  assert.equal(two.me.seen.findLast((m) => m.type === 'say').text, 'Hello, Nora.');
  await assert.rejects(two.me.ask('unpack', { file, passphrase: PASS }), { code: 'awake' });
  assert.ok(!/SECRET|correct|Nora/.test(one.log.join() + two.log.join()));
  const told = await one.me.ask('unpack', { file, passphrase: PASS }).then(() => one.me.ask('status'));   // back over the sleeping one
  assert.equal(told.world, 'awake');
});

// Kills a process at a random moment. The work itself is short, so the moment is chosen inside the time that it takes here now.
async function takes(args) {
  const all = [];
  await Promise.all([0, 1, 2, 3, 4].map((i) => new Promise((ok) => {
    const p = spawn(process.execPath, [path.join(__dirname, 'move.js'), ...args(i)], { stdio: ['ignore', 'pipe', 'inherit'] });
    let from;
    p.stdout.on('data', (d) => { from ||= Date.now(); if (/done/.test(d)) all.push(Date.now() - from); });
    p.on('close', ok);
  })));
  return Math.max(10, all.sort((a, b) => a - b)[2] || 0);
}
function killed(args, most) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [path.join(__dirname, 'move.js'), ...args], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    p.stdout.on('data', (d) => { if (!out) setTimeout(() => p.kill('SIGKILL'), Math.random() * most); out += d; });
    p.on('close', () => ok(out.trim().split('\n')));
  });
}
const rounds = async (n, work) => { for (let i = 0; i < n; i += 5) await Promise.all([0, 1, 2, 3, 4].map((j) => work(i + j))); };

test('K8: killed at 50 random moments while packing, unpacking and forgetting', { timeout: 120_000 }, async (t) => {
  const base = H.folder(t), good = path.join(base, 'good'), file = path.join(base, 'good.loom');
  lived(good);
  await pack({ dir: good, file, passphrase: 'a long enough one', work: 4 });
  const packed = tree(good);
  const long = {
    pack: await takes((i) => ['pack', good, path.join(base, `t${i}.loom`)]),
    unpack: await takes((i) => ['unpack', path.join(base, `t${i}`), file]),
    forget: await takes((i) => { lived(path.join(base, `g${i}`)); return ['forget', path.join(base, `g${i}`)]; }),
  };
  const tally = { pack: [0, 0], unpack: [0, 0, 0], forget: [0, 0] };
  await rounds(50, async (i) => {      // packing never touches the world, and never leaves a file that looks finished but is not
    const to = path.join(base, `p${i}.loom`);
    const done = (await killed(['pack', good, to], long.pack)).includes('done');
    tally.pack[done ? 1 : 0]++;
    assert.deepEqual(tree(good), packed);
    if (done) assert.ok(fs.existsSync(to));
    if (fs.existsSync(to)) { await unpack({ dir: `${to}.d`, file: to, passphrase: 'a long enough one' }); assert.deepEqual(tree(`${to}.d`), packed); }
  });
  await rounds(50, async (i) => {      // the old one or the new one, and never something in between
    const dir = path.join(base, `u${i}`);
    const w = new World(dir);
    w.settleName('you', { name: 'Old' });
    new Apps(w).create({ ...made(3), name: 'Older' }, 'old words');
    w.setState('asleep');
    const before = tree(dir), done = (await killed(['unpack', dir, file], long.unpack)).includes('done');
    if (Object.keys(tree(dir)).some((f) => /^\.(arriving|placing)/.test(f))) tally.unpack[2]++;
    const after = new World(dir);
    new Apps(after);
    assert.deepEqual(after.missing, []);
    const now = tree(dir), isNew = now['voice.json'] === packed['voice.json'];
    assert.deepEqual(now, isNew ? packed : before);
    if (done) assert.ok(isNew);
    tally.unpack[isNew ? 1 : 0]++;
  });
  await rounds(50, async (i) => {
    const dir = path.join(base, `f${i}`);
    lived(dir);
    const said = await killed(['forget', dir], long.forget);
    const w = new World(dir), a = new Apps(w);
    assert.deepEqual(w.missing, []);
    if (said.includes('you.name')) assert.deepEqual(w.find('zoë'), []);
    else if (w.find('zoë').length) assert.equal(w.names.you.name, 'Zoë', 'half forgotten, and no longer in the list');
    if (said.includes('apps/reading/data')) assert.equal(a.data('reading'), null);
    if (said.includes('apps/breathing')) assert.deepEqual(w.files().filter((f) => f.path.includes('breathing')), []);
    else if (a.list().some((x) => x.id === 'breathing')) assert.equal(a.get('breathing').versions.length, 2);
    if (said.includes('apps/reading/asked/2')) assert.deepEqual(w.find('softer'), []);
    assert.equal(w.names.her.name, 'Tamsin');
    assert.equal(a.page('reading', 2), page(9));
    assert.equal(w.look.type.size, 26);
    tally.forget[said.includes('done') ? 1 : 0]++;
  });
  t.diagnostic(`cut off before the end: pack ${tally.pack[0]}, forget ${tally.forget[0]}. After unpack: old ${tally.unpack[0]}, new ${tally.unpack[1]}, of which ${tally.unpack[2]} were caught halfway through taking its place`);
  assert.ok([tally.pack[0], tally.forget[0], tally.unpack[0], tally.unpack[1]].every((n) => n >= 3), "too few were really cut off");
});

test('an unpacking broken off after each step of taking its place is finished at the next start', async (t) => {
  const base = H.folder(t), good = path.join(base, 'good'), file = path.join(base, 'x.loom');
  lived(good);
  await pack({ dir: good, file, passphrase: PASS, ...quick });
  const real = { ...fs };
  for (let stop = 0, broken = true; broken; stop++) {
    const dir = path.join(base, `d${stop}`);
    new World(dir).setState('asleep');
    const before = tree(dir);
    let n = -1;
    const counting = (name) => (...args) => { if (name === 'renameSync' && args[1].endsWith('.arriving')) n = 0; if (n >= 0 && n++ >= stop) throw Object.assign(new Error('power'), { code: 'EIO' }); return real[name](...args); };
    for (const name of ['renameSync', 'rmSync', 'rmdirSync']) fs[name] = counting(name);
    try { await unpack({ dir, file, passphrase: PASS }); broken = false; } catch (e) { assert.equal(e.code, 'EIO'); } finally { Object.assign(fs, { renameSync: real.renameSync, rmSync: real.rmSync, rmdirSync: real.rmdirSync }); }
    assert.deepEqual(new World(dir).missing, []);
    assert.deepEqual(tree(dir), stop === 0 ? before : tree(good), `after step ${stop}`);
    if (!broken) t.diagnostic(`${stop} steps`);
  }
});
