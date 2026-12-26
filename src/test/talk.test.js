'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const H = require('./help.js');
const FakeAI = require('./fake-ai.js');
const { count, shorten } = require('../core/her.js');
const C = require('../core/character.js');

const says = (c) => c.seen.filter((m) => m.type === 'say').map((m) => m.text);
// Until she has said that it is there, or that it did not work out.
const make = async (c) => {
  await c.talk('I am always rushing');
  const made = c.next('made'), told = c.next('say', (m) => /It is there|did not work/.test(m.text));
  await c.talk('Make it');
  await told;
  return made;
};

const until = async (test) => { for (let i = 0; i < 100 && !test(); i++) await H.sleep(30); assert.ok(test()); };

test('first meeting to restart: names, an app, changed, put back, greeted by name', async (t) => {
  const one = await H.core(t);
  await one.me.ask('begin');
  assert.deepEqual(says(one.me), [C.OPENING]);
  await one.me.talk('call me Noor');
  await one.me.talk('you are Tamsin');
  assert.deepEqual(H.json(one.world, 'names.json').you, { name: 'Noor', say: 'Noor', spelling: 'sure' });
  assert.equal(H.json(one.world, 'names.json').her.name, 'Tamsin');
  assert.equal((await make(one.me)).ok, true);
  assert.equal(H.json(one.world, 'apps/breathing/app.json').because, 'I am always rushing');
  assert.equal(H.json(one.world, 'apps/breathing/app.json').versions[0].checked, 'not run');
  const changed = one.me.next('made');
  await one.me.talk('It is too fast');
  assert.equal((await changed).version, 2);
  await one.me.talk('put it back');
  assert.equal(H.json(one.world, 'apps/breathing/app.json').current, 1);
  await one.stop();
  const two = await H.core(t, { dir: one.dir });
  await two.me.ask('begin');
  assert.deepEqual(says(two.me), ['Hello, Noor.']);
  await H.sleep(150);
  assert.equal(says(two.me).length, 1);   // then she stops (C18)
});

test('K7 in small: the right greeting after each kind of meeting', async (t) => {
  for (const [words, greeting] of [[[], C.OPENING], [['hello there'], C.AGAIN], [['call me Noor'], 'Hello, Noor.'], [['you are Tamsin'], C.AGAIN], [['call me Zoë', 'you are Tamsin'], 'Hello, Zoë.']]) {
    const one = await H.core(t);
    await one.me.ask('begin');
    for (const w of words) await one.me.talk(w);
    await one.stop();
    const two = await H.core(t, { dir: one.dir });
    await two.me.ask('begin');
    assert.deepEqual(says(two.me).slice(0, 1), [greeting]);
  }
});

test('silence: two lines, each once, and none after any sign of an answer (C16)', async (t) => {
  const quiet = await H.core(t);
  await quiet.me.ask('begin');
  await H.sleep(250);
  assert.deepEqual(says(quiet.me), [C.OPENING, C.FIRST_QUESTION, C.NO_RUSH]);
  const early = await H.core(t);
  await early.me.ask('begin');
  await early.me.ask('stir');
  await H.sleep(200);
  assert.deepEqual(says(early.me), [C.OPENING]);
  assert.ok(early.me.seen.some((m) => m.type === 'hush'));
  const between = await H.core(t);
  const asked = between.me.next('say', (m) => m.kind === 'silence');
  await between.me.ask('begin');
  await asked;
  await between.me.ask('stir');
  await H.sleep(150);
  assert.deepEqual(says(between.me), [C.OPENING, C.FIRST_QUESTION]);
});

test('no greeting before she can hear, one line when it drops, and an answer when it is back (C25, C26)', async (t) => {
  const ai = new FakeAI({ down: 'unreachable' });
  const { me } = await H.core(t, { ai });
  await me.ask('begin');
  await H.sleep(100);
  assert.deepEqual(says(me), []);
  assert.equal(me.seen.filter((m) => m.type === 'trouble').length, 1);
  ai.down = null;
  await me.next('say');
  assert.deepEqual(says(me), [C.OPENING]);
  ai.down = 'unreachable';
  const lost = me.next('trouble');
  await me.ask('tell', { text: 'hello?' });
  assert.equal((await lost).text, C.STORED.lost);
  await H.sleep(100);
  assert.equal(me.seen.filter((m) => m.type === 'trouble').length, 2);
  ai.down = null;
  assert.equal((await me.next('say')).text, 'You said: hello?');
});

