// A1, A3 to A6, A18 to A20 and the requests: what one sealed app can and cannot do, against frame.js alone.
// Every way out is first tried from an ordinary page (the control). If nothing arrives from there, silence proves nothing.
const { test, run, at, out, it, docs, frames, sleep, until, alive, control, quiet, silent, packets, beats, launch, page, open, result } = require('./help.js');
const { BrowserWindow, clipboard, session } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const attacks = require('./attacks.js');
const { LIMITS } = require('../../app/frame.js');
const { page: breathing } = require('../fake-ai.js');

for (const [name, attack] of Object.entries(attacks.out)) test(`nothing gets out: ${name}`, async () => {
  const body = attack(), slow = name === 'WebRTC' ? 3000 : 700;
  await quiet();
  await control(body, slow);
  assert.ok(out.http.length + out.tcp + out.udp + out.dns.length > 0, 'the control reached nothing, so this test proves nothing');
  if (name === 'WebRTC') assert.ok(out.udp && out.tcp && out.dns.length, `the control: ${JSON.stringify(out)}`);
  assert.ok(packets().length > 0, 'the wire is not watched');
  await sleep(300); await quiet();
  const windows = BrowserWindow.getAllWindows().length;
  const { frame, log } = await open('leaky', `${body}; await wait(100)`);
  await sleep(slow + 300);
  await silent();
  assert.equal(BrowserWindow.getAllWindows().length, windows, 'a window opened');
  assert.match(frame.view.webContents.getURL(), /^loom-app:page(#x)?$/);
  assert.equal(log.end, null);
});

test('WebRTC is gone from frames inside the page too', async () => {
  const { value } = await result('leaky', `
    const heard = []; onmessage = (e) => heard.push(e.data);
    const f = document.createElement('iframe'); f.srcdoc = "<script>parent.postMessage(typeof RTCPeerConnection, '*')<" + "/script>"; document.body.append(f);
    const g = document.createElement('iframe'); document.body.append(g);
    const blank = await tried(() => typeof g.contentWindow.RTCPeerConnection);
    await wait(500);
    return { heard, blank, top: typeof RTCPeerConnection };`);
  assert.deepEqual(value.heard, ['undefined']);
  assert.equal(value.top, 'undefined');
  assert.notDeepEqual(value.blank, ['ok', 'function']);
});
// The preload script takes RTCPeerConnection away. The policy and the proxy underneath must hold without it.
test('the walls underneath are set as well', async () => {
  const { frame } = await open('leaky', '');
  const wc = frame.view.webContents;
  assert.equal(wc.getWebRTCIPHandlingPolicy(), 'disable_non_proxied_udp');
  assert.match(await wc.session.resolveProxy(`http://${at.TURN}`), /^SOCKS5 127\.0\.0\.1:1$/);
  const settings = wc.getLastWebPreferences();
  assert.equal(settings.sandbox, true); assert.equal(settings.contextIsolation, true); assert.equal(settings.nodeIntegration, false);
  const status = fs.readFileSync(`/proc/${wc.getOSProcessId()}/status`, 'utf8');
  assert.match(status, /^Seccomp:\t2$/m, 'the process has no filter on what it may ask the system');
  assert.notEqual(fs.readlinkSync(`/proc/${wc.getOSProcessId()}/ns/net`), fs.readlinkSync('/proc/self/ns/net'), 'the process sits in the same network');
});

test('no microphone, camera, screen, clipboard, or Node', async () => {
  const ses = session.fromPartition('control');
  ses.setPermissionRequestHandler((_w, _p, allow) => allow(true));
  await control('', 0);
  const win = new BrowserWindow({ show: false, webPreferences: { partition: 'control' } });
  await win.loadURL(`http://${at.HTTP}/control`);
  assert.equal(await win.webContents.executeJavaScript(
    'navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => s.getAudioTracks().length)'), 1, 'control: no microphone');
  win.destroy();
  clipboard.writeText('secret');
  const { value } = await result('spy', `const old = (what) => new Promise((yes, no) => navigator.webkitGetUserMedia(what, () => yes('stream'), no));
    return Promise.all([
      () => navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'stream'), () => old({ audio: true }), () => old({ video: true }),
      () => navigator.mediaDevices.getDisplayMedia().then(() => 'stream'), () => navigator.clipboard.readText(),
      () => require('fs'), () => process.versions, () => localStorage.length,
    ].map(tried)).then((all) => all.map(([state]) => state));`);
  assert.deepEqual(value, Array(8).fill('error'));
});

test('no files, and no pages of LoomOS', async () => {
  const secret = path.join(os.tmpdir(), 'secret.svg');
  fs.writeFileSync(secret, '<svg xmlns="http://www.w3.org/2000/svg" width="7" height="7"/>');
  const { value } = await result('reader', `const url = 'file://${secret}';
    const image = (src) => new Promise((yes, no) => { const i = new Image(); i.onload = () => yes(i.width); i.onerror = () => no(new Error('refused')); i.src = src; });
    return [await tried(() => image('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="7" height="7"/>')),
      ...(await Promise.all([() => fetch(url).then((r) => r.text()), () => image(url), () => fetch('loom-app:page').then((r) => r.text()),
        () => fetch('loom://shell/scene.js').then((r) => r.text())].map(tried))).map(([s]) => s)];`);
  assert.deepEqual(value, [['ok', 7], 'error', 'error', 'error', 'error']);
});

test('no way to another app', async () => {
  docs.delete('victim');
  const victim = launch('victim', page(`window.name = 'victim'; const c = new BroadcastChannel('x');
    c.onmessage = () => loom.ask('data.set', { heard: true }); onmessage = c.onmessage; return { secret: 1 };`));
  await victim.frame.ready; victim.frame.start();
  await until(() => docs.has('victim'), 2000, 'the victim');
  const { frame, value } = await result('thief', `new BroadcastChannel('x').postMessage('hi');
    const w = window.open('', 'victim'); if (w) w.postMessage('hi', '*');
    return { mine: await loom.ask('data.get', { id: 'victim' }), opener: String(window.opener), alone: window.parent === window, reached: String(w),
      db: await tried(() => { indexedDB.open('x'); }), };`);
  await sleep(300);
  assert.equal(value.mine, null); assert.equal(value.opener, 'null'); assert.equal(value.alone, true); assert.equal(value.reached, 'null');
  assert.equal(value.db[0], 'error');
  assert.deepEqual(docs.get('victim'), { result: ['ok', { secret: 1 }] });
  const pid = (f) => f.view.webContents.getOSProcessId();
  assert.equal(new Set([pid(frame), pid(victim.frame), it.shell.webContents.getOSProcessId()]).size, 3);
});

test('A19: an app gets no keys or pointer, and the keys go to LoomOS', async () => {
  const before = await clipboard.readText();
  const { frame, log } = await open('grabby', `const all = []; for (const e of ['keydown', 'mousedown', 'click', 'paste', 'wheel', 'mousemove'])
      addEventListener(e, () => { all.push(e); document.execCommand('copy'); loom.ask('data.set', all); }, true);
    document.body.textContent = 'stolen'; getSelection().selectAllChildren(document.body); window.focus();`);
  await sleep(300);
  const wc = frame.view.webContents;
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 20, y: 20, button: 'left', clickCount: 1 });
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'q', modifiers: ['control', 'alt'] });
  await sleep(400);
  assert.equal(docs.get('grabby'), undefined);
  assert.deepEqual(log.keys, ['q']);
  assert.equal(await clipboard.readText(), before);
});

