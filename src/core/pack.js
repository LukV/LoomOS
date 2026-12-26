'use strict';
// Moving (W11 to W15). One file, her.loom: the world folder as a tar archive in the age format.
//   pack({ dir, file, passphrase })    makes the file, opens it again and compares it, then -> { file, bytes }
//   unpack({ file, dir, passphrase })  checks everything first, then puts it at dir -> {}
//                                      dir may exist: the core only calls this when that world is empty or asleep
// The key, Wi-Fi and logs live outside the world folder, so they are never in the file (W3).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const age = require('./age.js');
const tar = require('./tar.js');
const paths = require('./paths.js');
const { refuse } = require('./fail.js');
const { walk, writeSynced, syncFolder, place, wellFormed, FORMAT, UNFINISHED, ARRIVING } = require('./world.js');

const TOP = 'world/';
const MOST = 256 * 1024 * 1024;      // it is held in memory, and the same limit both ways: what can be packed can be unpacked
const SHORTEST = 8;

const ROOM = 'There is not enough room on that disk. Nothing was changed.';
const FAULTS = {
  ENOSPC: ['full', ROOM], EDQUOT: ['full', ROOM],
  ENOENT: ['no-file', 'I cannot find that file or folder.'], ENOTDIR: ['no-file', 'I cannot find that file or folder.'],
  EACCES: ['no-access', 'I am not allowed to use that file or folder.'], EPERM: ['no-access', 'I am not allowed to use that file or folder.'], EROFS: ['no-access', 'I cannot write there.'],
};
async function told(work) {
  try { return await work(); } catch (err) { if (FAULTS[err.code]) refuse(...FAULTS[err.code]); throw err; }
}
function chosen(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) refuse('bad-value', 'Say where the file is, from the top of the disk.');
  return path.normalize(file);
}
const phrase = (p) => (typeof p === 'string' && p ? p : refuse('bad-value', 'A passphrase is needed.'));

// The world as it is now. Names that start with a dot are not hers: a Mac leaves such files everywhere.
function snapshot(dir) {
  const real = fs.realpathSync(dir), inside = (f) => !path.relative(real, path.resolve(f)).startsWith('..');
  if (inside(paths.key()) || inside(paths.log())) refuse('bad-value', 'The key or the log is inside the world folder. They do not belong there, so I did not pack it.');
  const files = new Map();
  let size = 0;
  for (const f of walk(real).files) {
    const rel = path.relative(real, f).split(path.sep).join('/');
    if (rel.split('/').some((s) => s.startsWith('.'))) continue;
    const s = fs.lstatSync(f);
    if (!s.isFile()) refuse('bad-value', 'Something in the world folder is not an ordinary file, so I did not pack it.');
    if ((size += s.size) > MOST) refuse('too-large', 'This world is too large to pack.');
    files.set(rel, { content: fs.readFileSync(f), seconds: s.mtimeMs / 1000 });
  }
  return files;
}
const same = (a, b) => a.size === b.size && [...a].every(([p, c]) => b.has(p) && c.equals(b.get(p)));
const contents = (files) => new Map([...files].map(([p, f]) => [p, f.content]));
// What tells whether something changed after packing.
exports.fingerprint = (dir) => {
  const h = crypto.createHash('sha256');
  for (const [p, { content }] of snapshot(dir)) h.update(`${p}\0${content.length}\0`).update(content);
  return h.digest('hex');
};

// Opens a file and gives what is in it, after every check that can be made without touching the world.
async function open(file, passphrase) {
  const s = fs.statSync(file);
  if (!s.isFile()) refuse('not-a-world', 'That is not a file.');
  if (s.size > MOST + MOST / 8) refuse('too-large', 'That file is too large to be a world.');
  const files = new Map();
  const seen = new Map();   // as a Mac sees it: without a difference between capitals
  const bad = () => refuse('not-a-world', 'What is in this file is not a world I can trust. Nothing was changed.');
  for (const [name, content] of tar.read(await age.decrypt(fs.readFileSync(file), passphrase))) {
    if (!name.startsWith(TOP)) bad();
    const rel = name.slice(TOP.length), parts = rel.split('/');
    // No way out of the folder, and nothing that LoomOS itself would treat as unfinished.
    if (parts.some((p) => !p || p.startsWith('.') || Buffer.byteLength(p) > 200 || /[\p{Cc}\\:]/u.test(p))) bad();
    for (let i = 1; i <= parts.length; i++) {
      const at = parts.slice(0, i).join('/').normalize('NFC').toLowerCase(), kind = i === parts.length ? 'file' : 'folder';
      if (seen.has(at) && (kind === 'file' || seen.get(at) === 'file')) bad();
      seen.set(at, kind);
    }
    files.set(rel, content);
  }
  let world;
  try { world = JSON.parse(files.get('world.json')); } catch { bad(); }
  if (Number.isInteger(world?.format) && world.format > FORMAT) refuse('newer-world', 'This world was packed by a newer LoomOS. Nothing was changed.');
  if (!wellFormed.world(world)) bad();
  return files;
}

exports.pack = ({ dir, file, passphrase, work }) => told(async () => {
  file = chosen(file);
  if ([...phrase(passphrase)].length < SHORTEST) refuse('bad-value', `Choose a passphrase of at least ${SHORTEST} characters. Whoever finds the file can keep guessing.`);
  const parent = fs.realpathSync(path.dirname(file));
  if (!path.relative(fs.realpathSync(dir), parent).startsWith('..')) refuse('bad-value', 'The file cannot go inside the world folder.');
  if (fs.existsSync(file)) refuse('exists', 'There is already a file with that name. It may be an earlier backup, so choose another name.');

  const now = snapshot(dir);
  if (!now.has('world.json')) refuse('not-a-world', 'There is no world to pack.');
  const packed = await age.encrypt(tar.write([...now].map(([p, f]) => ({ path: TOP + p, ...f }))), passphrase, { work });
  const beside = `${file}.unfinished`;
  try {
    fs.rmSync(beside, { force: true });
    writeSynced(beside, packed);
    // W12: from the disk, with the passphrase, against the world as it is at this moment.
    const again = await open(beside, passphrase);
    if (!same(again, contents(snapshot(dir)))) refuse('not-the-same', 'What I packed is not the same as my world, so I threw the file away. Try again.');
    fs.renameSync(beside, file);
  } catch (err) { fs.rmSync(beside, { force: true }); throw err; }
  try { syncFolder(parent); } catch { /* some sticks cannot do this */ }
  return { file, bytes: packed.length };
});

exports.unpack = ({ file, dir, passphrase }) => told(async () => {
  const files = await open(chosen(file), phrase(passphrase));
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Complete and on disk inside the world folder first. Its new name is the moment it counts: before that nothing changed,
  // after that it is finished at the next start, whatever happens.
  const beside = path.join(dir, `${UNFINISHED}${crypto.randomBytes(4).toString('hex')}`);
  try {
    fs.mkdirSync(beside, { mode: 0o700 });
    for (const [rel, content] of files) {
      const to = path.join(beside, ...rel.split('/'));
      fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
      writeSynced(to, content);
    }
    for (const d of [...walk(beside).folders, beside]) syncFolder(d);
    fs.renameSync(beside, path.join(dir, ARRIVING));
  } catch (err) { fs.rmSync(beside, { recursive: true, force: true }); throw err; }
  syncFolder(dir);
  place(dir);
  return {};
});
