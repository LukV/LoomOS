'use strict';
// The age format (https://age-encryption.org/v1) with a passphrase, and nothing of our own in it: the ordinary age tool opens
// what this makes, and the other way round. Every cipher comes from Node. The age program itself only takes a passphrase from a
// real terminal, and a Mac does not have it.
const crypto = require('node:crypto');
const { refuse } = require('./fail.js');

const VERSION = 'age-encryption.org/v1';
const WORK = 18;            // what age itself uses: about a second and 256 MB for every guess
const MOST_WORK = 20;       // a hostile file could ask for all memory
const CHUNK = 64 * 1024;
const TAG = 16;
const NOTHING = Buffer.alloc(0);

const damaged = () => refuse('damaged-file', 'This file is damaged. Nothing was changed.');
const notOurs = () => refuse('not-a-world', 'This is not a file that was packed with a passphrase.');
const base64 = (b) => b.toString('base64').replace(/=+$/, '');
function unbase64(s, length) {
  const b = Buffer.from(s, 'base64');
  if (base64(b) !== s || b.length !== length) damaged();
  return b;
}

// Node has this cipher under one name, and the Node inside Electron only under the other.
const native = crypto.getCiphers().includes('chacha20-poly1305');
const NAME = 'ChaCha20-Poly1305';
const webKey = (key, use) => crypto.webcrypto.subtle.importKey('raw-secret', key, NAME, false, [use]);
function cipher(key) {
  let sealing, opening;
  return {
    async seal(iv, plain) {
      if (!native) return Buffer.from(await crypto.webcrypto.subtle.encrypt({ name: NAME, iv }, await (sealing ||= webKey(key, 'encrypt')), plain));
      const c = crypto.createCipheriv('chacha20-poly1305', key, iv, { authTagLength: TAG });
      return Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
    },
    // Gives null when it was not sealed with this key, or was changed.
    async open(iv, sealed) {
      if (sealed.length < TAG) return null;
      try {
        if (!native) return Buffer.from(await crypto.webcrypto.subtle.decrypt({ name: NAME, iv }, await (opening ||= webKey(key, 'decrypt')), sealed));
        const d = crypto.createDecipheriv('chacha20-poly1305', key, iv, { authTagLength: TAG });
        d.setAuthTag(sealed.subarray(-TAG));
        return Buffer.concat([d.update(sealed.subarray(0, -TAG)), d.final()]);
      } catch { return null; }
    },
  };
}

const stretch = (passphrase, salt, work) => new Promise((ok, no) => {
  const N = 2 ** work, r = 8;
  crypto.scrypt(Buffer.from(passphrase, 'utf8'), Buffer.concat([Buffer.from(`${VERSION}/scrypt`), salt]), 32, { N, r, p: 1, maxmem: 256 * N * r }, (err, key) => (err ? no(err) : ok(key)));
});
const derive = (fileKey, salt, info) => Buffer.from(crypto.hkdfSync('sha256', fileKey, salt, info, 32));
const seal = (fileKey, header) => crypto.createHmac('sha256', derive(fileKey, NOTHING, 'header')).update(header).digest();
// The number of the chunk, and whether it is the last: a file that was cut short does not open.
function chunkNonce(n, last) {
  const b = Buffer.alloc(12);
  b.writeUIntBE(n, 5, 6);
  b[11] = last ? 1 : 0;
  return b;
}

exports.encrypt = async (plain, passphrase, { work = WORK } = {}) => {
  const fileKey = crypto.randomBytes(16), salt = crypto.randomBytes(16), nonce = crypto.randomBytes(16);
  const wrapped = await cipher(await stretch(passphrase, salt, work)).seal(Buffer.alloc(12), fileKey);
  const header = `${VERSION}\n-> scrypt ${base64(salt)} ${work}\n${base64(wrapped)}\n---`;
  const out = [Buffer.from(`${header} ${base64(seal(fileKey, header))}\n`), nonce];
  const box = cipher(derive(fileKey, nonce, 'payload'));
  for (let n = 0, at = 0; ; n++) {
    const end = Math.min(at + CHUNK, plain.length), last = end === plain.length;
    out.push(await box.seal(chunkNonce(n, last), plain.subarray(at, end)));
    if (last) return Buffer.concat(out);
    at = end;
  }
};

exports.decrypt = async (file, passphrase) => {
  // The header is short and plain text. Only the one form a passphrase gives is accepted.
  const head = file.subarray(0, 400).toString('latin1');
  if (!head.startsWith(`${VERSION}\n`)) notOurs();
  const m = head.match(/^(age-encryption\.org\/v1\n-> scrypt (\S{22}) ([1-9]\d?)\n(\S{43})\n---) (\S{43})\n/);
  if (!m) return /^[^\n]*\n-> scrypt /.test(head) ? damaged() : notOurs();
  const work = Number(m[3]);
  if (work > MOST_WORK) refuse('damaged-file', 'This file asks for more work than I will do to open it. Nothing was changed.');
  const mac = unbase64(m[5], 32);
  const fileKey = await cipher(await stretch(passphrase, unbase64(m[2], 16), work)).open(Buffer.alloc(12), unbase64(m[4], 32));
  if (!fileKey) refuse('wrong-passphrase', 'That passphrase does not open this file. Nothing was changed.');
  if (!crypto.timingSafeEqual(mac, seal(fileKey, m[1]))) damaged();
  const body = file.subarray(m[0].length);
  if (body.length < 16 + TAG) damaged();
  const box = cipher(derive(fileKey, body.subarray(0, 16), 'payload'));
  const out = [];
  for (let n = 0, at = 16; ; n++) {
    const end = Math.min(at + CHUNK + TAG, body.length), last = end === body.length;
    const plain = await box.open(chunkNonce(n, last), body.subarray(at, end));
    if (!plain || (last && n > 0 && !plain.length)) damaged();
    out.push(plain);
    if (last) return Buffer.concat(out);
    at = end;
  }
};
