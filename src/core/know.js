'use strict';
// Everything she keeps, as a list and as the files themselves (A38), and how each thing is forgotten (W2).
// `know` in the terminal and the app that is always there both show exactly this (A40).
const { refuse } = require('./fail.js');
const { save } = require('./world.js');

const heard = (p) => (p.spelling === 'sure' ? 'you typed or confirmed it' : 'I heard it, the spelling is my guess');

function items(world, apps) {
  const { you, her } = world.names;
  const list = [];
  // `part` is where the app that is always there shows it: what I know, or how I am (A39).
  const add = (id, label, value, from, forget = true) => list.push({ id, part: /^(look|voice)/.test(id) ? 'how' : 'know', label, value, from, forget });
  const aloud = (p) => (p.say && p.say.toLowerCase() !== p.name.toLowerCase() ? `${p.name} (say ${p.say})` : p.name);
  if (you.name) add('you.name', 'What I call you', aloud(you), heard(you));
  if (her.name) add('her.name', 'What you call me', aloud(her), 'we settled on it together');
  if (world.world.met) add('met', 'When we met', world.world.met, 'the clock of this computer', false);
  for (const a of apps.list()) {
    add(`apps/${a.id}`, 'An app I made', `${a.name}, version ${a.current} of ${a.versions.length}`, a.versions[0].made);
    if (a.because) add(`apps/${a.id}/because`, `Why I made ${a.name}`, a.because, 'your words');
    for (const v of a.versions) if (v.asked) add(`apps/${a.id}/asked/${v.n}`, `Why ${a.name} has a version ${v.n}`, v.asked, 'your words');
    const kept = apps.data(a.id), copies = world.files().filter((f) => f.path.startsWith(`apps/${a.id}/before-`) && f.path.endsWith('.json') && world.readFile(f.path).trim() !== 'null').length;
    if (kept !== null || copies) add(`apps/${a.id}/data`, `What you did in ${a.name}`, JSON.stringify(kept), copies ? `the app kept it, with ${copies === 1 ? 'one earlier copy' : `${copies} earlier copies`}` : 'the app kept it');
  }
  const l = world.looks.versions.find((v) => v.n === world.looks.current);
  add('look', 'How I look', `version ${l.n}`, l.asked ? 'your words' : 'how I arrived', false);
  for (const v of world.looks.versions) if (v.asked) add(`look/asked/${v.n}`, `Why look ${v.n} came`, v.asked, 'your words');
  add('voice', 'How I sound', world.voice.description, 'what my voice is made from', false);
  if (world.voice.id) add('voice.id', 'The id of my voice', world.voice.id, 'the AI service knows it by this');
  for (const f of world.files()) if (f.path.startsWith('aside/')) add(f.path, 'A damaged file I set aside', `${f.bytes} bytes`, 'it could not be read');
  return list;
}

const letters = '[\\p{L}\\p{N}]';
// As a whole word. A short name such as An is also an ordinary word, so there the capital counts.
const wordOf = (name) => new RegExp(`(?<!${letters})${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!${letters})`, name.length > 3 ? 'giu' : 'gu');

// Removes it from the files at once. Gives { edit, remains }: how to take it out of the conversation, and where it still is.
function forget(world, apps, id) {
  const item = items(world, apps).find((i) => i.id === id);
  if (!item || !item.forget) refuse('unknown', 'I do not keep anything under that name.');
  let gone;                       // the text that has to disappear
  const [kind, app, part, n] = id.split('/');

  if (id === 'you.name' || id === 'her.name') {
    const who = id.split('.')[0];
    gone = world.names[who].name;
    world.removeAside((f) => f.endsWith('-names.json'));   // damaged, so its text cannot be searched reliably
    const re = wordOf(gone);
    const cut = (s) => (typeof s === 'string' ? s.replace(re, '…') : s);
    for (const a of apps.list()) {
      if (![a.because, a.name, ...a.versions.map((v) => v.asked)].some((s) => s && cut(s) !== s)) continue;
      apps.editWords(a.id, (x) => { x.because = cut(x.because); x.name = cut(x.name); for (const v of x.versions) v.asked = cut(v.asked); });
    }
    if (world.looks.versions.some((v) => cut(v.asked) !== v.asked)) { for (const v of world.looks.versions) v.asked = cut(v.asked); saveLooks(world); }
    // Last: if the power goes halfway, the name is still in the list and can be forgotten again.
    world.saveNames({ ...world.names, [who]: { name: null, say: null, spelling: null } });
  } else if (kind === 'apps' && !part) {
    gone = apps.get(app).because;
    apps.remove(app);
    world.removeAside((f) => f.includes(`-apps.${app}.`));
  } else if (kind === 'apps' && part === 'because') {
    gone = apps.get(app).because;
    apps.editWords(app, (x) => { x.because = null; });
    world.removeAside((f) => f.endsWith(`-apps.${app}.app.json`));
  } else if (kind === 'apps' && part === 'asked') {
    gone = apps.get(app).versions.find((v) => v.n === Number(n)).asked;
    apps.editWords(app, (x) => { x.versions.find((v) => v.n === Number(n)).asked = null; });
    world.removeAside((f) => f.endsWith(`-apps.${app}.app.json`));
  } else if (kind === 'apps' && part === 'data') {
    apps.removeData(app);
    world.removeAside((f) => f.endsWith(`-apps.${app}.data.json`));
  } else if (kind === 'look') {
    const v = world.looks.versions.find((x) => x.n === Number(part));   // look/asked/2
    gone = v.asked;
    v.asked = null;
    saveLooks(world);
    world.removeAside((f) => f.endsWith('-look.look.json'));
  } else if (id === 'voice.id') {
    gone = world.voice.id;
    world.setVoiceId(null);
    world.removeAside((f) => f.endsWith('-voice.json'));
  } else if (kind === 'aside') {
    world.removeAside((f) => f === id);
  }
  if (!gone) return { edit: (s) => s, remains: [] };
  const re = wordOf(gone);
  return {
    edit: (s) => s.replace(re, '…'),
    remains: world.files().map((f) => f.path).filter((p) => { re.lastIndex = 0; return re.test(world.readFile(p)); }),
  };
}
const saveLooks = (world) => save(world.file('look/look.json'), world.looks);

module.exports = { items, forget };