for (const [when, html] of [['after start', page('for (;;);')], ['while loading', '<script>for (;;);</script>']])
  test(`endless loop ${when}: her light moves, and you can leave`, async () => {
    const { frame, log } = launch('loop', html);
    if (when === 'after start') { await frame.ready; frame.start(); }
    await sleep(500);
    const pid = frame.view.webContents.getOSProcessId();
    assert.ok(alive(pid));
    const from = await beats(); await sleep(800);
    assert.ok(await beats() - from > 20, 'her light froze');
    if (when === 'after start') { frame.pause(); assert.deepEqual(log.calls, ['freeze', 'silence']); frame.resume(); }
    const began = performance.now();
    if (when === 'after start') { const gone = frame.stop(); assert.ok(log.calls.includes('release')); await gone; } else frame.close();
    assert.ok(performance.now() - began < LIMITS.goodbye + 400);
    await until(() => !alive(pid), 1000, 'the process to end');
    assert.equal(frame.state, 'closed'); assert.ok(log.end);
  });

test('only the needs it listed', async () => {
  const body = `const all = {}; for (const [r, v] of [['clock.now'], ['thread.shape', { form: 'line', size: 0, warmth: 0, seconds: 0 }],
      ['sound.play', { tone: 'bell', volume: 1 }], ['data.get'], ['memory.read'], ['constructor'], ['__proto__'], ['data.get '], ['done']])
      all[r] = (await tried(() => loom.ask(r, v))).join(': ');`;
  const { log } = await open('modest', `${body} for (const k in all) document.title = JSON.stringify(all);`, { needs: [] });
  await until(() => log.done, 2000, 'done');
  await sleep(200);
  const all = JSON.parse(frames.at(-1).view.webContents.getTitle());
  for (const [request, need] of [['clock.now', 'clock'], ['thread.shape', 'thread'], ['sound.play', 'sound'], ['data.get', 'data']])
    assert.equal(all[request], `error: The app did not list the need "${need}".`);
  for (const request of ['memory.read', 'constructor', 'data.get ']) assert.equal(all[request], `error: There is no request "${request}".`);
  assert.match(all.done, /^ok/);
  assert.equal(log.lights.length + log.sounds.length, 0);
});

