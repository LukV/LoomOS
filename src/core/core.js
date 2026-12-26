'use strict';
// The core: owns the world, the apps and the conversation, and decides. serve.js puts it on a socket.
const { World } = require('./world.js');
const { Apps } = require('./apps.js');
const { Talk } = require('./her.js');
const { Checker } = require('./checker.js');
const { key } = require('./ai.js');
const { refuse } = require('./fail.js');
const { ASK_KEEP } = require('./tools.js');
const know = require('./know.js');
const { STORED, FINDING } = require('./character.js');
const VERSION = require('../package.json').version;

const LEFT_ALONE = 60_000;     // a client that fell over can come back to the same conversation
const VOICE_OPENS = 15_000;    // the live voice gets this long to say her first line
const ALWAYS = { app: 'us', name: 'Us' };   // the app that is always there (A37): its name is this one setting

class Core {
  constructor({ dir, ai, log = () => {}, maker = require('./maker.js'), packer = require('./pack.js'), system = require('./system.js'), talk = {}, checks = {} }) {
    Object.assign(this, { dir, ai, log, maker, packer, system, talkOptions: talk });
    this.clients = new Set();       // { can: Set, send(message) }
    this.job = null;                // the app being made or changed
    this.open = null;               // { app, version, paused, by }
    this.voice = null;              // the client that carries the live voice
    this.fresh = new Set();         // new apps they have not closed yet
    this.sent = { bytes: 0, requests: 0, last: null };
    ai.onSent = (what) => this.onSent(what);
    this.checker = new Checker(this, checks);
    this.load();
  }

  load() {
    this.refusal = null;
    try {
      this.world = new World(this.dir);
      this.apps = new Apps(this.world);
      this.talk = new Talk(this, this.talkOptions);
    } catch (err) {
      if (!err.refused) throw err;
      this.world = this.apps = this.talk = null;
      this.refusal = { code: err.code, text: err.message };   // W8: reachable, and the world untouched
    }
  }
  usable() {
    if (this.refusal) refuse(this.refusal.code, this.refusal.text);
    if (this.busy) refuse('busy', 'I am being packed or unpacked. One moment.');
  }
  awake() {
    this.usable();
    if (this.world.world.state === 'asleep') refuse('asleep', STORED.asleep);
  }

  // ---- Clients

  emit(type, message) { for (const c of this.clients) c.send({ type, ...message }); }
  // What was said may never reach the log, so only the kind of fault does (W3).
  logFault(err) { this.log(err.refused ? `refused: ${err.code}` : `fault: ${err.name} ${err.code || ''} ${String(err.stack).split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 4).join(' |')}`); }
  onSent({ to, what, bytes }) {
    this.sent = { bytes: this.sent.bytes + bytes, requests: this.sent.requests + 1, last: { to, what, bytes } };
    this.emit('sent', { to, what, bytes });
  }
  join(client) { this.clients.add(client); clearTimeout(this.alone); }
  part(client) {
    this.clients.delete(client);
    this.checker.parted(client);
    if (this.voice === client) this.stopVoice();
    if (this.open?.by === client) this.closeApp({ why: 'screen-gone' });
    if (!this.clients.size && this.talk) this.alone = setTimeout(() => { this.leave(); this.onAlone?.(); }, LEFT_ALONE).unref();
  }
  screen() { return [...this.clients].find((c) => c.can.has('apps')); }
  hasScreen() { return Boolean(this.screen()); }
  voiceLive() { return Boolean(this.voice); }
  hasVoice() { return this.voiceLive(); }

  async status() {
    const system = await this.system.status();
    return {
      version: VERSION,
      world: this.refusal ? this.refusal.code : this.world.world.state,
      met: Boolean(this.world?.hasMet),
      talking: Boolean(this.talk?.opened),
      trouble: this.talk?.trouble || null,
      key: key.known,                       // only whether there is one
      voice: this.voiceLive(),
      ownVoice: Boolean(this.world?.voice?.id),
      screen: this.hasScreen(),
      making: this.job ? { app: this.job.app, change: this.job.change } : null,
      open: this.openNow(),
      sent: this.sent,
      // The system often cannot tell whether a cable leads anywhere. That the AI service answered can.
      system: { ...system, internet: system.internet ?? this.ai.reached ?? null },
    };
  }

