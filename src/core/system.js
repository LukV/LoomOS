'use strict';
// The computer under LoomOS: is there internet, which networks are there, joining one (C27), and the passphrase of the stick (W10).
// A password is given to the system and nowhere else: not to her, not to the log, and not in the arguments of a
// program, because every user of the computer can read those.
//   status()                     -> { internet: true | false | null, network: name | null, stick: 'open' | 'sealed' | 'lost' | null }
//   networks()                   -> [{ name, strength 0 to 100, locked, current }]
//   join({ name, password })     -> {}
//   setPassphrase({ passphrase })-> {}   for the encrypted partition of the stick
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { Refused, refuse } = require('./fail.js');

const HELPER = '/usr/local/sbin/loomos-seal';   // only on the stick
const SEALED = '/run/loomos/world';             // written there at start: open, sealed, or lost when nothing can be kept

function run(program, args, { input = '', seconds = 20 } = {}) {
  return new Promise((ok) => {
    const p = spawn(program, args, { env: { ...process.env, LC_ALL: 'C.UTF-8', NO_COLOR: '1' }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    const timer = setTimeout(() => p.kill('SIGKILL'), seconds * 1000);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { clearTimeout(timer); ok({ code: -1, missing: e.code === 'ENOENT', out, err }); });
    p.on('close', (code) => { clearTimeout(timer); ok({ code, out, err }); });
    p.stdin.on('error', () => {});
    p.stdin.end(input);
  });
}
const nmcli = (args, more) => run('nmcli', args, more);
// `nmcli -t` separates with : and writes a \ before one that belongs to the text.
const fields = (line) => (line.match(/(?:\\.|[^:\\])*(?::|$)/g) || []).map((f) => f.replace(/:$/, '').replace(/\\(.)/g, '$1'));
const rows = (out) => out.split('\n').filter(Boolean).map(fields);

const stick = () => { try { return fs.readFileSync(SEALED, 'utf8').trim(); } catch { return null; } };

exports.status = async () => {
  const r = await nmcli(['-t', '-f', 'TYPE,STATE,CONNECTION', 'device'], { seconds: 4 });
  if (r.code !== 0) {
    const linked = Object.values(os.networkInterfaces()).flat().some((a) => !a.internal && !a.address.startsWith('fe80'));
    return { internet: linked ? null : false, network: null, stick: stick() };
  }
  const on = rows(r.out).filter(([type, state]) => ['wifi', 'ethernet', 'gsm', 'bt'].includes(type) && state.startsWith('connected'));
  const network = on.find(([type]) => type === 'wifi')?.[2] || null;
  if (!on.length) return { internet: false, network, stick: stick() };
  // Without a check of its own NetworkManager says "full" for any connection, so only what it did check counts.
  const c = await nmcli(['-t', '-f', 'CONNECTIVITY', 'general'], { seconds: 4 });
  return { internet: { none: false, portal: false, limited: false }[c.out.trim()] ?? null, network, stick: stick() };
};

exports.networks = async () => {
  const devices = await nmcli(['-t', '-f', 'TYPE,STATE', 'device']);
  if (devices.code !== 0 || !rows(devices.out).some(([type, state]) => type === 'wifi' && !['unavailable', 'unmanaged'].includes(state))) {
    refuse('no-wifi', 'I cannot find Wi-Fi in this computer. A cable works too.');
  }
  const r = await nmcli(['-t', '-f', 'IN-USE,SIGNAL,SECURITY,SSID', 'device', 'wifi', 'list', '--rescan', 'yes']);
  const seen = new Map();   // one network often has several senders
  for (const [used, signal, security, name] of rows(r.out)) {
    if (!name) continue;
    const old = seen.get(name);
    seen.set(name, {
      name, strength: Math.max(Number(signal), old?.strength || 0), locked: Boolean(security && security !== '--'),
      current: used === '*' || Boolean(old?.current),
    });
  }
  return [...seen.values()].sort((a, b) => b.strength - a.strength);
};

exports.join = async ({ name, password } = {}) => {
  if (typeof name !== 'string' || !name || name.startsWith('-') || name.length > 64) refuse('bad-value', 'Which network?');
  if (password != null && (typeof password !== 'string' || /[\r\n\0]/.test(password))) refuse('bad-value', 'That cannot be a password.');
  const before = new Set((await nmcli(['-t', '-f', 'UUID', 'connection'])).out.split('\n'));
  // --ask reads the password from its input. "private" keeps the network to her own user, and needs no administrator.
  const r = password
    ? await nmcli(['--ask', '--wait', '40', 'device', 'wifi', 'connect', name, 'private', 'yes'], { input: `${password}\n`, seconds: 45 })
    : await nmcli(['--wait', '40', 'device', 'wifi', 'connect', name, 'private', 'yes'], { seconds: 45 });
  if (r.code === 0 && !/^Error/m.test(r.err)) return {};
  // A try that failed must not stay behind with a wrong password in it.
  for (const id of (await nmcli(['-t', '-f', 'UUID', 'connection'])).out.split('\n')) if (id && !before.has(id)) await nmcli(['connection', 'delete', 'uuid', id]);
  if (r.missing) refuse('no-wifi', 'I cannot find Wi-Fi in this computer. A cable works too.');
  // What nmcli says can hold the password it was given, so it goes no further than this.
  if (/secrets were required|no secrets|password|802-11-wireless-security/i.test(r.err)) refuse('wrong-password', 'That password did not work.');
  if (/No network with SSID/i.test(r.err)) refuse('not-found', 'I do not see that network any more.');
  throw new Refused('no-join', 'I could not get onto that network.');
};

exports.setPassphrase = async ({ passphrase } = {}) => {
  const now = stick();
  if (!now) refuse('not-a-stick', 'This is for LoomOS on a stick. Here the computer itself keeps her world.');
  if (now === 'lost') refuse('not-sealed', 'There is no place on this stick for her world, so there is nothing to lock.');
  if (now === 'sealed') refuse('already-chosen', 'There is a passphrase already.');
  if (typeof passphrase !== 'string' || [...passphrase].length < 8 || /[\r\n\0]/.test(passphrase)) refuse('bad-value', 'It needs at least eight characters.');
  const r = await run('sudo', ['-n', HELPER], { input: passphrase, seconds: 90 });
  if (r.code !== 0) refuse('not-sealed', 'That did not work. Her world is as it was.');
  return {};
};
