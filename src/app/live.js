'use strict';
// Her live voice. Live carries the WebRTC connection, Exchange knows who said what and when she must stop.
// The core opens the session, because the key never reaches this page.
(() => {
  // Signs that someone is listening, in English and Dutch. They never count as an interruption (C17).
  const LISTENING = /^(?:(?:yes|yeah|yep|yup|mm+|mhm+|hm+|uh|huh|uhu+|um|ah|oh|right|sure|ok|okay|oke|exactly|indeed|true|really|wow|nice|cool|good|great|i see|go on|of course|got it|ja+|jaja|jawel|juist|precies|inderdaad|echt|tuurlijk|natuurlijk|klopt|goed|mooi|snap ik|ga door|zeker|amai|allee|voila)\s*)+$/;
  const plain = (s) => String(s).toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const count = (s) => (s ? s.split(' ').length : 0);
  const ended = (s) => /[.!?…]["'”’)]*\s*$/.test(s);

  const SPOKE = 350;          // ms without sound: she has stopped
  const HER_END = 700;        // ms without sound or words: what she said is complete
  const YOUR_END = 2500;      // the same for them. People pause in the middle of a sentence
  const GRACE = 400;          // the model gets this long to stop by itself when it is interrupted
  const LINE_LOST = 10_000;   // a line that was never said must not keep the next one waiting

  // Told of every event of the session, and 30 times a second who makes a sound. Has no clock and no sound of its own, so it can be tested.
  class Exchange {
    constructor({ ask, send, mute, speaksFirst }) {
      Object.assign(this, { ask, send, mute, opening: speaksFirst });
      this.her = null; this.you = null;     // what is being said: { parts, text, at }
      this.said = '';                       // what she said lately, to recognise it when the microphone brings it back
      this.herAt = -1e9; this.youAt = -1e9;
      this.line = null; this.cancelled = null;
      this.muted = false; this.stirred = false;
      this.later = [];
      this.acting = Promise.resolve();
    }
    get speaking() { return this.now - this.herAt < SPOKE; }

    // `you` and `her`: whether there is a voice in the microphone, and in her sound.
    tick(now, { you, her }) {
      this.now = now;
      if (this.startedAt === undefined) return;
      if (her) this.herAt = now;
      if (you) {
        this.youSince ??= now;
        if (now - this.youSince > 180) { this.youAt = now; this.stir(); }
      } else if (now - this.youAt > 200) this.youSince = undefined;

      const h = this.her;
      if (h && h.interrupted && !this.muted && this.speaking && now - h.interrupted > GRACE) {
        this.silence();
        this.send('session.instructions.append', { content: 'They interrupted you. Stop now, listen, and do not finish that sentence.' });
      }
      if (h && !this.speaking && now - h.at > (h.interrupted ? SPOKE : HER_END)) this.finishHer();
      if (this.cancelled && now - this.cancelled.at > 2500 && !this.speaking) this.cancelled = null;
      if (this.muted && !this.speaking && !this.cancelled) this.sound();
      if (this.you && now - this.you.at > YOUR_END && now - this.youAt > 600) this.finishYou();
      if (this.line && now - this.line.at > LINE_LOST && !h) this.lineDone();
      if (this.later.length && (this.calm || now - this.later[0].at > 15_000)) this.send('session.instructions.append', { content: this.later.shift().text });
    }
    get calm() { return !this.speaking && !this.her && !this.you && this.now - this.youAt > 600; }
    silence() { if (!this.muted) { this.muted = true; this.mutedAt = this.now; this.mute(true); } }
    sound() { if (this.muted) { this.muted = false; this.mute(false); } }

    take(event) {
      switch (event.type) {
        case 'session.started': this.startedAt = this.now; break;
        case 'session.output_transcript.delta': this.herWords(event); break;
        case 'session.input_transcript.delta': this.yourWords(event); break;
        case 'session.delegation.created': this.delegate(event.delegation.id); break;
      }
    }

    herWords({ delta, start_ms: from }) {
      if (!this.her) {
        if (this.you && !LISTENING.test(plain(this.you.text))) this.finishYou();   // she answers, so they had finished
        this.her = { parts: [], text: '' };
      }
      const h = this.her;
      h.parts.push({ delta, from: from ?? 0 });
      h.text += delta; h.at = this.now;
      // Something else than the line that was called off may be heard again.
      if (this.cancelled && !plain(this.cancelled.text).startsWith(plain(h.text)) && !plain(h.text).startsWith(plain(this.cancelled.text))) { this.cancelled = null; if (!h.interrupted) this.sound(); }
    }
    yourWords({ delta, start_ms: from }) {
      // Words arrive later than the sound. What they said before she began is what she answers, not an interruption.
      const during = this.speaking && !(this.her && from !== undefined && from < this.her.parts[0].from);
      this.you ||= { text: '', over: during };
      this.you.text += delta; this.you.at = this.now;
      const words = plain(this.you.text), echo = this.speaking && this.repeats(words);
      if (words && !echo) this.stir();
      if (this.her && during && !this.her.interrupted && words && !echo && !LISTENING.test(words)) this.her.interrupted = this.now;
    }
    // Her own words, coming back from the loudspeaker.
    repeats(words) { return ` ${plain(`${this.said} ${this.her?.text || ''}`)} `.includes(` ${words} `); }

    finishHer({ lost = false } = {}) {
      const h = this.her;
      if (!h) return;
      this.her = null;
      this.said = `${this.said} ${h.text}`.slice(-600);
      const same = (line) => { const a = plain(h.text), b = plain(line?.text || ''), n = Math.min(a.length, b.length, 12); return n > 0 && a.slice(0, n) === b.slice(0, n); };
      if (same(this.cancelled)) { this.cancelled = null; return; }        // half a line that filled a silence. The core knows
      if (same(this.line)) { if (h.interrupted) this.line = null; else this.lineDone(); return; }
      // Words can run ahead of the sound. Only what was heard was said.
      const until = (this.muted ? this.mutedAt : this.herAt) - this.startedAt;
      const heard = (h.interrupted || lost ? h.parts.filter((p) => p.from <= until) : h.parts).map((p) => p.delta).join('').trim();
      const cut = Boolean(h.interrupted || lost) && (heard.length < h.text.trim().length || !ended(heard));
      const opening = this.opening && !cut;
      this.opening = false;
      if (heard) this.ask('voice.said', { text: heard, cut, opening });
    }
    finishYou() {
      const y = this.you;
      this.you = null;
      if (!y || !plain(y.text)) return;
      if (y.over && count(plain(y.text)) >= 3 && this.repeats(plain(y.text))) return;
      if (this.her?.interrupted) this.finishHer();
      this.ask('voice.heard', { text: y.text.trim() });
    }
    stir() { if (!this.stirred) { this.stirred = true; this.ask('stir'); if (this.line) this.hush(); } }

    // ---- What LoomOS wants from her

    // A line of the core. In a silence it is only said when there still is one (C16).
    say({ turn, text, kind }) {
      if (kind === 'silence' && (this.stirred || !this.calm)) { this.stir(); return; }
      this.line = { turn, text, at: this.now };
      this.send('session.instructions.append', { content: `Read the following exactly, once, without an introduction, and then stay silent: <say>${text}</say>` });
    }
    lineDone() { const { turn } = this.line; this.line = null; this.ask('spoken', { turn }); }
    // They started to answer: not another half sentence.
    hush() {
      this.stirred = true;
      if (!this.line) return;
      this.cancelled = { ...this.line, at: this.now };
      this.line = null;
      if (this.her) this.her.interrupted = this.now;
      this.silence();
      this.send('session.instructions.append', { content: 'They started to speak. Do not say that line, or stop it now. Listen.' });
    }
    note({ how, text }) {
      text = text.slice(0, 1500);
      if (how === 'know') this.send('session.thinking.append', { content: text }); else this.later.push({ text, at: this.now });
    }

    // She wants something done. The core does it, one thing after the other.
    delegate(id) {
      this.send('session.thinking.append', { delegation_id: id, content: '' });   // without this she says "one moment"
      this.acting = this.acting.then(async () => {
        await new Promise((ok) => setTimeout(ok, 250));                           // the last words are sometimes later than this event
        this.finishYou();
        try {
          const { say, did = true } = await this.ask('voice.act');
          if (say) this.send('session.commentary.append', { delegation_id: id, content: say });
          else this.send('session.thinking.append', { delegation_id: id, content: did ? 'Seen to. Nothing needs saying about it.' : 'There was nothing to do. Go on with the conversation yourself.' });
        } catch {
          this.send('session.commentary.append', { delegation_id: id, content: 'That did not work. Nothing was changed.' });
        }
      });
    }
    // The connection is gone or closed. What was said stays said.
    end() { this.now ??= 0; if (this.startedAt !== undefined) { this.finishHer({ lost: this.speaking }); this.finishYou(); } }
  }

  const COMPLETE = 2000, OPENS = 15_000, WOBBLE = 4000;
  class Live {
    // `onSound(stream)` gets her audio, `onEnd(reason)` is called once when it is over without being asked.
    constructor({ ask, mute, onSound, onEnd }) { Object.assign(this, { ask, mute, onSound, onEnd }); }
    get on() { return Boolean(this.exchange); }

    async start(mic) {
      const peer = this.peer = new RTCPeerConnection();
      const gone = () => { if (this.peer !== peer) throw Object.assign(new Error('stopped'), { code: 'stopped' }); };
      try {
        peer.ontrack = ({ track }) => this.onSound(new MediaStream([track]));
        peer.addTrack(mic.getAudioTracks()[0], mic);
        const channel = this.channel = peer.createDataChannel('oai-events');
        await peer.setLocalDescription(await peer.createOffer());
        await new Promise((ok) => {                 // one complete offer, or what there is after two seconds
          const look = () => { if (peer.iceGatheringState === 'complete') ok(); };
          peer.addEventListener('icegatheringstatechange', look); look(); setTimeout(ok, COMPLETE);
        });
        gone();
        const { sdp, speaksFirst, borrowed } = await this.ask('voice.start', { sdp: peer.localDescription.sdp });
        gone();
        const exchange = new Exchange({ ask: (type, more) => this.ask(type, more).catch((err) => { if (type === 'voice.act') throw err; }), send: (type, more) => this.send(type, more), mute: this.mute, speaksFirst });
        exchange.now = performance.now();
        await new Promise((ok, no) => {
          const late = setTimeout(() => no(Object.assign(new Error('no session'), { code: 'no-session' })), OPENS);
          channel.onmessage = ({ data }) => {
            const event = JSON.parse(data);
            if (event.type === 'session.closed') return this.over(peer, event.reason || 'closed');
            if (event.type === 'error') console.log(`live: ${event.error?.type} ${event.error?.code}`);   // its message can repeat what was said
            exchange.take(event);
            if (event.type === 'session.started') { clearTimeout(late); ok(); }
          };
          channel.onclose = () => { no(Object.assign(new Error('closed'), { code: 'no-session' })); this.over(peer, 'closed'); };
          peer.onconnectionstatechange = () => {
            clearTimeout(this.wobbling);
            if (peer.connectionState === 'failed') { no(Object.assign(new Error('failed'), { code: 'no-session' })); this.over(peer, 'lost'); }
            if (peer.connectionState === 'disconnected') this.wobbling = setTimeout(() => this.over(peer, 'lost'), WOBBLE);
          };
          peer.setRemoteDescription({ type: 'answer', sdp }).catch(no);
        });
        gone();
        this.exchange = exchange;
        return { speaksFirst, borrowed };
      } catch (err) { if (this.peer === peer) this.drop(); throw err; }
    }
    send(type, more) { if (this.channel?.readyState === 'open') this.channel.send(JSON.stringify({ type, ...(type !== 'session.close' && { delegation_id: null }), ...more })); }
    over(peer, reason) {
      if (this.peer !== peer || !this.exchange) return;
      this.drop();
      this.onEnd(reason);
    }
    drop() {
      const { peer, exchange } = this;
      clearTimeout(this.wobbling);
      this.peer = this.channel = this.exchange = null;
      exchange?.end();
      this.onSound(null);
      this.mute(false);
      if (peer) { for (const s of peer.getSenders()) s.replaceTrack(null).catch(() => {}); setTimeout(() => peer.close(), 300); }   // so that the goodbye still leaves
      this.ask('voice.stop').catch(() => {});
    }
    stop() { this.send('session.close'); this.drop(); }
  }

  const Exports = { Live, Exchange, LISTENING, plain };
  if (typeof module !== 'undefined') module.exports = Exports; else Object.assign(window, { Live });
})();
