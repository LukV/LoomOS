'use strict';
// A core of its own for each test, in a folder that goes away.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { serve } = require('../core/serve.js');
const { connect } = require('../core/client.js');
const FakeAI = require('./fake-ai.js');

exports.folder = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
exports.core = async (t, { dir = exports.folder(t), ai = new FakeAI(), can = [], talk = { silence: [40, 60], retry: 30 }, ...rest } = {}) => {
  const socket = path.join(dir, 'run', 'core.sock'), log = [];
  const running = await serve({ socket, dir: path.join(dir, 'world'), ai, talk, log: (l) => log.push(l), ...rest });
  t.after(() => running.stop());
  const client = async (abilities = []) => {
    const c = await connect({ socket, can: abilities });
    c.seen = [];
    c.on('*', (m) => c.seen.push(m));
    c.next = (type, test = () => true) => new Promise((ok, no) => {
      const timer = setTimeout(() => no(new Error(`no ${type} came. Seen: ${c.seen.map((m) => m.type)}`)), 3000);
      const look = (m) => { if (m.type !== type || !test(m)) return; clearTimeout(timer); c.off('*', look); ok(m); };
      c.on('*', look);
    });
    // Says something and waits until she has answered.
    c.talk = async (text, via) => { const answer = c.next('say', (m) => m.kind === 'reply'); await c.ask('tell', { text, via }); return (await answer).text; };
    t.after(() => c.close());
    return c;
  };
  return { ...running, ai, dir, world: path.join(dir, 'world'), socket, log, client, me: await client(can) };
};
exports.json = (...parts) => JSON.parse(fs.readFileSync(path.join(...parts), 'utf8'));
exports.sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