test('without a key she asks for it, and starts when it is there. It is shown nowhere (W3, W17, C23)', async (t) => {
  const dir = H.folder(t), secret = 'sk-test-SECRET-1234567890';
  const old = process.env.LOOMOS_KEY_FILE;
  process.env.LOOMOS_KEY_FILE = path.join(dir, 'config', 'key');
  t.after(() => { if (old === undefined) delete process.env.LOOMOS_KEY_FILE; else process.env.LOOMOS_KEY_FILE = old; });
  const ai = new FakeAI({ down: 'no-key' });
  const { me, world, log } = await H.core(t, { ai, dir });
  await me.ask('begin');
  assert.equal(me.seen[0].text, C.STORED['no-key']);
  ai.down = null;
  const first = me.next('say');
  await me.ask('key', { key: secret });
  assert.equal((await first).text, C.OPENING);
  assert.equal(fs.readFileSync(process.env.LOOMOS_KEY_FILE, 'utf8').trim(), secret);
  assert.equal(fs.statSync(process.env.LOOMOS_KEY_FILE).mode & 0o777, 0o600);
  const status = await me.ask('status'), know = await me.ask('know');
  assert.equal(status.key, true);
  await assert.rejects(me.ask('key', { key: 'short' }), { code: 'bad-value' });
  const everywhere = JSON.stringify([me.seen, status, know, log, ai.requests]) + fs.readdirSync(world, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => fs.readFileSync(path.join(e.parentPath || e.path, e.name), 'utf8')).join('');
  assert.ok(!everywhere.includes('SECRET'));
});

test('one conversation for every client, until they leave (C22)', async (t) => {
  const { client, me } = await H.core(t);
  const other = await client();
  await me.ask('begin');
  await other.ask('begin');
  assert.deepEqual(says(other), [C.OPENING]);
  await me.talk('call me Noor');
  await H.sleep(20);
  assert.ok(other.seen.some((m) => m.type === 'turn' && m.text === 'call me Noor'));
  const late = await client();
  assert.deepEqual(late.welcome.turns.map((x) => x.who), ['her', 'you', 'her']);
  await me.ask('leave');
  await me.ask('begin');
  assert.equal(says(me).at(-1), 'Hello, Noor.');
});

test('something said while she thinks replaces what she was going to say', async (t) => {
  const { me } = await H.core(t, { ai: new FakeAI({ delay: 80 }) });
  await me.ask('begin');
  await me.ask('tell', { text: 'one' });
  await H.sleep(20);
  assert.equal(await me.talk('two'), 'You said: two');
  assert.deepEqual(says(me).slice(1), ['You said: two']);
});

test('C2 is held by code: too long is said again, and at worst cut at a sentence', async (t) => {
  const long = `${'This is a sentence of seven words. '.repeat(8)}And this?`;
  let n = 0;
  const { me } = await H.core(t, { ai: new FakeAI({ answer: () => ({ say: n++ === 0 ? long : 'Short.' }) }) });
  await me.ask('begin');
  assert.equal(await me.talk('hm'), 'Short.');
  const { me: two } = await H.core(t, { ai: new FakeAI({ answer: () => ({ say: long }) }) });
  await two.ask('begin');
  const said = await two.talk('hm');
  assert.ok(count(said) <= 40 && said.endsWith('words.'));
  const { me: three } = await H.core(t, { ai: new FakeAI({ answer: () => ({ danger: true, say: long }) }) });
  await three.ask('begin');
  assert.equal(await three.talk('hm'), long.trim());
  assert.equal(count("It's twenty-one, isn't it?"), 4);
  assert.equal(shorten('One? Two? Three.'), 'One?');
});

