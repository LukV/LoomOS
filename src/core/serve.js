#!/usr/bin/env node
'use strict';
// The core as a background process: JSON lines over a Unix socket. The messages are in PROTOCOL.md.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const paths = require('./paths.js');
const { Core } = require('./core.js');
const { OpenAI } = require('./ai.js');
const { refuse } = require('./fail.js');

const PROTOCOL = 1;
const LONGEST = 2 * 1024 * 1024;   // one message: an app page or its data, with room for escapes

// Every request a client can make. What it returns becomes the answer.
const ANSWERS = {
  hello(core, m, client) {
    if (m.protocol !== PROTOCOL) refuse('protocol', `This core speaks protocol ${PROTOCOL}.`);
    client.can = new Set((Array.isArray(m.can) ? m.can : []).filter((c) => ['apps', 'voice'].includes(c)));
    core.join(client);
    return core.status().then((status) => ({ protocol: PROTOCOL, status, turns: core.talk?.turns || [] }));
  },
  status: (core) => core.status(),

  begin: (core) => core.begin(),
  stir: (core) => core.talk?.stir(),
  tell: (core, m) => ({ turn: core.hear(m.text, m.via === 'voice' ? 'voice' : 'text').n }),
  spoken: (core, m) => core.talk?.spoken(m.turn),
  leave: (core) => core.leave(),

  'voice.session': (core) => { core.awake(); return { session: core.talk.session() }; },
  'voice.start': (core, m, client) => core.startVoice(client, m.sdp),
  'voice.stop': (core, m, client) => { if (core.voice === client) core.stopVoice(); },
  'voice.heard': (core, m) => ({ turn: core.hear(m.text, 'voice', { answer: false }).n }),
  'voice.said': (core, m) => { core.awake(); return { turn: core.talk.heardHerSay(String(m.text || ''), { cut: Boolean(m.cut), opening: Boolean(m.opening) }).n }; },
  'voice.act': (core) => core.act(),
  'voice.tools': () => ({ tools: require('./tools.js').TOOLS }),
  'voice.tool': async (core, m) => { core.awake(); const r = await require('./tools.js').run(core, m.name, m.args || {}); if (r.note) core.talk.note(`(LoomOS) ${r.note}`); return r; },

  know: (core) => core.know(),
  file: (core, m) => { core.usable(); return { text: core.world.readFile(m.path) }; },
  forget: (core, m) => core.forget(m.what, m.sure === true),
  name: (core, m) => ({ name: core.settleName(m.who, { name: m.name, say: m.say, typed: true, another: true }) }),
  changes: (core) => ({ changes: core.changes() }),
  look: (core) => { core.usable(); return { look: core.world.look, version: core.world.looks.current }; },
  voice: (core) => { core.usable(); return { voice: core.world.voice }; },
  'voice.id': (core, m) => core.setVoiceId(m.voice ?? null),
  key: (core, m) => core.setKey(m.key),

  apps: (core) => ({ icons: core.icons() }),
  icons: (core, m) => (m.show === false ? core.hideApps() : core.showApps()),
  'app.open': (core, m) => (m.app === 'plus' ? core.plus() : core.openApp({ app: m.app })),
  'app.close': (core, m) => core.closeApp({ why: m.why === 'done' ? 'done' : 'asked' }),
  'app.pause': (core) => core.pauseApp(true),
  'app.resume': (core) => core.pauseApp(false),
  'app.failed': (core, m) => core.appFailed(m.app),
  'check.ready': (core, m, client) => { client.can.add('check'); core.checker.arrived(); },
  'check.done': (core, m, client) => core.checker.done(client, m.check, m.report),
  'app.page': (core, m) => { core.usable(); return { html: core.apps.page(m.app, m.version ?? undefined) }; },
  'app.change': (core, m) => { core.changeApp({ app: m.app, asked: String(m.asked || '').trim() || refuse('bad-value', 'Say what should change.') }); },
  'app.put-back': (core, m) => { const r = core.putBack({ app: m.app, version: m.version ?? null }); return { app: r.app.id, name: r.app.name, was: r.was, now: r.now }; },
  'data.get': (core, m) => { core.usable(); return { data: core.apps.data(m.app) }; },
  'data.set': (core, m) => { core.usable(); core.apps.setData(m.app, m.data); },

  pack: (core, m) => core.pack(m),
  unpack: (core, m) => core.unpack(m),
  sleep: (core) => core.sleep(),
  wake: (core, m) => core.wake(m.sure === true),
  networks: async (core) => ({ networks: await core.system.networks() }),
  'network.join': (core, m) => core.system.join({ name: m.name, password: m.password }),
  passphrase: (core, m) => core.system.setPassphrase({ passphrase: m.passphrase }),
  stop: (core) => { setImmediate(() => core.onStop?.()); },
};

