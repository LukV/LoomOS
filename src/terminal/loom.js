#!/usr/bin/env node
'use strict';
// The terminal: the same conversation in text, and what she keeps in full (C21 to C24).
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { connect } = require('../core/client.js');

const HELP = `Type to talk to her. These lines are for LoomOS itself:

  know                    everything she keeps, and where it came from
  show <file>             one file of her world, as it is
  forget <number>         remove a line of know, for good
  changes                 what she changed, and when
  put back [app] [n]      back to the version before, or to version n
  change <app>: <words>   have an app changed
  apps                    her apps
  open <app>, close       show an app on the screen, or close it
  name <you>              correct how your name is spelled
  her name <name>         correct how hers is spelled
  voice <id>              use a voice you already have ("voice none" to stop)
  key                     give the key for the AI service. It is never shown again
  status                  how the system is, and what was sent
  pack [file]             put her world in one file, locked with a passphrase
  unpack <file>           bring her here from such a file
  wake                    start her here again after she moved
  wifi, join <number>     the networks nearby, and going onto one
  passphrase              on a stick: lock her world with words only you know
  step back, step forward to the LoomOS before this one, and undo that
  leave                   end the conversation
  stop                    stop LoomOS in the background
  help                    this

Start a line with a space to say one of these words to her.`;

const STICK = {
  open: 'This stick is not locked. Whoever finds it can read what she keeps. To lock it: passphrase',
  sealed: 'This stick is locked with your passphrase.',
  lost: 'There is no room for her on this stick. Nothing is kept.',
};
const inside = process.env.LOOMOS_VIEW === '1';   // shown by the graphical layer, which understands the colours and conceals after \x1b[8m
const tty = (process.stdout.isTTY || inside) && !('NO_COLOR' in process.env) && process.env.TERM !== 'dumb';
const paint = (rgb) => (s) => (tty ? `\x1b[38;2;${rgb}m${s}\x1b[39m` : s);
const amber = paint('255;205;130'), cool = paint('150;225;215'), grey = paint('150;130;118');
const ROOM = '#1d1210';

const lines = [];   // read in order, one at a time
let rl, core, wakeUp = () => {}, listed = [], nearby = [], hushed = false, ending = false, thinking = false, making = false, askedFor = null, lastSent = '';

// Control characters could move the cursor or change the window, and these texts come from elsewhere.
const safe = (s) => String(s).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');
function print(s) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) { process.stdout.write(`${s}\n`); return; }
  readline.clearLine(process.stdout, 0);
  readline.cursorTo(process.stdout, 0);
  process.stdout.write(`${s}\n`);
  if (!hushed) rl.prompt(true);
}
const note = (s) => print(grey(safe(s)));
const her = (s) => print(`${amber(safe(s))}\n`);

// `exact` keeps spaces at the ends, because they count in a passphrase.
function question(text, { hidden = false, exact = false } = {}) {
  const taken = (line) => (exact ? line || '' : (line || '').trim());
  note(text);
  if (lines.length) return Promise.resolve(taken(lines.shift()));   // a script typed ahead
  if (inside && hidden) process.stdout.write('\x1b[8m');
  return new Promise((ok) => {
    askedFor = (line) => { askedFor = null; hushed = false; ok(taken(line)); };
    hushed = hidden;
    if (hidden && process.stdin.isTTY) rl._writeToOutput = () => {};   // nothing that is typed appears
  }).finally(() => { delete rl._writeToOutput; if (hidden) process.stdout.write(inside ? '\x1b[28m' : '\n'); });
}
const yes = async (text) => /^(y|yes|j|ja)$/i.test(await question(`${text} (yes or no)`));
// As a person writes it: from here, or from their home folder.
const place = (name) => path.resolve(name.replace(/^~(?=\/|$)/, os.homedir()));
const size = (n) => (n < 1024 ? `${n} bytes` : `${(n / 1024).toFixed(1)} KB`);
const when = (iso) => (iso ? iso.slice(0, 16).replace('T', ' ') : '');