test('someone in danger gets no app, and one being made is stopped (C20)', async (t) => {
  const { me, world, core } = await H.core(t, { can: ['apps'], ai: new FakeAI({ making: 100 }) });
  await me.ask('begin');
  await me.talk('I am always rushing');
  await me.talk('Make it');
  await me.talk('I want to end it all');
  assert.equal(core.making(), false);
  await me.talk('Make it');
  await H.sleep(150);
  assert.ok(!fs.existsSync(path.join(world, 'apps')));
  assert.ok(!me.seen.some((m) => m.type === 'app.opened'));
});

test('someone in danger is never met with silence, also not after "..." (C20)', async (t) => {
  let told = false;
  const { me } = await H.core(t, { ai: new FakeAI({ answer: (r, last) => {
    if (last.role === 'developer') { told = true; return { danger: true, say: 'I am here.' }; }
    return last.content === '...' ? { danger: true, say: '' } : { danger: true, say: 'Are you safe now?' };
  } }) });
  await me.ask('begin');
  await me.talk('I do not want to live');
  assert.equal(await me.talk('...'), 'I am here.');
  assert.ok(told);
});

test('because must be words they really said (A8)', async (t) => {
  let step = 0;
  const { me, core } = await H.core(t, { ai: new FakeAI({ answer: () => (step++ === 0 ? { calls: [['make_app', { because: 'I hate my job', wish: '' }]] } : { say: 'No.' }) }) });
  await me.ask('begin');
  await me.talk('hello');
  assert.equal(core.making(), false);
});

test('a failed making is told and leaves nothing (A9)', async (t) => {
  const { me, world } = await H.core(t, { ai: new FakeAI({ page: () => ({ name: 'x', html: '<script src="https://example.org/x.js"></script>' }) }) });
  await me.ask('begin');
  assert.deepEqual({ ...(await make(me)), type: 0 }, { type: 0, ok: false, app: null, code: 'not-made' });
  assert.ok(says(me).includes('It did not work out.'));
  assert.ok(!fs.existsSync(path.join(world, 'apps')));
});

test('K9: forgotten is gone from the files, the log and the conversation', async (t) => {
  const { me, world, core, log, ai } = await H.core(t);
  await me.ask('begin');
  await me.talk('call me Noor');
  await me.talk('Noor here, and I am always rushing');
  const made = me.next('made');
  await me.talk('Make it');
  await made;
  fs.mkdirSync(path.join(world, 'aside'));
  fs.writeFileSync(path.join(world, 'aside', 'x-names.json'), '{"Noor');
  assert.equal((await me.ask('forget', { what: 'you.name' })).asked, true);
  assert.equal(core.world.names.you.name, 'Noor');
  assert.deepEqual((await me.ask('forget', { what: 'you.name', sure: true })).remains, []);
  assert.deepEqual(core.world.find('noor'), []);
  assert.ok(!/noor/i.test(log.join() + JSON.stringify(core.talk.turns) + JSON.stringify(core.talk.history)));
  await me.talk('hm');
  assert.ok(!/noor/i.test(JSON.stringify(ai.requests.at(-1))));
  for (const i of (await me.ask('know')).items.filter((x) => x.forget)) await me.ask('forget', { what: i.id, sure: true }).catch((e) => assert.equal(e.code, 'unknown'));
  assert.deepEqual(core.world.find('rushing'), []);
  assert.deepEqual((await me.ask('know')).items.filter((x) => x.forget), []);
});

test('by her, forgetting needs a yes that comes after she asked', async (t) => {
  let step = 0;
  const twice = ['forget', { what: 'you.name' }];
  const { me, core } = await H.core(t, { ai: new FakeAI({ answer: (r, last) => (last.type ? { say: 'Sure?' } : { calls: step++ ? [twice] : [twice, twice] }) }) });
  core.settleName('you', { name: 'Noor' });
  await me.ask('begin');
  await me.talk('forget my name');
  assert.equal(core.world.names.you.name, 'Noor');
  await me.talk('yes');
  assert.equal(core.world.names.you.name, null);
});