  // ---- The conversation

  // Returns once she has greeted, or with the reason why she cannot.
  async begin() { this.awake(); await this.talk.begin(); return { trouble: this.talk.trouble }; }
  // Without internet nobody can have a key looked at, so that is asked for first (C27).
  async reason(code) { return code === 'no-key' && (await this.system.status()).internet === false ? 'unreachable' : code; }
  hear(text, via, how) {
    this.awake();
    text = String(text || '').trim();
    if (!text) refuse('bad-value', 'There is nothing in it.');
    if (text.length > 8000) refuse('too-large', 'That is more than I can take in at once.');
    return this.talk.hear(text, via, how);
  }
  leave() {
    if (!this.talk) return;
    this.stopMaking();
    this.checker.stop();
    this.hideApps();
    this.closeApp({ why: 'left', quiet: true });
    this.stopVoice();
    this.talk.close();
    this.apps.flush();
    this.fresh.clear();
    this.talk = new Talk(this, this.talkOptions);
    this.emit('left', {});
  }

  // ---- Names, look, voice, key

  settleName(who, given) {
    this.usable();
    const kept = this.world.settleName(who, given);
    if (!kept.kept) { this.emit('names', { names: this.world.names }); this.talk?.nameKept(who, Boolean(given.typed)); }
    return kept;
  }
  dropName() { this.usable(); this.world.dropName(); this.emit('names', { names: this.world.names }); }
  setVoiceId(id) { this.usable(); this.world.setVoiceId(id); this.emit('voice.changed', { set: Boolean(id) }); }
  setKey(value) {
    key.save(value);
    this.emit('key.changed', {});
    if (this.talk?.trouble) this.talk.tryAgain().catch((err) => this.logFault(err));
  }

  // ---- What she keeps

  know() {
    this.usable();
    this.apps.flush();
    return { items: know.items(this.world, this.apps), files: this.world.files() };
  }
  forget(id, sure) {
    this.usable();
    const item = know.items(this.world, this.apps).find((i) => i.id === id && i.forget);
    if (!item) refuse('unknown', 'I do not keep anything under that name.');
    if (!sure) return { asked: true, item, text: 'This cannot be undone. A backup made earlier still has it. Are you sure?' };
    if (id === `apps/${this.open?.app}`) this.closeApp({ why: 'forgotten' });
    this.apps.flush();
    const { edit, remains } = know.forget(this.world, this.apps, id);
    this.talk.redact(edit);
    this.emit('forgotten', { id });
    return { forgotten: true, remains };
  }
  // She has to ask first, and the yes has to come from something they say after that.
  forgetByVoice(id) {
    const now = this.talk.turns.filter((t) => t.who === 'you').length;
    if (this.unsure?.id !== id || this.unsure.at === now) {
      const r = this.forget(id, false);
      this.unsure = { id, at: now };
      return r;
    }
    this.unsure = null;
    return this.forget(id, true);
  }

  // ---- Making and changing apps

