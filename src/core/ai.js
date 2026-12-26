'use strict';
// The only place that talks to the AI service. Anything with the same methods can take its place:
//   ready()                       -> null when it can be used, or a reason: no-key, bad-key, unreachable, clock, busy, refused
//   converse({ model, instructions, input, tools, schema, signal, about }) -> { text, calls: [{ id, name, args }], items }
//   openVoice({ session, sdp, about })  -> { sdp }. Code bad-voice when the service does not know the voice
//   makeVoice({ description, about })   -> { id }
//   reached                       whether the service answered the last time, or null
// `about` says in plain words what goes out. It reaches every client through onSent (C23).
// Errors carry a code and never the service's own words: those can repeat part of the key or of what was said.
const fs = require('node:fs');
const path = require('node:path');
const paths = require('./paths.js');
const { Refused, refuse } = require('./fail.js');

const API = 'https://api.openai.com/v1';
const TO = 'OpenAI (api.openai.com)';
const TALK = 'gpt-6.2-sol';
const WAIT = 90_000;
const PRICE = { 'gpt-6.2-sol': [2, 10], 'gpt-6.1-terra': [1, 5], 'gpt-6-luna': [0.1, 0.5] };   // dollars per million tokens

const key = {
  read() { try { return fs.readFileSync(paths.key(), 'utf8').trim(); } catch { return ''; } },
  // Outside the world, for this user only, and never given back (W3, W17).
  save(value) {
    value = String(value || '').trim();
    if (!/^[\x21-\x7e]{8,400}$/.test(value)) refuse('bad-value', 'That does not look like a key.');
    const file = paths.key(), beside = `${file}.new`;
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.rmSync(beside, { force: true });
    fs.writeFileSync(beside, `${value}\n`, { mode: 0o600 });
    fs.renameSync(beside, file);
  },
  get known() { return Boolean(this.read()); },
};

class OpenAI {
  constructor({ onSent = () => {} } = {}) { this.onSent = onSent; this.dollars = 0; this.reached = null; }

  async request(method, route, body, { signal, about, wait = WAIT, voice = false } = {}) {
    const secret = key.read();
    if (!secret) throw new Refused('no-key', 'There is no key for the AI service yet.');
    const payload = body && JSON.stringify(body);
    for (let turn = 0; ; turn++) {
      let r;
      const stop = new AbortController();      // AbortSignal.any does not exist in Node 18
      const limit = setTimeout(() => stop.abort(), wait), give = () => stop.abort();
      signal?.addEventListener('abort', give);
      if (signal?.aborted) stop.abort();
      if (about) this.onSent({ to: TO, what: about, bytes: Buffer.byteLength(payload || '') });
      try {
        r = await fetch(API + route, {
          method, body: payload, signal: stop.signal,
          headers: { Authorization: `Bearer ${secret}`, ...(payload && { 'Content-Type': 'application/json' }) },
        });
        this.reached = true;
        if (r.ok) return await r.json();
        // Of what the service says about an error only this is used: whether it is about the voice (W22).
        if (r.status < 500 && voice && /voice/.test(JSON.stringify(await r.json().then((j) => [j.error?.param, j.error?.code]).catch(() => '')))) throw new Refused('bad-voice', 'The AI service does not know this voice.');
        await r.body?.cancel().catch(() => {});
      } catch (err) {
        if (signal?.aborted || err.refused) throw err;
        this.reached = false;
        // A laptop that was empty for long may think it is years ago, and then no secure connection can be made.
        if (/^CERT_(NOT_YET_VALID|HAS_EXPIRED)$/.test(err.cause?.code)) throw new Refused('clock', 'The clock of this computer is wrong, so a safe connection cannot be made.');
        throw new Refused('unreachable', 'The AI service cannot be reached.');
      } finally { clearTimeout(limit); signal?.removeEventListener('abort', give); }
      if (r.status === 401 || r.status === 403) throw new Refused('bad-key', 'The AI service does not accept the key.');
      if ((r.status === 429 || r.status >= 500) && turn < 2) { await new Promise((ok) => setTimeout(ok, 1000 * 3 ** turn)); signal?.throwIfAborted(); continue; }
      throw new Refused(r.status === 429 || r.status >= 500 ? 'busy' : 'refused', `The AI service answered ${r.status}.`);
    }
  }

  async ready() {
    try { await this.request('GET', '/models', null, { wait: 8000, about: 'the key, to see whether the service answers' }); return null; } catch (err) { return err.code || 'unreachable'; }
  }

  async converse({ model = TALK, instructions, input, tools = [], schema, signal, about }) {
    const r = await this.request('POST', '/responses', {
      model, instructions, input, store: false, reasoning: { effort: 'low' },
      include: ['reasoning.encrypted_content'],   // needed to continue after a tool without storing anything there
      ...(tools.length && { tools: tools.map((t) => ({ type: 'function', strict: true, ...t })) }),
      ...(schema && { text: { format: { type: 'json_schema', name: 'reply', strict: true, schema } } }),
    }, { signal, about });
    const [i, o] = PRICE[model] || PRICE[TALK];
    this.dollars += ((r.usage?.input_tokens || 0) * i + (r.usage?.output_tokens || 0) * o) / 1e6;
    const items = r.output || [];
    return {
      items,
      text: items.filter((x) => x.type === 'message').flatMap((x) => x.content).map((c) => c.text || '').join(''),
      calls: items.filter((x) => x.type === 'function_call').map((x) => ({ id: x.call_id, name: x.name, args: parse(x.arguments) })),
    };
  }

  // The key stays here: the client brings its WebRTC offer and gets the answer back.
  async openVoice({ session, sdp, about }) {
    const made = await this.request('POST', '/live/sessions', { session, transport: { type: 'webrtc', sdp } }, { about, voice: true });
    return { sdp: made.transport.sdp };
  }
  // Each call makes another voice and an account has room for 100, so the id is kept in the world.
  async makeVoice({ description, about }) {
    const made = await this.request('POST', '/audio/voices', { type: 'prompt', name: 'loom', prompt: description, model: 'auto' }, { about });
    return { id: made.id };
  }
}
function parse(s) { try { return JSON.parse(s); } catch { return {}; } }

module.exports = { OpenAI, key, TALK };