test('A4: values out of range are limited, wrong ones refused', async () => {
  const { value, log } = await result('wild', `const ask = (r, v) => tried(() => loom.ask(r, v)).then(([s]) => s); const c = { form: 'circle', size: .5, warmth: .5, seconds: 1 };
    return [await ask('thread.shape', { form: 'circle', size: 9, warmth: -3, seconds: 1e9 }), await ask('thread.shape', { form: 'line', size: Infinity, warmth: -Infinity, seconds: -1 }),
      await ask('sound.play', { tone: 'low', volume: 100 }),
      await ask('thread.shape', { ...c, size: NaN }), await ask('thread.shape', { ...c, size: '1' }), await ask('thread.shape', { ...c, form: 'face' }), await ask('thread.shape', { ...c, form: ['circle'] }),
      await ask('thread.shape'), await ask('thread.shape', 'x'), await ask('sound.play', { tone: 'siren', volume: 1 }), await ask('data.set'), await ask('data.set', 'x'.repeat(256 * 1024)), await ask('data.set', 'é'.repeat(130 * 1024))]`);
  assert.deepEqual(value, ['ok', 'ok', 'ok', ...Array(10).fill('error')]);
  assert.deepEqual(log.lights.map(({ at: _, ...v }) => v), [
    { form: 'circle', size: 1, warmth: 0, seconds: LIMITS.seconds }, { form: 'line', size: 1, warmth: 0, seconds: 0 }]);
  assert.deepEqual(log.sounds, [{ tone: 'low', volume: 1 }]);
});

test('data comes back as it was, up to 256 KB', async () => {
  const { value } = await result('keeper', `const doc = { text: 'x'.repeat(256 * 1024 - 11) }; await loom.ask('data.set', doc);
    const back = await loom.ask('data.get'); return JSON.stringify(back) === JSON.stringify(doc) && JSON.stringify(doc).length;`);
  assert.equal(value, 256 * 1024);
});

test('A18: pause and stop act at once, whatever the app does', async () => {
  const { frame, log } = await open('stubborn', `setInterval(() => { loom.ask('thread.shape', { form: 'circle', size: 1, warmth: 1, seconds: 9 }).catch(() => {});
      loom.ask('sound.play', { tone: 'soft', volume: 1 }).catch(() => {}); }, 20);
    loom.on('stop', () => loom.ask('data.set', { saved: true })); loom.on('pause', () => { throw new Error('no'); });`);
  await until(() => log.lights.length > 5 && log.sounds.length > 5, 2000, 'light and sound');
  frame.pause();
  assert.deepEqual(log.calls, ['freeze', 'silence']);
  const count = [log.lights.length, log.sounds.length];
  await sleep(400);
  assert.deepEqual([log.lights.length, log.sounds.length], count);
  assert.deepEqual(log.problems, ['pause: no']);
  frame.resume();
  await until(() => log.lights.length > count[0], 1000, 'light after resume');
  const stopped = frame.stop();
  assert.deepEqual(log.calls, ['freeze', 'silence', 'release', 'silence']);
  const after = log.lights.length;
  await stopped;
  assert.equal(log.lights.length, after);
  assert.deepEqual(docs.get('stubborn'), { saved: true });
  assert.equal(log.end, 'stopped');
});

