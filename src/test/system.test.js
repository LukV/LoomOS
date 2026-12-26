'use strict';
// Networks and joining, with a stand-in for nmcli that writes down what it was given.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { folder } = require('./help.js');
const system = require('../core/system.js');

function stand(t, script) {
  const dir = folder(t), before = process.env.PATH;
  fs.writeFileSync(path.join(dir, 'nmcli'), `#!/bin/sh\necho "$@" >>${dir}/asked\n${script}\n`, { mode: 0o755 });
  process.env.PATH = `${dir}:${before}`;
  t.after(() => { process.env.PATH = before; });
  return { asked: () => fs.readFileSync(path.join(dir, 'asked'), 'utf8'), dir };
}
const WIFI = `case "$*" in *TYPE,STATE,CONNECTION*) echo 'wifi:connected:Cafe\\: upstairs';; *CONNECTIVITY*) echo full;; *TYPE,STATE*) echo wifi:disconnected;;`;

test('networks: one line for each name, strongest first, with odd names kept whole', async (t) => {
  stand(t, `${WIFI} *list*) printf '%s\\n' ' :40:WPA2:Home' '*:81:WPA2 WPA3:Home' ' :90::Cafe\\: up\\\\stairs' ' :99:WPA2:';; esac`);
  assert.deepEqual(await system.networks(), [
    { name: 'Cafe: up\\stairs', strength: 90, locked: false, current: false },
    { name: 'Home', strength: 81, locked: true, current: true },
  ]);
  assert.deepEqual(await system.status(), { internet: null, network: 'Cafe: upstairs', stick: null });
});
test('a password goes in by the input and never in the arguments', async (t) => {
  const s = stand(t, `case "$*" in *connect*) read p; [ "$p" = 'right one' ] || { echo "Error: Secrets were required, but not provided. $p" >&2; exit 4; };; esac`);
  await system.join({ name: 'Home', password: 'right one' });
  await assert.rejects(system.join({ name: 'Home', password: 'wrong one' }), (e) => e.code === 'wrong-password' && !e.message.includes('wrong one'));
  assert.ok(!/right one|wrong one/.test(s.asked()));
});
test('a try that failed leaves no network behind', async (t) => {
  const s = stand(t, `case "$*" in *UUID*) echo old; [ ! -e "$0.made" ] || echo new;; *connect*) touch "$0.made"; exit 4;; esac`);
  await assert.rejects(system.join({ name: 'Home', password: 'whatever it is' }), { code: 'no-join' });
  assert.match(s.asked(), /connection delete uuid new/);
  assert.ok(!/uuid old/.test(s.asked()));
});
test('without NetworkManager it says so, and without a stick there is no passphrase to choose', async (t) => {
  const before = process.env.PATH;
  process.env.PATH = folder(t);
  t.after(() => { process.env.PATH = before; });
  await assert.rejects(system.networks(), { code: 'no-wifi' });
  await assert.rejects(system.join({ name: 'Home' }), { code: 'no-wifi' });
  assert.equal((await system.status()).network, null);
  await assert.rejects(system.setPassphrase({ passphrase: 'long enough' }), { code: 'not-a-stick' });
});
