'use strict';
// A client of the core in Node: used by the terminal, and usable by the graphical layer's main process.
//   const core = await connect({ can: ['apps'], start: true })
//   core.on('say', (m) => ...)        every event by its type, and '*' for all of them
//   await core.ask('know')            the answer, or an error with a code
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const paths = require('./paths.js');

const PROTOCOL = 1;

class Client extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.last = 0;
    this.waiting = new Map();
    let rest = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop();
      for (const line of lines) this.take(JSON.parse(line));
    });
    socket.on('error', () => {});
    socket.on('close', () => {
      for (const { no } of this.waiting.values()) no(Object.assign(new Error('LoomOS stopped.'), { code: 'gone' }));
      this.waiting.clear();
      this.emit('gone');
    });
  }
  take(m) {
    if (!('re' in m)) { this.emit(m.type, m); this.emit('*', m); return; }
    const w = this.waiting.get(m.re);
    this.waiting.delete(m.re);
    if (!w) return;
    if (m.ok) w.ok(m); else w.no(Object.assign(new Error(m.message), { code: m.code }));
  }
  ask(type, more = {}) {
    const id = ++this.last;
    return new Promise((ok, no) => {
      if (this.socket.destroyed) return no(Object.assign(new Error('LoomOS stopped.'), { code: 'gone' }));
      this.waiting.set(id, { ok, no });
      this.socket.write(`${JSON.stringify({ ...more, id, type })}\n`);
    });
  }
  close() { this.socket.end(); }
}

const open = (socket) => new Promise((ok, no) => {
  const s = net.connect(socket);
  s.once('connect', () => ok(s));
  s.once('error', no);
});

function startCore() {
  const log = paths.log();
  fs.mkdirSync(path.dirname(log), { recursive: true, mode: 0o700 });
  const out = fs.openSync(log, 'a', 0o600);
  // The variable makes Electron behave as plain Node, when the graphical layer is the one that starts the core.
  spawn(process.execPath, [path.join(__dirname, 'serve.js')], { detached: true, stdio: ['ignore', out, out], cwd: '/', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', LOOMOS_ON_DEMAND: '1' } }).unref();
  fs.closeSync(out);
}

async function connect({ socket = paths.socket(), can = [], start = false, wait = 8000 } = {}) {
  let s;
  try { s = await open(socket); } catch (err) {
    if (!start) throw err;
    // The system has started it or does so again in a second. Another one beside it would not end at logout.
    let own = Date.now() + (process.env.LOOMOS_BY_SYSTEM ? 4000 : 0);
    for (const until = own + wait; !s;) {
      if (Date.now() >= own) { startCore(); own = Infinity; }
      await new Promise((ok) => setTimeout(ok, 60));
      try { s = await open(socket); } catch (e) { if (Date.now() > until) throw e; }
    }
  }
  const client = new Client(s);
  client.welcome = await client.ask('hello', { protocol: PROTOCOL, can });
  return client;
}

module.exports = { connect };