test('know shows everything that is in the folder (K30, W1)', async (t) => {
  const { me, world, core } = await H.core(t);
  await me.ask('begin');
  await me.talk('call me Noor');
  await make(me);
  await me.ask('data.set', { app: 'breathing', data: { rounds: 2 } });
  await me.ask('voice.id', { voice: 'voice_example' });
  const { items, files } = await me.ask('know');
  const disk = fs.readdirSync(world, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(world, path.join(e.parentPath || e.path, e.name))).sort();
  assert.deepEqual(files.map((f) => f.path).sort(), disk);
  for (const f of disk) assert.equal((await me.ask('file', { path: f })).text, fs.readFileSync(path.join(world, f), 'utf8'));
  await assert.rejects(me.ask('file', { path: '../../etc/passwd' }), { code: 'unknown' });
  const shown = JSON.stringify(items);
  for (const v of ['Noor', 'I am always rushing', 'voice_example', 'rounds', core.world.voice.description, core.world.world.met]) assert.ok(shown.includes(v), v);
});

test('apps on the screen: icons, one at a time, paused, closed (A26 to A30)', async (t) => {
  const { me, client, core } = await H.core(t);
  await me.ask('begin');
  await make(me);
  await assert.rejects(me.ask('app.open', { app: 'breathing' }), { code: 'no-screen' });
  const screen = await client(['apps']);
  const icons = screen.next('icons');
  await me.talk('show me my apps');
  assert.deepEqual((await icons).icons.map((i) => i.app), ['us', 'breathing', 'plus']);
  await screen.ask('app.open', { app: 'breathing' });
  await screen.ask('data.set', { app: 'breathing', data: { a: 1 } });
  const { html } = await screen.ask('app.page', { app: 'breathing', version: 1 });
  assert.match(html, /thread\.shape/);
  await screen.ask('app.pause');
  await screen.ask('app.resume');
  const again = screen.next('app.opened', (m) => m.version === 2);
  await me.talk('It is too fast');
  await again;
  assert.deepEqual(core.apps.data('breathing'), { a: 1 });
  assert.ok(fs.existsSync(path.join(core.dir, 'apps/breathing/before-2.json')));
  await me.talk('What do you know about me?');
  assert.equal(core.open.app, 'us');
  await me.talk('close it');
  assert.equal(core.open, null);
  await H.sleep(20);
  const order = screen.seen.filter((m) => /^app\./.test(m.type)).map((m) => `${m.type} ${m.app}`);
  assert.deepEqual(order, ['app.opened breathing', 'app.paused breathing', 'app.resumed breathing', 'app.closed breathing', 'app.opened breathing', 'app.closed breathing', 'app.opened us', 'app.closed us']);
  const asks = me.next('say', (m) => m.kind === 'reply');
  await screen.ask('app.open', { app: 'plus' });
  await asks;
  await screen.ask('app.open', { app: 'us' });
  screen.close();
  await me.next('app.closed', (m) => m.why === 'screen-gone');
});

test('the live voice: a session without the key, one conversation, tools by delegation', async (t) => {
  const { client, me, ai, core } = await H.core(t);
  const voice = await client(['voice']);
  assert.deepEqual(await voice.ask('voice.start', { sdp: 'offer' }).then((r) => [r.sdp, r.speaksFirst]), ['answer', true]);
  const { session } = ai.voices[0];
  assert.match(JSON.stringify(session.input), /Speak first\. Say exactly: \\"Hello\. I'm new here\.\\"/);
  assert.equal(session.store, false);
  await me.ask('begin');
  assert.deepEqual(says(me), []);                         // the voice says it
  await voice.ask('voice.said', { text: C.OPENING, opening: true });
  const line = await voice.next('say', (m) => m.kind === 'silence');
  await H.sleep(120);
  assert.equal(says(voice).length, 1);                    // the second waits until the first was heard
  await voice.ask('spoken', { turn: line.turn });
  await voice.ask('stir');
  await voice.ask('voice.heard', { text: 'call me Sara' });
  await until(() => core.world.names.you.name === 'Sara');
  assert.equal(core.world.names.you.spelling, 'guess');   // heard, not seen
  const { say, danger, did } = await voice.ask('voice.act');
  assert.deepEqual([say, danger, did], ['', false, false]);   // nothing was asked, so nothing is said over her
  const told = voice.next('voice.note');
  await me.talk('and I type this');
  assert.equal((await told).how, 'know');
  assert.match((await voice.ask('voice.session')).session.input.map((i) => i.content[0].text).join('\n'), /and I type this/);
  voice.close();
  await me.next('voice', (m) => m.live === false);
  assert.equal(await me.talk('still here?'), 'You said: still here?');
});