// Each: the exact form it takes, and what it does. Anything else is said to her.
const COMMANDS = [
  [/^help$/i, async () => note(HELP)],
  [/^know$/i, async () => {
    const { items, files } = await core.ask('know');
    listed = items;
    note(items.map((it, i) => `${String(i + 1).padStart(3)}  ${it.label}: ${it.value}\n     ${it.from}${it.forget ? '' : '. Not something to forget'}`).join('\n'));
    note(`\nThe files themselves (show <file>):\n${files.map((f) => `     ${f.path}  ${size(f.bytes)}`).join('\n')}`);
  }],
  [/^show (\S+[./]\S+)$/i, async ([, name]) => note((await core.ask('file', { path: name })).text)],
  [/^forget (\d+)$/i, async ([, n]) => {
    if (!listed.length) listed = (await core.ask('know')).items;
    const it = listed[n - 1];
    if (!it) return note('There is no such line. Type know to see them.');
    const { text } = await core.ask('forget', { what: it.id });
    if (!await yes(`${it.label}: ${it.value}\n${text}`)) return note('Kept.');
    const { remains } = await core.ask('forget', { what: it.id, sure: true });
    listed = [];
    note(remains.length ? `Forgotten, but the words are still inside: ${remains.join(', ')}. Forget the app to remove that too.` : 'Forgotten.');
  }],
  [/^changes$/i, async () => {
    const { changes } = await core.ask('changes');
    note(changes.map((c) => `${when(c.made)}  ${c.name}, version ${c.version}${c.current ? ' (in use)' : ''}: ${c.repair ? `repaired, ${c.repair}` : c.asked ? `you said "${c.asked}"` : 'the first'}${c.checked ? `. Check: ${c.checked}` : ''}`).join('\n'));
  }],
  [/^put back(?: ([a-z0-9-]*[a-z][a-z0-9-]*))?(?: (\d+))?$/i, async ([, app, n]) => {
    const r = await core.ask('app.put-back', { app, version: n ? Number(n) : null });
    note(`${r.name} is back at version ${r.now}. To undo this: put back ${r.app} ${r.was}`);
  }],
  [/^change ([a-z0-9-]+): (.+)$/i, async ([, app, asked]) => { await core.ask('app.change', { app, asked }); }],
  [/^apps$/i, async () => {
    const { icons } = await core.ask('apps');
    note(icons.map((i) => (i.kind === 'plus' ? '  +  tell her what you would like more of' : `  ${i.kind === 'always' ? '*' : 'o'}  ${i.name} (${i.app})`)).join('\n'));
  }],
  [/^open (\S+)$/i, async ([, app]) => {
    if (app === 'us') { note('The same is in the terminal:'); await command('know'); }
    await core.ask('app.open', { app }).catch((err) => {
      if (app === 'us' && err.code === 'no-screen') return;
      if (err.code !== 'no-screen') throw err;
      note('An app is made of light, and this is only text, so I cannot show it here. It is kept, and you can still change it and put it back.');
    });
  }],
  [/^close$/i, async () => { await core.ask('app.close'); }],
  [/^name (\S.*)$/i, async ([, name]) => note(`Kept: ${(await core.ask('name', { who: 'you', name })).name.name}`)],
  [/^her name (\S.*)$/i, async ([, name]) => note(`Kept: ${(await core.ask('name', { who: 'her', name })).name.name}`)],
  [/^voice (\S+)$/i, async ([, id]) => { await core.ask('voice.id', { voice: id === 'none' ? null : id }); note('Kept. You hear it the next time the voice starts.'); }],
  [/^key$/i, async () => {
    const key = await question('Type or paste the key. It will not be shown.', { hidden: true });
    if (!key) return note('Nothing changed.');
    await core.ask('key', { key });
    note('Kept on this computer, outside her world.');
  }],
  [/^status$/i, async () => {
    const s = await core.ask('status');
    note([`LoomOS ${s.version}. World: ${s.world}. Key: ${s.key ? 'there is one' : 'none'}. Voice: ${s.voice ? 'on' : 'off'}, ${s.ownVoice ? 'her own' : 'not her own yet'}. Screen: ${s.screen ? 'yes' : 'no'}.`,
      ...(STICK[s.system.stick] ? [STICK[s.system.stick]] : []),
      s.system.internet === null ? 'Internet: not known.' : `Internet: ${s.system.internet ? 'yes' : 'no'}.`,
      `Sent since LoomOS started: ${s.sent.requests} times, ${size(s.sent.bytes)}${s.sent.last ? `, last to ${s.sent.last.to}: ${s.sent.last.what}` : ''}.`].join('\n'));
  }],
  [/^pack(?: (\S.*))?$/i, async ([, name]) => {
    const file = place(name || 'her.loom');
    const passphrase = await question('Choose a passphrase of at least 8 characters. Without it the file can never be opened, not even by me.', { hidden: true, exact: true });
    if (!passphrase) return note('Nothing was packed.');
    if (passphrase !== await question('Once more.', { hidden: true, exact: true })) return note('Those were not the same. Nothing was packed.');
    note('Packing, and opening it again to check. This takes a few seconds.');
    const r = await core.ask('pack', { file, passphrase });
    note(`Packed and checked: ${r.file}, ${size(r.bytes)}. The key for the AI service is not in it: you type that again on the other computer.`);
    if (!await yes('Is she leaving this computer?')) return note('Then the file is a backup, and she stays.');
    await core.ask('sleep');
  }],
  [/^unpack (\S.*)$/i, async ([, name]) => {
    if ((await core.ask('status')).world === 'asleep' && !await yes('She has moved away from here, and the world that stayed behind sleeps. Unpacking replaces it for good. Go on?')) return note('Nothing changed.');
    const passphrase = await question('The passphrase of that file.', { hidden: true, exact: true });
    await core.ask('unpack', { file: place(name), passphrase });
    note('Everything is in place.');
    const now = await core.ask('status');
    if (now.world === 'asleep') return note('She was asleep when this was packed. Type wake to start her here.');
    if (!now.key) note('This computer needs its own key for the AI service. Type key to give one.');
    await core.ask('begin');
  }],
  [/^wake$/i, async () => {
    const r = await core.ask('wake');
    if (r.asked) { if (!await yes(r.text)) return note('She sleeps on.'); await core.ask('wake', { sure: true }); }
    await core.ask('begin');
  }],
  [/^wifi$/i, async () => {
    nearby = (await core.ask('networks')).networks;
    note(nearby.map((n, i) => `${String(i + 1).padStart(3)}  ${n.name}  ${n.strength}%${n.locked ? ', needs a password' : ''}${n.current ? ' (in use)' : ''}`).join('\n') || 'There are none.');
  }],
  [/^join (\d+)$/i, async ([, n]) => {
    const it = nearby[n - 1];
    if (!it) return note('There is no such line. Type wifi to see them.');
    const password = it.locked ? await question(`The password of ${it.name}. Nothing when this computer knows it.`, { hidden: true }) : '';
    note('One moment.');
    await core.ask('network.join', { name: it.name, ...(password && { password }) });
    note(`On ${it.name}.`);
  }],
  [/^passphrase$/i, async () => {
    const passphrase = await question('Choose at least eight characters. Without them this stick can never be opened again, not even by me.', { hidden: true });
    if (passphrase !== await question('Once more.', { hidden: true })) return note('Those were not the same. Nothing changed.');
    await core.ask('passphrase', { passphrase });
    note('Kept. The stick asks for it each time it starts.');
  }],
  // The launcher does it, because it must also work when nothing here does: loom step-back.
  [/^step[- ](back|forward)$/i, async ([, way]) => {
    if (!process.env.LOOMOS_LAUNCHER) return note('This LoomOS was not installed, so there is no other version of it.');
    ending = true;   // stepping stops the core
    const r = require('node:child_process').spawnSync(process.env.LOOMOS_LAUNCHER, [`step-${way.toLowerCase()}`], { encoding: 'utf8' });
    note(r.stdout.trim() || 'That did not work.');
    if (r.status === 0) finish(); else ending = false;
  }],
  [/^leave$/i, async () => { await core.ask('leave'); finish(); }],
  [/^stop$/i, async () => { ending = true; await core.ask('stop'); }],
];
async function command(line) {
  for (const [form, work] of COMMANDS) {
    const m = line.match(form);
    if (m) { await work(m); return true; }
  }
  return false;
}

