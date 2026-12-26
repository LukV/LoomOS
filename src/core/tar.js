'use strict';
// Just enough of tar for her world: ordinary files in ustar form, which every tar can read. Reading trusts nothing.
const { refuse } = require('./fail.js');

const BLOCK = 512;
const sum = (h) => { let n = 0; for (let i = 0; i < BLOCK; i++) n += i >= 148 && i < 156 ? 32 : h[i]; return n; };
const padding = (n) => (BLOCK - (n % BLOCK)) % BLOCK;

// files: [{ path, content: Buffer, seconds }]
exports.write = (files) => {
  const out = [];
  for (const { path, content, seconds = 0 } of files) {
    let name = Buffer.from(path), prefix = Buffer.alloc(0);
    if (name.length > 100) {
      const cut = name.indexOf('/', name.length - 101);
      if (cut < 1 || cut > 155) refuse('bad-value', 'A file in the world has a name that is too long to pack.');
      prefix = name.subarray(0, cut);
      name = name.subarray(cut + 1);
    }
    const h = Buffer.alloc(BLOCK);
    name.copy(h, 0);
    h.write('0000600\0' + '0000000\0' + '0000000\0', 100);
    h.write(`${content.length.toString(8).padStart(11, '0')}\0${Math.floor(seconds).toString(8).padStart(11, '0')}\0`, 124);
    h.write('0', 156);
    h.write('ustar\0' + '00', 257);
    prefix.copy(h, 345);
    h.write(`${sum(h).toString(8).padStart(6, '0')}\0 `, 148);
    out.push(h, content, Buffer.alloc(padding(content.length)));
  }
  return Buffer.concat([...out, Buffer.alloc(2 * BLOCK)]);
};

const bad = () => refuse('not-a-world', 'What is in this file is not a world I can trust. Nothing was changed.');
const field = (h, from, length) => { const b = h.subarray(from, from + length), end = b.indexOf(0); return b.subarray(0, end < 0 ? length : end); };
const octal = (h, from, length) => { const s = field(h, from, length).toString('latin1').trim(); return /^[0-7]+$/.test(s) ? parseInt(s, 8) : bad(); };
const utf8 = new TextDecoder('utf-8', { fatal: true });
const text = (b) => { try { return utf8.decode(b); } catch { return bad(); } };

// Gives Map(path -> Buffer). Files only: links, devices and everything else that tar can hold are a reason to refuse it all.
exports.read = (tar) => {
  const files = new Map();
  let at = 0;
  for (; ; ) {
    if (at + BLOCK > tar.length) bad();
    const h = tar.subarray(at, at + BLOCK);
    at += BLOCK;
    if (h.every((b) => b === 0)) break;
    if (octal(h, 148, 8) !== sum(h) || h.toString('latin1', 257, 262) !== 'ustar') bad();
    const prefix = h[262] === 0 ? text(field(h, 345, 155)) : '';     // GNU tar uses that space for something else
    const path = (prefix ? `${prefix}/` : '') + text(field(h, 0, 100));
    const size = octal(h, 124, 12), type = String.fromCharCode(h[156] || 48);
    if (type === '5' && size === 0) continue;                       // folders come with their files
    if (type !== '0' || at + size > tar.length || files.has(path)) bad();
    files.set(path, tar.subarray(at, at + size));
    at += size + padding(size);
  }
  if (tar.subarray(at).some((b) => b !== 0)) bad();
  return files;
};