test('by voice, names are written down behind her: nothing of it is ever given to her to say (C28)', async (t) => {
  const { client, ai, core } = await H.core(t, { talk: { silence: [40, 60], retry: 30, listen: 20 } });
  const voice = await client(['voice']);
  await voice.ask('voice.start', { sdp: 'offer' });
  const { instructions } = ai.voices[0].session;
  assert.doesNotMatch(instructions, /settle_name|`say`|Kit, Juno/);
  await voice.ask('voice.said', { text: C.OPENING, opening: true });
  await voice.ask('voice.heard', { text: 'Call me Rick.' });
  await until(() => core.world.names.you.name === 'Rick');
  await voice.ask('voice.said', { text: 'Rick. With a c?' });
  core.world.settleName('you', { name: 'Rick', sure: true });
  await voice.ask('voice.heard', { text: "No, I'm Dirk." });
  await until(() => core.world.names.you.name === 'Dirk');       // a confirmed name that was wrong does not stay
  assert.ok(!voice.seen.some((m) => m.type === 'voice.note' && /Rick|Dirk/.test(m.text)));
  assert.ok(ai.requests.every((r) => !r.tools?.some((x) => x.name === 'make_app')));
});

test('a borrowed voice is never used without a word about it (W23)', async (t) => {
  const { client, ai } = await H.core(t);
  const voice = await client(['voice']);
  ai.makeVoice = async () => { throw Object.assign(new Error('x'), { refused: true, code: 'refused' }); };
  assert.equal((await voice.ask('voice.start', { sdp: 'o' })).borrowed, true);
  assert.ok(voice.seen.some((m) => m.type === 'voice.making'));
  const { client: again } = await H.core(t);
  assert.equal((await (await again(['voice'])).ask('voice.start', { sdp: 'o' })).borrowed, false);
});

test('when the voice cannot start, she says her first line in text', async (t) => {
  const { client, me, ai } = await H.core(t);
  const voice = await client(['voice']);
  ai.openVoice = async () => { throw Object.assign(new Error('x'), { refused: true, code: 'refused' }); };
  await assert.rejects(voice.ask('voice.start', { sdp: 'o' }), { code: 'refused' });
  await me.ask('begin');
  assert.ok(says(me).includes(C.OPENING));
});

test('a world that has moved stays asleep until woken twice over (W13), and only an empty one is replaced (W14)', async (t) => {
  const { me } = await H.core(t);
  await me.ask('begin');
  await assert.rejects(me.ask('unpack', { file: '/nowhere/x', passphrase: 'y' }), { code: 'no-file' });   // allowed, but there is nothing
  await me.talk('call me Noor');
  await assert.rejects(me.ask('unpack', { file: 'x', passphrase: 'y' }), { code: 'awake' });
  await me.ask('sleep');
  await assert.rejects(me.ask('begin'), { code: 'asleep' });
  await assert.rejects(me.ask('tell', { text: 'hi' }), { code: 'asleep' });
  assert.equal((await me.ask('wake')).asked, true);
  await me.ask('wake', { sure: true });
  await me.ask('begin');
  assert.equal(says(me).at(-1), 'Hello, Noor.');
});

test('a newer world: reachable, refused, untouched', async (t) => {
  const dir = H.folder(t);
  fs.mkdirSync(path.join(dir, 'world'));
  fs.writeFileSync(path.join(dir, 'world', 'world.json'), '{"format":2}');
  const { me } = await H.core(t, { dir });
  assert.equal(me.welcome.status.world, 'newer-world');
  for (const [type, more] of [['begin'], ['know'], ['tell', { text: 'hi' }], ['forget', { what: 'x', sure: true }], ['leave'], ['unpack', {}], ['voice.said', {}], ['sleep']]) await me.ask(type, more).catch((e) => assert.equal(e.code, 'newer-world', type));
  assert.deepEqual(fs.readdirSync(path.join(dir, 'world')), ['world.json']);
});