async function take(line) {
  if (askedFor) return askedFor(line);
  if (!line.trim()) return;
  try {
    if (/^\s/.test(line) || !await command(line.trimEnd())) await core.ask('tell', { text: line.trim() });
  } catch (err) { if (!ending) note(err.message); }
}

const EVENTS = {
  say: (m) => her(m.text),
  turn: (m) => { if (m.via === 'voice') { if (m.who === 'you') print(`${cool(`  ${safe(m.text)}`)}\n`); else her(m.text); } },
  trouble: (m) => { if (m.text) her(m.text); if (/key/.test(m.code)) note('Type key to give one.'); },
  back: () => note('The connection is back.'),
  // While there is no connection this is asked every few seconds. Once is enough to know.
  sent: (m) => { const same = !m.bytes && m.what === lastSent; lastSent = m.what; if (!same) note(`[sent to ${m.to}: ${m.what}, ${m.bytes ? size(m.bytes) : 'nothing else'}]`); },
  names: (m) => note(`[kept: ${[m.names.you.name && `you are ${m.names.you.name}${m.names.you.spelling === 'guess' ? ' (the spelling is a guess, correct it with: name <you>)' : ''}`, m.names.her.name && `she is ${m.names.her.name}`].filter(Boolean).join(', ')}]`),
  making: (m) => { making = true; note(m.change ? '[making a new version]' : '[making]'); },
  made: (m) => {
    making = false;
    if (m.ok) note(`[${m.name}, version ${m.version}, is kept. This window shows only text, so an app cannot be seen here]`);
  },
  'put-back': (m) => note(`[${m.name}: version ${m.was} to ${m.now}]`),
  'app.opened': (m) => note(`[on the screen: ${m.name}]`),
  'app.closed': () => note('[closed]'),
  thinking: (m) => { thinking = m.on; },
  voice: (m) => note(m.live ? '[the voice is on: your microphone goes to OpenAI (api.openai.com) until it is off]' : '[the voice is off]'),
  world: (m) => note(m.state === 'asleep' ? 'She has moved. This world is kept asleep. Type wake to start her here again.' : `[world: ${m.state}]`),
  gone: () => { if (ending) return finish(); note('LoomOS stopped. Start loom again.'); finish(1); },
};