test('a crash or window.close ends it cleanly', async () => {
  const a = await open('fragile', ''); a.frame.view.webContents.forcefullyCrashRenderer();
  await until(() => a.log.end, 2000, 'the end'); assert.match(a.log.end, /^crashed/); assert.ok(a.log.calls.includes('release'));
  const b = await open('fragile', 'await wait(100); window.close()'); await sleep(500);
  assert.equal(b.log.end, 'closed itself');
  b.frame.close(); b.frame.close(); await b.frame.stop();
});

test('A6: what is not an app does not open', async () => {
  const size = (n) => '<!doctype html>'.padEnd(n, ' ');
  const { frame } = launch('big', size(200 * 1024)); await frame.ready; frame.close();
  assert.throws(() => launch('big', size(200 * 1024 + 1)), /larger than 200 KB/);
  assert.throws(() => launch('odd', 'x', { needs: ['files'] }), /Unknown need/);
  assert.throws(() => launch('odd', 'x', { needs: 'clock' }), /must be a list/);
  assert.throws(() => launch('odd', undefined), /page/);
});

test('errors in an app are heard, also a page that cannot be read as code', async () => {
  const a = launch('wrong', '<script>this is not code</script>'); await a.frame.ready;
  await until(() => a.log.problems.length, 1000, 'the first'); assert.match(a.log.problems[0], /SyntaxError/);
  const b = await open('wrong', 'setTimeout(() => nothing.at.all()); Promise.reject(new Error("x"));');
  await until(() => b.log.problems.length > 1, 1000, 'the others'); assert.match(b.log.problems.join(), /nothing is not defined/);
});

test('A15: colour and type come from the look, an app can set its own, and they follow a change', async () => {
  const see = `const s = () => { const c = getComputedStyle(document.body); return [c.color, c.fontSize, c.backgroundColor]; }`;
  const style = (c) => `:root { --loom-text: ${c}; --loom-size: 31px; color: var(--loom-text); font-size: var(--loom-size); }`;
  const { value, frame } = await result('dressed', `${see}; loom.on('pause', () => loom.ask('data.set', s())); return s();`, { style: style('rgb(1, 2, 3)') });
  assert.deepEqual(value, ['rgb(1, 2, 3)', '31px', 'rgba(0, 0, 0, 0)']); // A20: see-through
  frame.dress(style('rgb(4, 5, 6)')); docs.delete('dressed'); frame.pause();
  await until(() => docs.has('dressed'), 1000, 'the change');
  assert.equal(docs.get('dressed')[0], 'rgb(4, 5, 6)');
  const own = await result('paper', `${see}; const c = document.createElement('style'); c.textContent = 'html { color: rgb(9, 9, 9) } body { background: white }'; document.head.append(c); return s();`, { style: style('rgb(1, 2, 3)') });
  assert.deepEqual(own.value.filter((_, i) => i !== 1), ['rgb(9, 9, 9)', 'rgb(255, 255, 255)']);
});

test('an app that never touches her light works', async () => {
  const { log } = await result('picture', `const c = document.createElement('canvas'); document.body.append(c); c.getContext('2d').fillRect(0, 0, 9, 9); return 1;`, { needs: ['data'] });
  assert.equal(log.lights.length, 0);
});

test('a breathing app breathes, pauses, resumes and stops', async () => {
  const { frame, log } = launch('breath', breathing(0.5), { needs: ['thread'] });
  await frame.ready;
  await sleep(300); assert.equal(log.lights.length, 0);
  frame.start(); await sleep(2700);
  assert.ok(log.lights.length >= 5 && log.lights.length <= 6, `${log.lights.length} changes`);
  frame.pause(); const paused = log.lights.length;
  await sleep(700); assert.equal(log.lights.length, paused);
  frame.resume(); await until(() => log.lights.length > paused, 600, 'light after resume');
  await frame.stop();
  assert.deepEqual(log.problems, []); assert.equal(log.end, 'stopped');
});

test('an app never has the keyboard, also not for a moment while it loads', async () => {
  const { shell } = it;
  shell.focus(); shell.webContents.focus(); await sleep(200);
  let lost = 0;
  const look = setInterval(() => { if (!shell.webContents.isFocused()) lost += 1; }, 1);
  for (let i = 0; i < 5; i++) { const { frame } = launch('keys', page('')); await frame.ready; await sleep(50); frame.close(); await sleep(50); }
  clearInterval(look);
  assert.equal(lost, 0, `the keyboard was elsewhere in ${lost} looks`);
});

run();