  making() { return Boolean(this.job); }
  offer(because) { this.awake(); this.emit('offer', { because }); }
  language() { return this.talk.turns.findLast((t) => t.who === 'you')?.text || ''; }
  start(job, work, after) {
    if (this.job) refuse('busy', 'I am still making something. One thing at a time.');
    this.job = { ...job, abort: new AbortController() };
    const mine = this.job;
    this.emit('making', { app: job.app, change: job.change });
    // It waits until she has finished answering. What they are saying right now may be a reason not to show it (C20).
    work(mine.abort.signal).finally(() => this.talk.running).then((made) => {
      if (this.job !== mine) return;
      this.job = null;
      after(made);
    }).catch((err) => {
      if (this.job === mine) this.job = null;
      if (mine.abort.signal.aborted) return;
      this.logFault(err);
      this.emit('made', { ok: false, app: job.app, code: err.code || 'not-made' });
      this.talk.news(`(LoomOS) Making it did not work out. ${err.code === 'not-kept' ? err.message : 'Nothing was made or changed.'} Say so plainly, in one sentence.`);
    });
  }
  stopMaking() {
    if (!this.job) return;
    this.job.abort.abort();
    this.emit('made', { ok: false, app: this.job.app, code: 'stopped' });
    this.job = null;
  }
  makeApp({ because, wish = '' }) {
    this.awake();
    this.start({ app: null, change: false }, (signal) => this.maker.make({ ai: this.ai, because, wish, language: this.language(), change: null, signal, check: (page) => this.checker.before(page, signal) }), (made) => {
      const app = this.apps.create(made, because);
      this.emit('made', { ok: true, app: app.id, version: 1, name: app.name });
      this.ready(app, `The app is made and kept. It is called ${app.name} (id ${app.id}).`);
    });
  }
  changeApp({ app: word, asked }) {
    this.awake();
    const app = this.apps.find(word);
    const page = this.apps.detail(app.id, app.current);
    const change = { ...page, asked, proposal: this.checker.offered(app.id) };
    this.start({ app: app.id, change: true }, (signal) => this.maker.make({ ai: this.ai, because: app.because || '', wish: '', language: asked, change, signal, check: (made) => this.checker.before({ ...made, data: page.data }, signal) }), (made) => {
      const now = this.apps.change(app.id, made, { asked });
      this.emit('made', { ok: true, app: app.id, version: now.current, name: now.name });
      this.ready(now, `Version ${now.current} of ${now.name} is made, as they asked. The earlier one is kept and can be put back.`);
    });
    return app;
  }
  ready(app, text) {
    if (app.current === 1) this.fresh.add(app.id);
    let where = 'There is no screen here to show it on, so say that it can only be seen where there is one.';
    if (this.hasScreen()) {
      // The light turning into the circle says it better than she can.
      try { this.openApp({ app: app.id }); return this.talk.happened(`(LoomOS) ${text} It is open on the screen now.`); } catch (err) { if (!err.refused) throw err; where = err.message; }
    }
    this.talk.news(`(LoomOS) ${text} ${where} Say one short sentence about it.`);
  }
  putBack({ app: word, version = null }) {
    this.usable();
    const r = this.apps.putBack(this.apps.find(word).id, version);
    this.emit('put-back', { app: r.app.id, name: r.app.name, was: r.was, now: r.now });
    if (this.open?.app === r.app.id) this.openApp({ app: r.app.id });
    return r;
  }
  changes() {
    this.usable();
    const of = (kind, id, name, current, versions) => versions.map((v) => ({
      kind, id, name, version: v.n, made: v.made, asked: v.asked, repair: v.repair || null, checked: v.checked || null, second: v.second || null, current: v.n === current }));
    return [...this.apps.list().flatMap((a) => of('app', a.id, a.name, a.current, a.versions)),
      ...of('look', 'look', 'my look', this.world.looks.current, this.world.looks.versions)].sort((a, b) => (a.made < b.made ? -1 : 1));
  }

  // ---- Showing apps (A26 to A30). The screen draws, the core decides which one is open.