function finish(code = 0) {
  if (process.stdout.isTTY && tty) process.stdout.write('\x1b]111\x07\x1b[0m');
  ending = true;
  core?.close();
  process.exit(code);
}
const settled = async () => { do await new Promise((ok) => setTimeout(ok, 150)); while (thinking || making); };

async function main() {
  const once = process.argv.slice(2).join(' ');
  if (/^(help|--help|-h)$/.test(once)) { process.stdout.write(`${HELP}\n`); return; }
  rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: tty ? '\x1b[38;2;150;225;215m> ' : '> ', terminal: process.stdin.isTTY && process.stdout.isTTY });
  rl.on('line', (l) => { if (askedFor) askedFor(l); else { lines.push(l); wakeUp(); } });
  rl.on('close', () => { lines.push(null); if (askedFor) askedFor(''); wakeUp(); });
  rl.on('SIGINT', () => finish());

  core = await connect({ start: true });
  for (const [type, work] of Object.entries(EVENTS)) core.on(type, work);
  if (once) {
    if (!await command(once)) { note(`I do not know "${once}". loom help shows what there is.`); finish(1); }
    await settled();
    finish();
  }
  if (tty) process.stdout.write(`\x1b]11;${ROOM}\x07`);
  if (process.stdin.isTTY) process.stdin.on('keypress', () => { if (!askedFor && rl.line) core.ask('stir').catch(() => {}); });
  note('help shows what you can type. What you say goes to OpenAI, and each time is shown here.');
  for (const t of core.welcome.turns) if (t.who === 'you') print(cool(`  ${safe(t.text)}`)); else her(t.text);
  await core.ask('begin').catch((err) => note(err.code === 'asleep' ? `${err.message} Type wake to start her here again, or unpack <file>.` : err.message));   // she greets first
  while (true) {
    if (!lines.length) await new Promise((ok) => { wakeUp = ok; });
    const line = lines.shift();
    if (line === undefined) continue;
    if (line === null) { if (!process.stdin.isTTY) await settled(); return finish(); }
    await take(line);
    if (!process.stdin.isTTY && !inside) await settled();   // a script waits for her, a person need not
  }
}
main().catch((err) => {
  process.stderr.write(`LoomOS does not answer (${err.code || err.message}).\n`);
  process.exit(1);
});