function attend(core, socket) {
  const client = { can: new Set(), send: (m) => { if (socket.writable) socket.write(`${JSON.stringify(m)}\n`); } };
  let rest = '', known = false;
  socket.setEncoding('utf8');
  socket.on('error', () => {});
  socket.on('close', () => { if (known) core.part(client); });
  socket.on('data', (chunk) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop();
    if (rest.length > LONGEST || lines.some((l) => l.length > LONGEST)) return socket.destroy();
    for (const line of lines) if (line.trim()) take(line);
  });
  async function take(line) {
    let m;
    try { m = JSON.parse(line); } catch { return client.send({ re: null, ok: false, code: 'bad-message', message: 'That is not a line of JSON.' }); }
    const re = m?.id ?? null;
    try {
      const work = Object.hasOwn(ANSWERS, m?.type) ? ANSWERS[m.type] : refuse('unknown', 'I do not know that message.');
      if (!known && m.type !== 'hello') refuse('protocol', 'Say hello first.');
      const answer = work(core, m, client);
      if (m.type === 'hello') known = true;
      client.send({ re, ok: true, ...(answer instanceof Promise ? await answer : answer) });
    } catch (err) {
      if (!err.refused) core.logFault(err);
      client.send({ re, ok: false, code: err.refused ? err.code : 'fault', message: err.refused ? err.message : 'Something went wrong inside LoomOS.' });
    }
  }
}

// Two cores on one world would overwrite each other, so the second one steps back.
const alive = (socket) => new Promise((ok) => {
  const s = net.connect(socket);
  s.on('connect', () => { s.destroy(); ok(true); });
  s.on('error', () => ok(false));
});
// What a process was started with. A Mac has no /proc.
function nameOf(pid) {
  try { return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8'); } catch { if (fs.existsSync('/proc/self')) return ''; }
  return spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).stdout || '';
}
function lock(file) {
  for (let turn = 0; turn < 2; turn++) {
    try { fs.writeFileSync(file, String(process.pid), { flag: 'wx', mode: 0o600 }); return true; } catch (err) { if (err.code !== 'EEXIST') throw err; }
    const pid = Number(fs.readFileSync(file, 'utf8'));
    if (pid && pid !== process.pid) {
      // The number may have been given to another program since, so its name counts too.
      if (/serve\.js/.test(nameOf(pid))) return false;
    }
    fs.rmSync(file, { force: true });
  }
  return false;
}

async function serve({ socket = paths.socket(), dir = paths.world(), ai = new OpenAI(), ...rest } = {}) {
  // The system cuts off a longer path, on a Mac after 103 bytes and on Linux after 107.
  if (Buffer.byteLength(socket) > 103) throw Object.assign(new Error('The path of the socket is too long'), { code: 'socket-path-too-long' });
  paths.privateFolder(path.dirname(socket));
  if (await alive(socket) || !lock(`${socket}.lock`)) return null;
  fs.rmSync(socket, { force: true });
  const core = new Core({ dir, ai, ...rest });
  const sockets = new Set();
  const server = net.createServer((s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); attend(core, s); });
  const before = process.umask(0o177);
  try { await new Promise((ok, no) => { server.once('error', no); server.listen(socket, ok); }); } finally { process.umask(before); }
  const stop = async () => {
    core.stop();
    for (const s of sockets) s.end();
    server.close();
    fs.rmSync(socket, { force: true });
    fs.rmSync(`${socket}.lock`, { force: true });
  };
  return { core, stop };
}

async function main() {
  const log = (line) => process.stderr.write(`${new Date().toISOString()} ${line}\n`);
  // Another AI can take its place: a file that exports a class with the methods in ai.js. Tests use this.
  const ai = process.env.LOOMOS_AI ? new (require(path.resolve(process.env.LOOMOS_AI)))() : new OpenAI();
  const running = await serve({ ai, log });
  if (!running) { log('another core is already running'); return; }
  const stop = async () => { await running.stop(); process.exit(0); };
  running.core.onStop = stop;
  // Started by a client and not by the system: nobody else ends it, and after an update it would go on being the old one.
  if (process.env.LOOMOS_ON_DEMAND) running.core.onAlone = stop;
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  process.on('uncaughtException', (err) => { running.core.logFault(err); });
  process.on('unhandledRejection', (err) => { running.core.logFault(err); });
  log('ready');
}
if (require.main === module) main().catch((err) => { process.stderr.write(`could not start: ${err.code || err.name}\n`); process.exit(1); });

module.exports = { serve, PROTOCOL };