  icons() {
    this.usable();
    return [{ ...ALWAYS, kind: 'always' }, ...this.apps.list().map((a) => ({ app: a.id, name: a.name, kind: 'made' })), { app: 'plus', name: 'Something new', kind: 'plus' }];
  }
  needScreen() { if (!this.hasScreen()) refuse('no-screen', 'An app is made of light. There is no screen here to show it, only text.'); }
  showApps() { this.awake(); this.needScreen(); this.iconsShown = true; this.emit('icons', { show: true, icons: this.icons() }); }
  hideApps() { if (this.iconsShown) this.emit('icons', { show: false }); this.iconsShown = false; }
  openNow() { return this.open && { app: this.open.app, name: this.open.name, version: this.open.version, paused: this.open.paused }; }
  openApp({ app: word }) {
    this.awake();
    this.needScreen();
    const by = this.screen();
    let next;
    if (word === 'us') next = { ...ALWAYS, version: null, needs: [] };
    else {
      const app = this.apps.find(word);
      // A10: what has not run anywhere is tried first, and what failed is never shown.
      if (this.checker.untried(app.id)) { this.checker.tryFirst(app.id, true); refuse('checking', 'It has never run yet, so it is being tried out of sight first. It opens by itself in a few seconds if it works.'); }
      if (this.apps.version(app.id).checked === 'failed') refuse('broken', 'This version did not work when it was tried, so it is not shown. It can be changed or put back.');
      this.apps.beforeRun(app.id);
      next = { app: app.id, name: app.name, version: app.current, needs: app.needs };
    }
    this.hideApps();
    this.closeApp({ why: 'next' });
    this.open = { ...next, paused: false, by };
    this.emit('app.opened', next);
    if (word !== 'us') this.checker.opened(next.app);
    return next;
  }
  // `why`: asked, done, next, failed, forgotten, left, screen-gone
  // Gives true when she should now ask whether to keep it. `byHer`: she asks in the answer she is giving.
  closeApp({ why = 'asked', quiet = false, byHer = false } = {}) {
    if (!this.open) return quiet || why === 'next' ? undefined : why === 'asked' ? refuse('nothing-open', 'No app is open.') : undefined;
    const { app } = this.open;
    this.open = null;
    this.emit('app.closed', { app, why });
    if (why !== 'next' && why !== 'left' && why !== 'forgotten') this.checker.settleDown();
    // Once, after the first time they had it. It is kept already, so without an answer nothing is lost.
    const ask = ['asked', 'done'].includes(why) && !this.making() && !this.talk.danger && this.fresh.delete(app);
    if (ask && !byHer) this.talk.news(`(LoomOS) They closed the app. ${ASK_KEEP}`);
    return ask;
  }
  pauseApp(paused) {
    if (!this.open) refuse('nothing-open', 'No app is open.');
    if (this.open.paused === paused) return;
    if (!paused && this.open.stale) { this.openApp({ app: this.open.app }); return; }   // it was mended during the pause
    this.open.paused = paused;
    this.emit(paused ? 'app.paused' : 'app.resumed', { app: this.open.app });
    if (paused) this.checker.settleDown();
  }
  appFailed(app) {
    if (this.open?.app !== app) return;
    this.closeApp({ why: 'failed' });
    this.talk.news('(LoomOS) The app stopped working and was closed. It is still kept. Say so in one sentence, and that the version before it can be put back if there is one.');
  }
  plus() {
    this.awake();
    this.hideApps();
    this.talk.news('(LoomOS) They touched the plus, so they want something new. Ask, in one short sentence, what they would like more of. If the conversation already says it, start from that.');
  }

  // ---- Live voice

