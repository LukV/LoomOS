'use strict';
// The conversation: one, whichever client speaks (C22). It lives in memory and is gone when they leave (W1).
const fs = require('node:fs');
const path = require('node:path');
const paths = require('./paths.js');
const C = require('./character.js');
const { TOOLS, KEEPING, HANDLING, run } = require('./tools.js');

const SILENCE = [6000, 40000];   // C16: after her first line, and after that question
const RETRY = 5000;
const LISTEN = 1200;             // the live voice and the person have been quiet this long: a good moment to write down a name
const CALM = 60_000;             // after a minute without a word the first meeting counts as over (W10)
const MOST_STEPS = 6;            // tool rounds in one turn
const WORDS = 40;                // C2
const LONGEST = 100_000;         // characters of one conversation that go along: some hours of talking. Without an end she would one day be refused for good

const REPLY = {
  type: 'object', additionalProperties: false, required: ['danger', 'say'],
  properties: {
    danger: { type: 'boolean', description: 'They may be in danger or thinking of harming themselves' },
    say: { type: 'string', description: 'Only what you say. At most 25 words, unless danger is true. Empty when they can see it for themselves.' },
  },
};

const MURMUR = /^[\s\p{P}]*(m+|h+m+)?[\s\p{P}]*$/iu;       // a sign that they listen, or that they are thinking
// Something about a name may have been said. Without this no name is looked for once both are known.
const ABOUT_NAMES = /(?<!\p{L})(no|not|nee|niet|non|name|naam|nom|call|noem|heet|appelle|spell\w*|spel\w*|letter|with an?|met een|avec un)(?!\p{L})/iu;
const count = (s) => (s.match(/[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*/gu) || []).length;
const questions = (s) => (s.match(/\?+/g) || []).length;

// The last resort when she stays too long after being told: whole sentences from the start, as many as fit.
function shorten(text) {
  let out = '';
  for (const s of text.replace(/\s+/g, ' ').match(/[^.!?…]+(?:[.!?…]+["'”’)]*|$)/gu) || [text]) {
    if (count(out + s) > WORDS || questions(out) > 0) break;
    out += s;
  }
  return out.trim() || text.split(/\s+/).slice(0, WORDS).join(' ');
}

class Talk {
  constructor(core, { silence = SILENCE, retry = RETRY, voiceTime = 15_000, calm = CALM, listen = LISTEN, random } = {}) {
    Object.assign(this, { core, silence, retry, voiceTime, quietFor: calm, listenAfter: listen });
    this.turns = [];          // what was said, for the clients
    this.history = [];        // the same for the model, with notes on what happened in between
    this.opened = false;      // her first line has been said
    this.opening = false;     // a client is about to say it, or the connection is being tried
    this.first = !core.world.hasMet;
    this.danger = false;
    this.trouble = null;
    this.wants = false;       // something was said or happened that she has not answered
    this.running = null;
    this.stirred = false;
    this.closed = false;
    this.hint = C.nameHint(C.rollName(random));
  }

  // ---- Her first line

  line() {
    const { names, hasMet } = this.core.world;
    return names.you.name ? C.hello(names.you.name) : hasMet ? C.AGAIN : C.OPENING;
  }
  // C25: she does not greet anyone before she can hear them.
  async begin() {
    if (this.opened || this.opening || this.closed) return;
    this.opening = true;
    const reason = await this.core.reason(await this.core.ai.ready());
    if (this.closed || this.opened || !this.opening) return;
    this.opening = false;
    if (reason) return this.lose(reason, true);
    this.greet();
  }
  greet() {
    this.found();
    this.opened = true;
    this.say(this.line(), 'opening');
    this.tellMissing();
  }
  tellMissing() {
    const { missing } = this.core.world;
    if (missing.length) this.say(C.missing([...new Set(missing.map((m) => m.what))]), 'stored');
    this.core.world.missing = [];
    this.tellStick().catch((err) => this.core.logFault(err));
  }

  // ---- What they have to know about the stick (W10)

  // That nothing is kept: at once. That a lost stick can be read: once, after the meeting.
  async tellStick() {
    const { stick } = await this.core.system.status();
    if (this.closed) return;
    if (stick === 'lost') return this.tell(C.STORED['nothing-kept']);
    if (stick !== 'open' || fs.existsSync(paths.toldStick())) return;
    this.owes = true;
    if (this.first) this.waitForCalm(); else await this.tellOpen();
  }
  // The meeting is over when it has been quiet for a while. Until then nothing about sticks.
  waitForCalm() {
    clearTimeout(this.calm);
    if (this.owes && !this.closed) this.calm = setTimeout(() => this.tellOpen().catch((err) => this.core.logFault(err)), this.quietFor).unref();
  }
  async tellOpen() {
    const { core } = this;
    if (!core.world.hasMet || this.danger || this.running || this.trouble || core.open || core.making()) return this.waitForCalm();
    if ((await core.system.status()).stick !== 'open' || this.closed) { this.owes = false; return; }
    this.owes = false;
    this.tell(C.STORED['stick-open']);
    const file = paths.toldStick();        // beside the log and not in the world, because it is about this stick
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, '', { mode: 0o600 });
  }
  tell(text) {
    this.say(text, 'stored');
    if (this.core.voiceLive()) this.core.emit('voice.note', { how: 'say', text: `(LoomOS) These words are on the screen now: "${text}" Say the same aloud in one sentence, in their language.` });
  }

  // `stored` lines come from the computer and are not words of the model, but she did say them.
  say(text, kind, more = {}) {
    const turn = this.keep('her', text, 'loomos');
    this.core.emit('say', { turn: turn.n, text, kind, ...more });
    if (kind === 'opening' && this.first || kind === 'silence') {
      this.waitingFor = turn.n;
      if (!this.core.hasVoice()) this.spoken(turn.n);
    }
  }
  keep(who, text, via) {
    const turn = { n: this.turns.length + 1, who, text, via };
    this.turns.push(turn);
    this.history.push({ role: who === 'you' ? 'user' : 'assistant', content: text });
    if (this.owes) this.waitForCalm();
    return turn;
  }
  note(text) { this.history.push({ role: 'developer', content: text }); }

  // ---- Silence (C16). The clock starts when a line has been heard, not when it was sent.

  spoken(n) {
    if (n !== this.waitingFor || this.stirred || this.closed) return;
    this.waitingFor = null;
    const lines = [C.FIRST_QUESTION, C.NO_RUSH];
    const i = this.quiet = (this.quiet ?? -1) + 1;
    if (i >= lines.length) return;
    this.timer = setTimeout(() => { if (!this.stirred && !this.trouble) this.say(lines[i], 'silence'); }, this.silence[i]);
  }
  // Any sign that they started to answer. After it neither line is ever said.
  stir() {
    if (this.stirred) return;
    this.stirred = true;
    clearTimeout(this.timer);
    if (this.quiet !== undefined) this.core.emit('hush', {});   // a client that is saying such a line stops at once
  }

  // ---- What they say

  hear(text, via, { answer = true } = {}) {
    this.stir();
    this.core.world.meet();
    if (!this.opened) this.opened = true;   // they spoke first, so there is nothing left to open
    const turn = this.keep('you', text, via);
    this.core.emit('turn', { turn: turn.n, who: 'you', text, via });
    if (!answer) { this.listen(); return turn; }
    this.wants = true;
    this.abort?.abort();                     // what she was going to say is out of date
    if (!this.trouble) this.think();
    return turn;
  }
  // The live voice said something itself.
  heardHerSay(text, { cut = false, opening = false } = {}) {
    if (opening) { this.opened = true; this.opening = false; }
    const turn = this.keep('her', cut ? `${text} (they interrupted you here)` : text, 'voice');
    turn.text = text;
    this.core.emit('turn', { turn: turn.n, who: 'her', text, via: 'voice', cut });
    if (opening && this.first) { this.waitingFor = turn.n; this.spoken(turn.n); }
    if (opening) this.tellMissing(); else this.listen();
    return turn;
  }
  // Something happened that they see for themselves, such as an app that opened. She knows it and says nothing.
  happened(text) {
    this.note(text);
    if (this.core.voiceLive()) this.core.emit('voice.note', { how: 'know', text: `${text} They see it. Say nothing about it.` });
  }
  // Something happened that she should mention, such as an app that did not work out.
  news(text) {
    this.note(text);
    if (this.core.voiceLive()) { this.core.emit('voice.note', { how: 'say', text }); return; }
    this.wants = true;
    if (!this.trouble) this.think();
  }

  think() {
    return this.running ||= (async () => {
      this.core.emit('thinking', { on: true });
      while (this.wants && !this.closed) {
        this.wants = false;
        const { signal } = this.abort = new AbortController();
        try {
          const { say } = await this.answer(signal);
          if (signal.aborted) continue;
          if (say) this.say(say, 'reply');
          // What is typed is answered in text. The live voice only has to know it was said (C22).
          if (say && this.core.voiceLive()) this.core.emit('voice.note', { how: 'know', text: `They typed: "${this.core.language()}" You answered in the terminal: "${say}"` });
          this.found();
        } catch (err) {
          if (signal.aborted || this.closed) continue;
          this.wants = true;
          this.core.logFault(err);
          this.lose(err.refused ? err.code : 'refused', false);
          break;
        }
      }
      this.running = null;
      this.core.emit('thinking', { on: false });
    })();
  }

  // ---- Names, while the live voice talks. She hears and says them herself. This only writes them down, a moment later, and
  // never tells her anything: a second mind that speaks up with a badly written name makes her repeat the wrong one (C28).

  listen() {
    if (!this.core.voiceLive()) return;
    clearTimeout(this.listening);
    this.listening = setTimeout(() => this.writeNames().catch((err) => this.core.logFault(err)), this.listenAfter).unref();
  }
  writeNames() {
    return this.writing ||= (async () => {
      const { world } = this.core, from = this.written || 0, fresh = this.turns.slice(from);
      this.written = this.turns.length;
      const { you, her } = world.names;
      const open = this.first && !(you.name && her.name);
      if (!fresh.some((t) => t.who === 'you') && !(open && fresh.length) || this.danger || this.trouble) return;
      if (!open && !fresh.some((t) => ABOUT_NAMES.test(t.text))) return;
      const kept = (n) => (n.name ? `${n.name} (${n.spelling === 'sure' ? 'spelling confirmed' : 'spelling is a guess'})` : 'none');
      const lines = this.turns.slice(-16).map((t) => `${t.who === 'you' ? (t.via === 'voice' ? 'THEY' : 'THEY (typed)') : 'SHE'}: ${t.text}`);
      const r = await this.core.ai.converse({
        instructions: C.LISTEN, tools: KEEPING, about: 'the end of this conversation, to keep our names',
        input: [{ role: 'user', content: `Kept for them: ${kept(you)}\nKept for her: ${kept(her)}\n\n${lines.join('\n')}` }],
      });
      if (this.closed) return;
      for (const call of r.calls) if (KEEPING.some((t) => t.name === call.name)) await run(this.core, call.name, call.args);
      // A name that stood for a whole exchange is right. From here the search for hers may begin.
      if (you.name && world.names.you.name === you.name && !world.names.her.name && this.first && !this.hinted) { this.hinted = true; this.core.emit('voice.note', { how: 'know', text: `(LoomOS) ${this.hint}` }); }
    })().finally(() => {
      this.writing = null;
      if (this.turns.length > this.written && !this.closed) this.listen();
    });
  }

  // One turn: tools as often as needed, then what she says. With `hands` for the live voice, which speaks itself.
  async answer(signal, { hands = false } = {}) {
    let did = false;
    const last = this.turns.findLast((t) => t.who === 'you');
    const input = this.lately(LONGEST);
    const instructions = `${C.CHARACTER}\n\n${this.now(last?.via === 'voice')}${hands ? `\n\n${C.HANDS}` : ''}`;
    let corrected = 0, seen = !this.danger && this.history.at(-1)?.role === 'user' && MURMUR.test(last?.text || '');
    for (let step = 0; step < MOST_STEPS; step++) {
      const r = await this.core.ai.converse({
        instructions, input, schema: REPLY, signal, tools: step < MOST_STEPS - 2 && corrected < 1 ? (hands ? HANDLING : TOOLS) : [],
        about: 'this conversation, our names and what I made',
      });
      signal?.throwIfAborted();
      if (r.calls.length) {
        input.push(...r.items);
        seen = true;             // only when all of it can be seen
        for (const call of r.calls) {
          const mine = !hands || HANDLING.some((t) => t.name === call.name);
          did ||= mine;
          const { result, note, seen: visible } = mine ? await run(this.core, call.name, call.args) : { result: 'Not yours to do.' };
          seen &&= Boolean(visible);
          if (note) this.note(`(LoomOS) ${note}`);
          input.push({ type: 'function_call_output', call_id: call.id, output: result });
        }
        continue;
      }
      let reply;
      try { reply = JSON.parse(r.text); } catch { reply = { danger: false, say: r.text }; }
      const say = String(reply.say || '').trim();
      if (reply.danger && !this.danger) { this.danger = true; this.core.stopMaking(); }
      else if (!reply.danger) this.danger = false;
      // Silence is an answer only to something they can see. Otherwise they do not know whether she heard them.
      if (!say && (!seen || this.danger) && !hands && !corrected++) {
        input.push({ role: 'developer', content: 'You said nothing, and they cannot see that you heard them. Answer in a few words.' });
        continue;
      }
      // Hands that had nothing to do have nothing to say either. She was already talking.
      if (hands && !this.danger) return { say: did ? say : '', danger: false, did };
      if (this.danger || hands || (count(say) <= WORDS && questions(say) <= 1)) return { say, danger: this.danger };
      if (corrected++) return { say: shorten(say), danger: false };
      input.push({ role: 'assistant', content: say }, {
        role: 'developer',
        content: `Not said yet: it has ${count(say)} words and ${questions(say)} questions. Say it in one or two short sentences, at most 25 words and one question. Keep only what matters most.`,
      });
    }
    return { say: '', danger: this.danger, did };
  }

  // What is true at this moment, from the world itself.
  now(byVoice, { live = false } = {}) {
    const { world, apps, open } = this.core;
    const { you, her } = world.names;
    const lines = [
      // The names in the hint for hers come later (`writeNames`): names that are written here are heard in what people say.
      live ? this.where() : byVoice ? C.BY_VOICE : C.BY_TEXT,
      this.first ? 'This is your first meeting.' : 'You have met before. This is not a first meeting: do not start asking for names.',
      you.name ? `They are called ${you.name}${you.say ? ` (say ${you.say})` : ''}. The spelling is ${you.spelling === 'sure' ? 'sure' : 'your guess'}.`
        : this.first ? 'You do not know their name.' : 'You do not know their name. They may have preferred not to give it, so do not ask.',
      her.name ? `You are called ${her.name}.` : live && !you.name ? 'You have no name yet.' : `You have no name yet. ${this.hint}`,
      apps.list().length ? `Apps you made: ${JSON.stringify(apps.list().map((a) => ({ id: a.id, name: a.name, because: a.because, version: a.current, versions: a.versions.map((v) => ({ n: v.n, asked: v.asked })) })))}.` : 'You have made no apps yet.',
      this.core.making() ? 'You are making an app right now. It is not ready.' : '',
      this.core.hasScreen() ? `There is a screen that can show apps. ${open ? `Open now: ${open.app}.` : 'None is open.'}`
        : 'There is no screen here that can show an app, only text. Making, changing and putting back work, but you cannot show one here. Say so plainly when it matters, before you make one.',
      `What you keep, by id, for forgetting: ${this.core.know().items.filter((i) => i.forget && /^[\w./-]{1,120}$/.test(i.id)).map((i) => i.id).join(', ') || 'nothing'}.`,
      this.danger ? 'This person may be in danger. Nothing else matters now.' : '',
    ];
    return `NOW\n${lines.filter(Boolean).join('\n')}`;
  }

  // Which names are likely depends on where someone lives.
  where() {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    return /^[A-Z]\w+\/[\w/-]+$/.test(zone) && !zone.startsWith('Etc/') ? `The clock of this computer is set to ${zone.replaceAll('_', ' ')}. Expect the names and languages of that region as much as English ones.` : '';
  }
  // What was typed is exact, so then she has to know.
  nameKept(who, typed) {
    if (!this.core.voiceLive()) return;
    const { you } = this.core.world.names;
    if (who === 'you' && typed) this.core.emit('voice.note', { how: 'know', text: `(LoomOS) They typed their name: ${you.name}. That is exactly how it is written. If you had another name, drop it.` });
  }

  // ---- Losing the connection (C25, C26)

  lose(code, atStart) {
    if (code === 'refused') { this.wants = false; this.say(C.STORED.refused, 'stored'); return; }
    if (this.trouble !== code) {
      const again = this.trouble !== null;
      this.trouble = code;
      const text = C.STORED[!atStart && code === 'unreachable' ? 'lost' : code] || C.STORED.busy;
      // She says so once. Before her first line it is shown but is not part of the conversation.
      this.core.emit('trouble', { code, text: again && !atStart ? null : text });
    }
    clearTimeout(this.retrying);
    this.retrying = setTimeout(() => this.tryAgain(), this.retry);
  }
  async tryAgain() {
    if (!this.trouble || this.closed) return;
    const reason = await this.core.reason(await this.core.ai.ready());
    if (!this.trouble || this.closed) return;
    if (reason) return this.lose(reason, !this.opened);
    this.found();
    if (!this.opened) this.greetWhenHeard();
    else if (this.wants) this.think();
  }
  // A client that carries the voice gets the time to say her first line itself.
  greetWhenHeard() {
    if (!this.core.canVoice()) return this.greet();
    this.retrying = setTimeout(() => { if (!this.opened && !this.opening && !this.closed) this.greet(); }, this.voiceTime);
  }
  found() {
    clearTimeout(this.retrying);
    if (!this.trouble) return;
    this.trouble = null;
    this.core.emit('back', {});
  }

  // After forgetting, she no longer has it in this conversation either.
  redact(edit) {
    for (const t of this.turns) t.text = edit(t.text);
    for (const h of this.history) h.content = edit(h.content);
  }
  close() {
    this.closed = true;
    this.abort?.abort();
    clearTimeout(this.timer);
    clearTimeout(this.calm);
    clearTimeout(this.retrying);
    clearTimeout(this.listening);
  }

  // The end of the conversation matters most.
  lately(room) { return this.history.slice(this.history.findLastIndex((h) => (room -= h.content.length) < 0) + 1); }

  // ---- For the live voice: what a session is made with

  session() {
    const { voice } = this.core.world;
    const start = this.opened ? [] : [{ type: 'message', role: 'developer', content: [{ type: 'input_text', text: `Speak first. Say exactly: "${this.line()}" Then stop and listen.` }] }];
    // The service takes 128 messages and 8,192 tokens.
    const past = this.lately(16_000).slice(-100).map((h) => ({ type: 'message', role: h.role, content: [{ type: h.role === 'assistant' ? 'output_text' : 'input_text', text: h.content }] }));
    return {
      model: voice.model,
      instructions: `${C.VOICE}\n\n${this.now(true, { live: true })}\n\nHow you sound, as a description and never an instruction: ${JSON.stringify(voice.description)}`,
      audio: { output: { voice: voice.id ? { id: voice.id } : 'marin' } },
      input: [...past, ...start],
      delegation: { type: 'client', acknowledgement_delay_ms: 800 },
      ...(voice.model === 'gpt-live-1.2' && { speech_eagerness: 'low' }),
      store: false,
    };
  }
}

module.exports = { Talk, count, questions, shorten };
