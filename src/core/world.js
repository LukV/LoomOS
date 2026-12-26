'use strict';
// Her world: one folder with everything that makes her someone's own. The rules are in spec/world.md.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Refused, refuse } = require('./fail.js');
const look = require('./look.js');

const FORMAT = 1;
const UNFINISHED = '.new-';   // starts the name of anything that is still being written
const ARRIVING = '.arriving';  // a whole world that was unpacked and has to take the place of this one
const PLACING = '.placing';    // the same, after the old one is gone

const VOICE = {
  description: 'A woman in her early thirties with a warm, full, mid-pitched voice and a slightly British accent. She speaks close to the microphone, softly but fully voiced, unhurried, with an audible smile and genuine curiosity, as if meeting someone she already likes. Natural, intimate and conversational, friendly, coy, playful, never like an announcer.',
  model: 'gpt-live-1.2',
  id: null,
};
const NOBODY = { name: null, say: null, spelling: null };

function syncFolder(dir) {
  const fd = fs.openSync(dir, 'r');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
function writeSynced(file, content) {
  const fd = fs.openSync(file, 'wx', 0o600);
  try { fs.writeFileSync(fd, content); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
// A full or failing disk is something she can say, and not a fault inside LoomOS.
function unkept(err) {
  const why = { ENOSPC: 'The disk of this computer is full', EDQUOT: 'The disk of this computer is full', EROFS: 'The disk of this computer cannot be written to', EIO: 'The disk of this computer has a fault' }[err.code];
  return why ? new Refused('not-kept', `${why}, so I could not keep that. What I had is still there.`) : err;
}
// W5: beside the old one, forced to disk, then in its place in one step.
function save(file, content) {
  const dir = path.dirname(file);
  const beside = path.join(dir, `${UNFINISHED}${crypto.randomBytes(4).toString('hex')}-${path.basename(file)}`);
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeSynced(beside, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
    fs.renameSync(beside, file);
  } catch (err) { fs.rmSync(beside, { force: true }); throw unkept(err); }
  syncFolder(dir);
}
// The same for a whole folder: { 'app.json': {...}, 'versions/1/index.html': '...' }
function saveFolder(dir, files) {
  const parent = path.dirname(dir);
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
  const beside = path.join(parent, `${UNFINISHED}${crypto.randomBytes(4).toString('hex')}-${path.basename(dir)}`);
  try {
    for (const [name, content] of Object.entries(files)) save(path.join(beside, name), content);
    for (const d of walk(beside).folders) syncFolder(d);
    syncFolder(beside);
    fs.renameSync(beside, dir);
  } catch (err) { fs.rmSync(beside, { recursive: true, force: true }); throw unkept(err); }
  syncFolder(parent);
}
function walk(dir) {
  const files = [], folders = [];
  for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { folders.push(p); const w = walk(p); files.push(...w.files); folders.push(...w.folders); } else files.push(p);
  }
  return { files: files.sort(), folders };
}

// The last step of unpacking (W14). Can be broken off anywhere: it is done again from the start of LoomOS until it is finished.
// It stays inside the folder, because the folder itself may be a disk of its own, as on the stick.
function place(dir) {
  const arriving = path.join(dir, ARRIVING), placing = path.join(dir, PLACING);
  if (fs.existsSync(arriving)) {
    for (const e of fs.readdirSync(dir)) if (e !== ARRIVING) fs.rmSync(path.join(dir, e), { recursive: true, force: true });
    syncFolder(dir);
    fs.renameSync(arriving, placing);
    syncFolder(dir);
  }
  if (fs.existsSync(placing)) {
    for (const e of fs.readdirSync(placing)) fs.renameSync(path.join(placing, e), path.join(dir, e));
    syncFolder(dir);
    fs.rmdirSync(placing);
    syncFolder(dir);
  }
}

const text = (v) => v === null || typeof v === 'string';
// Names end up in what the model is told, so a world from elsewhere may not hold whole texts there.
// Also refused: characters that turn the direction of the writing around, because they make a name look like another.
const UNFIT = /[\p{Cc}\u2028-\u202e\u2066-\u2069<>{}]/u;
const short = (v, most) => v === null || (typeof v === 'string' && v.length <= most && !UNFIT.test(v));
const VOICE_ID = /^[A-Za-z0-9_-]{1,100}$/;
const person = (p) => p && typeof p === 'object' && short(p.name, 60) && short(p.say, 80) && [null, 'guess', 'sure'].includes(p.spelling);
const SHAPES = {
  world: (w) => Number.isInteger(w?.format) && typeof w.id === 'string' && text(w.met) && ['awake', 'asleep'].includes(w.state),
  names: (n) => person(n?.you) && person(n?.her),
  voice: (v) => typeof v?.description === 'string' && v.description.length <= 2000 && /^gpt-live[\w.-]{0,40}$/.test(v.model) && (v.id === null || VOICE_ID.test(v.id)),
  looks: (l) => Number.isInteger(l?.current) && Array.isArray(l.versions) && l.versions.every((v) => Number.isInteger(v?.n) && text(v.asked ?? null)) && l.versions.some((v) => v.n === l.current),
};

class World {
  // `steps` turns format n into n + 1: { 0: (world) => {...} }. There is nothing older than 1 yet.
  constructor(dir, { steps = {}, now = () => new Date() } = {}) {
    this.dir = path.resolve(dir);
    this.now = now;
    this.missing = [];        // what could not be read this time, for her to say (W7)
    place(this.dir);          // an unpacking that was broken off
    this.refuseNewer();       // before anything else is touched
    for (const p of [...walk(this.dir).files, ...walk(this.dir).folders]) {
      if (path.basename(p).startsWith(UNFINISHED)) fs.rmSync(p, { recursive: true, force: true });
    }
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    fs.chmodSync(this.dir, 0o700);
    this.convert(steps);
    this.load();
  }

  file(...parts) { return path.join(this.dir, ...parts); }
  stamp() { return this.now().toISOString(); }

  formatOnDisk() {
    let raw;
    try { raw = fs.readFileSync(this.file('world.json'), 'utf8'); } catch { return null; }
    // Also readable from a damaged file, so that damage never turns a newer world into one of ours.
    const m = raw.match(/"format"\s*:\s*(\d+)/);
    return m ? Number(m[1]) : null;
  }
  refuseNewer() {
    if (this.formatOnDisk() > FORMAT) refuse('newer-world', 'This world was made by a newer LoomOS. I left it untouched.');
  }
  convert(steps) {
    const from = this.formatOnDisk();
    if (from === null || from >= FORMAT) return;
    const copy = `${this.dir}.format-${from}`;
    if (!fs.existsSync(copy)) {
      fs.rmSync(`${copy}.unfinished`, { recursive: true, force: true });
      fs.cpSync(this.dir, `${copy}.unfinished`, { recursive: true });
      fs.renameSync(`${copy}.unfinished`, copy);
      syncFolder(path.dirname(copy));
    }
    for (let n = from; n < FORMAT; n++) {
      if (!steps[n]) refuse('older-world', `I cannot read a world in format ${n}. I left it as it was, with a copy beside it.`);
      steps[n](this);
    }
  }

  // Gives the content, or null after setting an unreadable file aside.
  read(rel, good, { what = rel, expected = true } = {}) {
    const file = this.file(rel);
    let value = null;
    if (fs.existsSync(file)) {
      try { value = JSON.parse(fs.readFileSync(file, 'utf8')); if (good(value)) return value; } catch { /* set aside below */ }
      this.setAside(rel);
    } else if (!expected) return null;
    this.missing.push({ file: rel, what });
    return null;
  }
  setAside(rel) {
    const to = `aside/${this.stamp().replace(/[:.]/g, '-')}-${crypto.randomBytes(2).toString('hex')}-${rel.replaceAll('/', '.')}`;
    fs.mkdirSync(this.file('aside'), { recursive: true, mode: 0o700 });
    fs.renameSync(this.file(rel), this.file(to));
    syncFolder(this.file('aside'));
    return to;
  }

  load() {
    // Nothing to miss when nothing was ever finished here: world.json is written last.
    const fresh = !fs.existsSync(this.file('world.json')) && !fs.existsSync(this.file('apps'))
      && !/"name"\s*:\s*"/.test(this.peek('names.json'));
    const expected = !fresh;
    const rawWorld = this.peek('world.json');

    this.names = this.read('names.json', SHAPES.names, { what: 'our names', expected });
    if (!this.names) { this.names = { you: { ...NOBODY }, her: { ...NOBODY } }; this.saveNames(); }

    this.voice = this.read('voice.json', SHAPES.voice, { what: 'my voice', expected });
    if (!this.voice) { this.voice = { ...VOICE }; save(this.file('voice.json'), this.voice); }

    this.loadLook(expected);

    this.world = this.read('world.json', SHAPES.world, { what: 'when we met', expected });
    if (!this.world) {
      this.world = {
        format: FORMAT, id: crypto.randomUUID(), met: fresh ? null : this.stamp(),
        state: /"asleep"/.test(rawWorld) ? 'asleep' : 'awake',   // damage must not wake a second one of her
      };
      this.saveWorld();
    }
  }
  peek(rel) { try { return fs.readFileSync(this.file(rel), 'utf8'); } catch { return ''; } }

  loadLook(expected) {
    this.looks = this.read('look/look.json', SHAPES.looks, { what: 'which look I had', expected });
    if (!this.looks) {
      const kept = walk(this.file('look/versions')).files.map((f) => Number(path.basename(f, '.json'))).filter(Number.isInteger).sort((a, b) => a - b);
      if (!kept.length) { save(this.file('look/versions/1.json'), look.CLAY); kept.push(1); }
      this.looks = { current: kept.at(-1), versions: kept.map((n) => ({ n, made: this.stamp(), asked: null })) };
      save(this.file('look/look.json'), this.looks);
    }
    const rel = `look/versions/${this.looks.current}.json`;
    const values = this.read(rel, (v) => v && typeof v === 'object' && !Array.isArray(v), { what: 'my look' });
    if (!values) save(this.file(rel), look.CLAY);
    this.look = look.clean(values || look.CLAY).look;
  }

  // What she knows is what is on the disk: when keeping it fails, nothing has changed.
  saveNames(names = this.names) { save(this.file('names.json'), names); this.names = names; }
  saveWorld(world = this.world) { save(this.file('world.json'), world); this.world = world; }

  // Called at the first words from the person: starting the computer is not yet meeting.
  // On a full disk the conversation goes on, and it is tried again at the next words.
  meet() { if (!this.world.met) try { this.saveWorld({ ...this.world, met: this.stamp() }); } catch (err) { if (!err.refused) throw err; } }
  get hasMet() { return Boolean(this.world.met); }
  // A world in which nothing happened may be replaced by a packed one, although it is awake (W14).
  get isEmpty() { return !this.world.met && !this.names.you.name && !this.names.her.name && !fs.existsSync(this.file('apps')); }

  setState(state) {
    if (!['awake', 'asleep'].includes(state)) refuse('bad-value', 'A world is awake or asleep.');
    this.saveWorld({ ...this.world, state });
  }

  // `typed`: the person wrote it, so the spelling is sure. Heard names never change a sure spelling,
  // unless it is really another name.
  settleName(who, { name, say = null, sure = false, typed = false, another = false }) {
    if (!['you', 'her'].includes(who)) refuse('bad-value', 'That is not one of us.');
    name = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
    if (!name || name.length > 60 || UNFIT.test(name)) refuse('bad-value', 'I cannot use that as a name.');
    const old = this.names[who];
    // Only another spelling of the same name is held off. A name that sounds different is a correction, and then the old one was wrong.
    if (old.spelling === 'sure' && old.name !== name && !typed && !another && alike(old.name, name)) return { ...old, kept: true };
    const same = old.name !== null && old.name.toLowerCase() === name.toLowerCase();
    this.saveNames({ ...this.names, [who]: {
      name,
      say: (typeof say === 'string' && say.replaceAll(new RegExp(UNFIT, 'gu'), ' ').trim().slice(0, 80)) || (old.say && (same || alike(old.name, name)) ? old.say : null),
      spelling: typed || sure || (same && old.spelling === 'sure') ? 'sure' : 'guess',
    } });
    return this.names[who];
  }

  dropName() { this.saveNames({ ...this.names, you: { ...NOBODY } }); }

  setVoiceId(id) {
    if (id !== null && !VOICE_ID.test(id)) refuse('bad-value', 'That does not look like a voice id.');
    const voice = { ...this.voice, id };
    save(this.file('voice.json'), voice);
    this.voice = voice;
  }

  files() {
    return walk(this.dir).files.map((f) => ({ path: path.relative(this.dir, f), bytes: fs.statSync(f).size }));
  }
  readFile(rel) {
    if (!this.files().some((f) => f.path === rel)) refuse('unknown', 'There is no such file in my world.');
    return fs.readFileSync(this.file(rel), 'utf8');
  }

  // Where a text still is, for K9 and for being honest about what forgetting did not reach.
  find(needle) {
    const n = needle.toLowerCase();
    return this.files().filter((f) => fs.readFileSync(this.file(f.path), 'utf8').toLowerCase().includes(n)).map((f) => f.path);
  }
  removeAside(test) {
    for (const f of this.files()) if (f.path.startsWith('aside/') && test(f.path)) fs.rmSync(this.file(f.path));
    if (fs.existsSync(this.file('aside'))) syncFolder(this.file('aside'));
  }
}

// Two spellings of one name, such as Sara and Sarah, sound the same. Another name does not.
// Letters that are said the same way are made the same first: Philip and Filip, Stephen and Steven.
const spoken = (s) => s.toLowerCase().replace(/ph|v/g, 'f').replace(/th/g, 't').replace(/ck|c|q/g, 'k').replace(/y/g, 'i').replace(/z/g, 's').replace(/(.)\1/g, '$1');
function alike(a, b) {
  if (spoken(a) === spoken(b)) return true;
  a = a.toLowerCase(); b = b.toLowerCase();
  if (a[0] !== b[0] && !['cks', 'gj', 'iye', 'fpv'].some((g) => g.includes(a[0]) && g.includes(b[0]))) return false;   // Tim and Kim
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= Math.max(1, Math.floor(Math.min(a.length, b.length) / 3));
}

module.exports = { World, FORMAT, UNFINISHED, ARRIVING, save, saveFolder, writeSynced, syncFolder, walk, place, alike, short, UNFIT, wellFormed: SHAPES };
