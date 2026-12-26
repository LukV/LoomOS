'use strict';
// A new computer without internet and without a key (C27, W17), in the real app with a made-up Wi-Fi: the network, its password, the key, and then she greets.
//   PICTURES=<folder> xvfb-run -a npx electron test/screen/first-start.js --windowed --no-sandbox
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { serve } = require('../../core/serve.js');
const { refuse } = require('../../core/fail.js');
const { STORED } = require('../../core/character.js');
const FakeAI = require('../fake-ai.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-first-'));
Object.assign(process.env, { LOOMOS_SOCKET: path.join(dir, 'run/core.sock'), LOOMOS_KEY_FILE: path.join(dir, 'key'), LOOMOS_LOG: path.join(dir, 'state/core.log') });
app.setPath('userData', path.join(dir, 'electron'));
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const WORDS = ' two spaces count ', wifi = { on: false, gone: true, tries: [] };
const system = {
  status: async () => ({ internet: wifi.on, network: wifi.on ? 'Attic' : null, stick: null }),
  async networks() {
    if (wifi.gone) refuse('no-wifi', 'I cannot find Wi-Fi in this computer. A cable works too.');
    return [{ name: 'Cafe', strength: 80, locked: false }, { name: 'Attic', strength: 60, locked: true }, ...Array.from({ length: 12 }, (_, i) => ({ name: `Neighbour ${i + 1}`, strength: 20, locked: true }))];
  },
  async join({ name, password }) {
    wifi.tries.push([name, password]);
    if (name === 'Cafe') refuse('no-join', 'I could not get onto that network.');
    if (password !== WORDS) refuse('wrong-password', 'That password did not work.');
    wifi.on = true;
    ai.down = 'no-key';
  },
};
const ai = new FakeAI({ down: 'no-key' }), said = [];
const serving = serve({ dir: path.join(dir, 'world'), ai, system, talk: { silence: [1e8, 1e8], retry: 60_000 }, log: (l) => console.log(`[core] ${l}`) });
require('../../app/main.js');

let page, failed = 0, passed = 0;
const js = (code) => page.webContents.executeJavaScript(code);
async function check(name, work) { try { await work(); passed++; console.log(`ok   ${name}`); } catch (err) { failed++; console.log(`FAIL ${name}\n     ${err.message.split('\n').slice(0, 8).join('\n     ')}`); } }
async function until(test, what, ms = 8000) { for (const end = Date.now() + ms; Date.now() < end; await wait(40)) { const v = await test(); if (v) return v; } throw new Error(`never happened: ${what}. On the screen: ${await words()}`); }
const words = () => js(`document.getElementById('words').classList.contains('shown') ? document.getElementById('words').innerText : ''`);
const press = (keyCode) => { for (const type of ['keyDown', 'keyUp']) page.webContents.sendInputEvent({ type, keyCode }); };
const list = () => js(`[...document.querySelectorAll('#words li')].filter((l) => l.offsetParent).map((l) => l.textContent)`);
const field = () => js(`document.querySelector('#words input')?.type`);
const type = (s) => js(`{ const i = document.querySelector('#words input'); i.value = ${JSON.stringify(s)}; i.form.requestSubmit(); }`);
const picture = async (name) => { if (process.env.PICTURES) { await wait(600); fs.writeFileSync(path.join(process.env.PICTURES, `${name}.png`), (await page.webContents.capturePage()).toPNG()); } };

(async () => {
  const { core } = await serving;
  core.clients.add({ can: new Set(), send: (m) => said.push(m) });
  await until(() => (page = BrowserWindow.getAllWindows()[0]), 'a window').catch(() => {});
  await until(() => js('typeof live !== "undefined"').catch(() => false), 'the page');
  await check('no internet comes before no key, and without Wi-Fi she says that a cable works too', async () => {
    await until(async () => (await words()).includes('A cable works too.'), 'the words', 15_000);
    assert.ok((await words()).includes(STORED.unreachable));
    assert.deepEqual(said.filter((m) => m.type === 'say'), []);
    await wait(4500); await picture('no-wifi');
  });
  await check('a key brings the question back, with the networks, seven at a time', async () => {
    wifi.gone = false; press('Escape'); press('a');
    await until(async () => (await list()).length, 'the list');
    assert.deepEqual(await list(), ['Cafe', 'Attic', 'Neighbour 1', 'Neighbour 2', 'Neighbour 3', 'Neighbour 4', 'Neighbour 5']);
    press('Up'); await until(async () => (await list()).at(-1) === 'Neighbour 12', 'the end of the list');
    press('Down'); await until(async () => (await list())[0] === 'Cafe', 'the start');
    await picture('networks');
  });
  await check('a network that does not let us in: the list again, with why', async () => {
    press('Return'); await until(async () => (await words()).includes('I could not get onto that network.') && (await list()).length, 'the list');
  });
  await check('a wrong password: the field again, with why', async () => {
    press('Down'); press('Return');
    await until(async () => await field() === 'password', 'one hidden field'); await picture('password');
    await type('guess');
    await until(async () => (await words()).includes('That password did not work.') && await field() === 'password', 'the field');
  });
  await check('the right one, with its spaces, and then the key', async () => {
    await type(WORDS);
    await until(async () => (await words()).includes(STORED['no-key']) && await field() === 'password', 'the key');
    assert.deepEqual(wifi.tries, [['Cafe', undefined], ['Attic', 'guess'], ['Attic', WORDS]]);
    await picture('key');
  });
  await check('and she greets', async () => {
    ai.down = null; await type('sk-made-up-0000');
    await until(() => said.some((m) => m.type === 'say' && m.kind === 'opening'), 'her first line', 25_000);
  });
  console.log(`${passed} passed, ${failed} failed`);
  fs.rmSync(dir, { recursive: true, force: true });
  app.exit(failed ? 1 : 0);
})().catch((err) => { console.log(err.stack); app.exit(1); });