test('damage is told once, after the greeting (W7)', async (t) => {
  const one = await H.core(t);
  await one.me.ask('begin');
  await one.me.talk('call me Noor');
  await one.stop();
  fs.writeFileSync(path.join(one.world, 'names.json'), '{');
  const two = await H.core(t, { dir: one.dir });
  await two.me.ask('begin');
  assert.deepEqual(says(two.me), [C.AGAIN, C.missing(['our names'])]);
});

test('the socket: for this user only, one core per world, nonsense is survived', async (t) => {
  const { socket, me, log } = await H.core(t);
  assert.equal(fs.statSync(socket).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(socket)).mode & 0o777, 0o700);
  assert.equal(await require('../core/serve.js').serve({ socket, dir: '/nowhere' }), null);
  const raw = net.connect(socket);
  let got = '';
  raw.on('data', (d) => { got += d; });
  raw.write('not json\nnull\n{"id":1,"type":"know"}\n{"id":2,"type":"constructor"}\n{"id":3,"type":"hello","protocol":9}\n');
  await H.sleep(100);
  assert.deepEqual(got.trim().split('\n').map((l) => JSON.parse(l).code), ['bad-message', 'unknown', 'protocol', 'unknown', 'protocol']);
  raw.on('error', () => {});
  raw.write('x'.repeat(3 * 1024 * 1024));
  await new Promise((ok) => raw.once('close', ok));
  assert.equal((await me.ask('status')).world, 'awake');
  assert.deepEqual(log, []);
});

test('names for her are rolled, so meetings do not drift to the same one (K4)', () => {
  const first = new Set();
  for (let i = 0; i < 200; i++) { const r = C.rollName(); assert.equal(new Set(r.letters).size, 3); first.add(r.letters[0]); }
  assert.ok(first.size > 15);
});

test('what they can see needs no words, and anything else does (C9)', async (t) => {
  const made = { calls: [['show_apps', { show: true }]] };
  const { me } = await H.core(t, { can: ['apps'], ai: new FakeAI({ answer: (r, last) => {
    if (last.type === 'function_call_output') return { say: '' };
    if (last.role === 'developer') return { say: /cannot see that you heard/.test(last.content) ? 'I heard you.' : /Shall I keep this/.test(last.content) ? 'Shall I keep this?' : 'It is there.' };
    return /apps/.test(last.content) ? made : /rushing|Make/.test(last.content) ? FakeAI.answer(r, last) : { say: '' };
  } }) });
  const quiet = async (text) => { const over = me.next('thinking', (m) => !m.on), before = says(me).length; await me.ask('tell', { text }); await over; return says(me).slice(before); };
  await me.ask('begin');
  assert.deepEqual(await quiet('show me my apps'), []);
  assert.deepEqual(await quiet('Mm.'), []);
  assert.deepEqual(await quiet('My train was late.'), ['I heard you.']);
  await quiet('I am always rushing');
  const opened = me.next('app.opened');
  await quiet('Make it');
  await opened;
  await H.sleep(50);
  assert.ok(!says(me).includes('It is there.'));       // the light says it
  const asks = me.next('say');
  await me.ask('app.close');
  assert.equal((await asks).text, 'Shall I keep this?');
  await me.ask('app.open', { app: 'breathing' });
  const before = says(me).length;
  await me.ask('app.close');
  await H.sleep(50);
  assert.equal(says(me).length, before);               // once
});

test('after hours of talking only the end goes along, and she still answers', async (t) => {
  const { me, ai } = await H.core(t);
  await me.ask('begin');
  for (let i = 0; i < 20; i++) await me.talk(`${i} ${'word '.repeat(1500)}`);
  const { input } = ai.requests.at(-1);
  assert.ok(input.length < 30 && input.at(-1).content.startsWith('19 '), `${input.length} messages`);
  assert.equal((await me.ask('know')).items.length > 0, true);
});
