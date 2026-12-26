'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { connect } = require('../core/client.js');
const os = require('node:os');
const { json } = require('./help.js');

const LOOM = path.join(__dirname, '../terminal/loom.js');
function set(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-test-'));
  const env = { ...process.env, LOOMOS_WORLD: path.join(dir, 'world'), LOOMOS_SOCKET: path.join(dir, 'run', 'core.sock'), LOOMOS_LOG: path.join(dir, 'core.log'), LOOMOS_KEY_FILE: path.join(dir, 'key'), LOOMOS_AI: path.join(__dirname, 'fake-ai.js') };
  t.after(async () => {   // first the core, then its folder: without the socket nothing can stop it
    await connect({ socket: env.LOOMOS_SOCKET }).then((c) => c.ask('stop').then(() => new Promise((ok) => c.once('gone', ok)))).catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const loom = (input, ...args) => new Promise((ok) => {
    const p = spawn(process.execPath, [LOOM, ...args], { env });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => ok({ out, code }));
    p.stdin.end(input);
  });
  return { dir, env, loom };
}

test('a whole meeting in the terminal, which starts the core itself, in plain text (L11)', async (t) => {
  const { dir, loom, env } = set(t);
  const one = await loom('call me Noor\nyou are Tamsin\nI am always rushing\nMake it\nopen breathing\nIt is too fast\nput back\nput back 2\nchanges\napps\nstop\n');
  assert.equal(one.code, 0, one.out);
  const order = ["Hello. I'm new here.", 'you are Noor', 'she is Tamsin', '[making]', 'version 1, is kept', 'An app is made of light', 'version 2, is kept', 'back at version 1', 'back at version 2', 'you said "It is too fast"', 'Us (us)', 'tell her what you would like more of'];
  let at = -1;
  for (const o of order) { const next = one.out.indexOf(o, at + 1); assert.ok(next > at, `${o} is missing or out of order in:\n${one.out}`); at = next; }
  assert.ok(!one.out.includes('\x1b'), 'no colours without a screen');
  assert.match(one.out, /\[sent to nobody, this is a test: this conversation/);

  const two = await loom('know\nforget 1\nyes\nknow\n key\nleave\n');
  assert.match(two.out, /^Hello, Noor\.$/m);
  assert.match(two.out, /This cannot be undone/);
  assert.match(two.out, /You said: key/);                 // a space in front makes it something said
  assert.equal(json(dir, 'world', 'names.json').you.name, null);
  const three = await loom('', 'changes');
  assert.match(three.out, /version 2 \(in use\)/);
  assert.match((await loom('', 'nonsense')).out, /I do not know/);
  await loom('stop\n');
  const log = fs.readFileSync(env.LOOMOS_LOG, 'utf8');
  assert.ok(!/noor|tamsin|rushing/i.test(log), log);
});

test('the key goes in without being shown', async (t) => {
  const { dir, loom } = set(t);
  const { out } = await loom('key\nsk-test-SECRET-123\nstatus\nstop\n');
  assert.match(out, /Key: there is one/);
  assert.ok(!out.includes('SECRET'));
  assert.equal(fs.readFileSync(path.join(dir, 'key'), 'utf8').trim(), 'sk-test-SECRET-123');
});

test('a core that was killed leaves nothing in the way', async (t) => {
  const { loom, env } = set(t);
  await loom('call me Noor\n');
  const pid = Number(fs.readFileSync(`${env.LOOMOS_SOCKET}.lock`, 'utf8'));
  process.kill(pid, 'SIGKILL');
  assert.match((await loom('')).out, /Hello, Noor\./);
});

test('moving in the terminal: packed, asleep here, awake there, and woken again after a warning', async (t) => {
  const one = set(t), two = set(t), file = path.join(one.dir, 'her.loom');
  const a = await one.loom(`call me Noor\npack ${file}\nlong enough\nlong enougj\npack ${file}\nlong enough\nlong enough\nyes\nhello?\nwake\nno\nleave\n`);
  const order = ['Those were not the same', 'Packed and checked', 'Is she leaving', 'She has moved', 'I have moved to another computer', 'there will be two of me', 'She sleeps on'];
  let at = -1;
  for (const o of order) { const next = a.out.indexOf(o, at + 1); assert.ok(next > at, `${o} is missing in:\n${a.out}`); at = next; }
  assert.equal(json(one.dir, 'world', 'world.json').state, 'asleep');
  const b = await two.loom(`unpack ${file}\nlong enougj\nunpack ${file}\nlong enough\nunpack ${file}\nlong enough\nleave\n`);
  assert.match(b.out, /does not open this file[\s\S]*Everything is in place\.[\s\S]*Hello, Noor\.[\s\S]*Someone lives here already/);
  assert.deepEqual(json(two.dir, 'world', 'names.json'), json(one.dir, 'world', 'names.json'));
  const c = await one.loom(`wake\nyes\nleave\n`);
  assert.match(c.out, /Type wake[\s\S]*Hello, Noor\./);
  for (const s of [a, b, c]) assert.ok(!/enoug/.test(s.out));
  assert.ok(!/enoug|Noor/.test(fs.readFileSync(one.env.LOOMOS_LOG, 'utf8') + fs.readFileSync(two.env.LOOMOS_LOG, 'utf8')));
});
