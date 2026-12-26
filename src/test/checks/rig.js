'use strict';
// A core with a real screen beside it, for the checks that need a page to run.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { serve } = require('../../core/serve.js');
const { connect } = require('../../core/client.js');

exports.sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
exports.electron = () => spawnable(process.env.LOOMOS_ELECTRON || path.join(__dirname, '../../node_modules/.bin/electron'));
const spawnable = (file) => (fs.existsSync(file) ? file : null);

exports.rig = async ({ ai, screen = true, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-rig-')), ...rest }) => {
  const socket = path.join(dir, 'run', 'core.sock'), log = [], shown = [];
  const running = await serve({ socket, dir: path.join(dir, 'world'), ai, talk: { silence: [1e8, 1e8] }, log: (l) => log.push(l), ...rest });
  const me = await connect({ socket });
  const seen = [];
  me.on('*', (m) => seen.push({ ...m, at: Date.now() }));
  let child = null;
  const show = () => new Promise((ok, no) => {
    const args = [exports.electron(), ...(process.getuid() === 0 ? ['--no-sandbox'] : []), path.join(__dirname, 'screen.js')];
    child = spawn(process.env.DISPLAY ? args.shift() : 'xvfb-run', process.env.DISPLAY ? args : ['-a', ...args], { env: { ...process.env, LOOMOS_SOCKET: socket }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let rest = '', errors = '';
    child.stderr.on('data', (d) => { errors = (errors + d).slice(-2000); });
    child.stdout.on('data', (d) => {
      const lines = (rest + d).split('\n');
      rest = lines.pop();
      for (const l of lines) { let m; try { m = JSON.parse(l); } catch { continue; } shown.push(m); if (m.what === 'ready') ok(); }
    });
    child.on('exit', () => no(new Error(`the screen stopped: ${errors}`)));
  });
  if (screen) await show();
  const until = async (test, ms, what) => {
    for (const end = Date.now() + ms; ;) { const r = test(); if (r) return r; if (Date.now() > end) throw new Error(`waited ${ms} ms for ${what}`); await exports.sleep(20); }
  };
  // The whole group, because xvfb-run starts an X server and Electron, and those outlive it.
  const stop = async () => { me.close(); await running.stop(); try { if (child) process.kill(-child.pid); } catch { /* it has gone */ } fs.rmSync(dir, { recursive: true, force: true }); };
  return { ...running, me, seen, shown, log, dir, show, until, stop };
};