  async startVoice(client, sdp) {
    this.awake();
    if (this.voice && this.voice !== client) refuse('busy', 'Another part of LoomOS is already speaking for me.');
    const { talk } = this;
    const speaksFirst = !talk.opened;
    talk.opening ||= speaksFirst;
    this.voice = client;
    try {
      await this.haveVoice();
      const { sdp: answer } = await this.openVoice(talk, sdp);
      if (this.voice !== client) refuse('stopped', 'The voice was stopped.');
      // If the voice never says it, she still greets them in text.
      if (speaksFirst) setTimeout(() => this.giveUpOpening(talk), VOICE_OPENS).unref();
      this.emit('voice', { live: true });
      return { sdp: answer, speaksFirst, borrowed: !this.world.voice.id };
    } catch (err) {
      if (this.voice === client) this.voice = null;
      err.code = await this.reason(err.code);
      if (speaksFirst) this.giveUpOpening(talk, err.code);
      // The voice cannot come back by itself, so the core says so once and keeps trying (C26).
      else if (['unreachable', 'clock', 'no-key', 'bad-key', 'busy'].includes(err.code) && err.refused && talk === this.talk) talk.lose(err.code, false);
      throw err;
    }
  }
  canVoice() { return [...this.clients].some((c) => c.can.has('voice')); }
  // Her voice is made from its description once, and its id is kept in the world.
  async haveVoice() {
    if (this.world.voice.id || this.noVoice) return;
    this.emit('voice.making', { text: FINDING });     // OpenAI takes about 20 seconds for it
    try {
      const { id } = await this.ai.makeVoice({ description: this.world.voice.description, about: 'the description of how I sound, to make my voice' });
      this.setVoiceId(id);
    } catch (err) {
      if (!err.refused || err.code !== 'refused') throw err;
      this.noVoice = true;       // not again until LoomOS restarts: she borrows a ready-made voice, and the screen says so
      this.log(`refused: her voice was not made (${err.message})`);
    }
  }
  async openVoice(talk, sdp) {
    const about = 'your microphone as long as the voice is on, and this conversation';
    try { return await this.ai.openVoice({ session: talk.session(), sdp, about }); } catch (err) {
      if (err.code !== 'bad-voice' || !this.world.voice.id || this.remade) throw err;
      // W22: the id does not work here, for instance after a move to another account. Once per start, never in a circle.
      this.remade = true;
      this.setVoiceId(null);
      await this.haveVoice();
      talk.note('(LoomOS) Your old voice was not available here, so your voice was made again from its description and may sound different. Mention that in one short sentence, once, the next time you answer.');
      return this.ai.openVoice({ session: talk.session(), sdp, about });
    }
  }
  giveUpOpening(talk, reason) {
    if (talk !== this.talk || talk.opened) return;
    talk.opening = false;
    if (reason && !['refused', 'bad-voice', 'stopped'].includes(reason)) talk.lose(reason, true); else talk.greet();
  }
  stopVoice() {
    if (!this.voice) return;
    this.voice = null;
    this.emit('voice', { live: false });
    if (this.talk && !this.talk.opened && this.talk.opening) this.giveUpOpening(this.talk);
  }
  async act() { this.awake(); return this.talk.answer(undefined, { hands: true }); }

  // ---- Moving (W11 to W15). What is in the file is up to pack.js, when it is allowed is decided here.

  async pack({ file, passphrase }) {
    this.usable();
    this.apps.flush();
    const done = await this.undisturbed(() => this.packer.pack({ dir: this.dir, file, passphrase }));
    this.packed = this.packer.fingerprint(this.dir);
    return done;
  }
  async unpack({ file, passphrase }) {
    if (this.world && this.world.world.state === 'awake' && !this.world.isEmpty) refuse('awake', 'Someone lives here already. I do not replace a world that is awake.');
    if (this.refusal) refuse(this.refusal.code, this.refusal.text);
    this.apps?.flush();   // nothing of the old world may land in the new one
    await this.undisturbed(() => this.packer.unpack({ file, dir: this.dir, passphrase }));
    this.leave();
    this.load();
    this.emit('world', { state: this.world?.world.state || this.refusal.code });
    return {};
  }
  async undisturbed(work) {
    if (this.busy) refuse('busy', 'I am being packed or unpacked. One moment.');
    this.busy = true;
    try { return await work(); } finally { this.busy = false; }
  }
  sleep() {
    this.usable();
    this.apps.flush();
    // Whatever changed since then would stay behind without anyone knowing.
    if (this.packed && this.packer.fingerprint(this.dir) !== this.packed) refuse('changed', 'Something changed after I was packed. Pack me again first, so that nothing stays behind.');
    this.packed = null;
    this.leave();
    this.world.setState('asleep');
    this.emit('world', { state: 'asleep' });
  }
  wake(sure) {
    this.usable();
    if (this.world.world.state === 'awake') return { awake: true };
    if (!sure) return { asked: true, text: 'If I also woke up somewhere else, there will be two of me, and we grow apart. Are you sure?' };
    this.world.setState('awake');
    this.emit('world', { state: 'awake' });
    return { awake: true };
  }

  stop() { this.checker.stop(); this.apps?.flush(); this.talk?.close(); this.stopMaking(); }
}

module.exports = { Core, ALWAYS };
