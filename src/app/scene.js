'use strict';
// Puts it together: her light on the screen, the microphone, the live voice, and what to do when one of them is missing.
const { clamp } = window.Room;
const { Light, Live, Sound, Words } = window;
const ALONE = 5 * 60_000;            // nobody spoke for this long: the microphone stops going out until someone does
const AGAIN = [1000, 5000, 15_000, 60_000];

const player = document.getElementById('her');
const mic = { stream: null, meter: null, raw: 0, floor: 0.004, speech: false };
const her = { meter: null, peak: 0.12, loud: false, volume: 1, muted: false };
const PASTE = 'To paste it, leave with Ctrl+Alt+Q. Then, in a terminal on your own desktop: sudo -iu loom loom key';
let light, boot, starting = false, trouble = null, resting = false, need = null, tries = 0, again = 0, askedFrom = null, lastVoice = performance.now();

const hour = () => { if (boot.hour !== null) return boot.hour; const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
async function ask(type, more) {
  const r = await window.loom.ask(type, more);
  if (!r.ok) throw Object.assign(new Error(r.message), { code: r.code });
  return r;
}

// ---- Sound

const heard = () => { player.volume = her.muted ? 0 : her.volume; Sound.volume(her.volume); };
const live = new Live({
  ask,
  mute: (on) => { her.muted = on; heard(); },
  onSound: (stream) => {
    her.meter?.stop();
    her.meter = stream && Sound.meter(stream);
    player.srcObject = stream;
    if (stream) player.play().catch(() => {});
  },
  onEnd: (reason) => { console.log(`voice ended: ${reason}`); retry(); },
});

async function openMicrophone() {
  if (mic.stream?.getAudioTracks()[0].readyState === 'live') return true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } });
    mic.meter?.stop();
    mic.stream = stream;
    mic.meter = Sound.meter(stream);
    stream.getAudioTracks()[0].onended = () => { live.stop(); retry(); };   // unplugged, or refused later
    mic.refused = false;
    return true;
  } catch (err) {
    console.log(`microphone: ${err.name}`);
    mic.stream = null;
    if (!mic.refused) Words.show(err.name === 'NotAllowedError' ? "I'm not allowed to use the microphone, so I can't hear you. You can type." : "I can't find a microphone, so I can't hear you. You can type.");
    mic.refused = true;
    return false;
  }
}

function listen(dt) {
  mic.raw = mic.meter ? mic.meter.read() : 0;
  // The room has its own noise. Follow it down quickly, up slowly.
  mic.floor = clamp(mic.floor + (mic.raw - mic.floor) * Math.min(1, (mic.raw < mic.floor ? 2 : 0.05) * dt), 0.0008, 0.03);
  const raw = her.meter ? her.meter.read() : 0;
  her.loud = raw > 0.008;
  her.peak = clamp(Math.max(raw, her.peak - dt * 0.004), 0.06, 0.3);        // voices differ in strength
  // What is left of her own voice in the microphone is weaker than someone in the room.
  const above = mic.raw - mic.floor * 2.2, least = her.loud ? 0.03 : 0.006;
  mic.speech = above > least;
  light.heard = {
    you: her.loud && !mic.speech ? 0 : clamp(Math.pow(Math.max(0, above) / 0.09, 0.6)),
    her: her.muted ? 0 : clamp(Math.pow(raw / her.peak, 0.8)),
  };
  if (mic.speech || her.loud) lastVoice = performance.now();
}

// ---- The conversation

async function begin() {
  clearTimeout(again);
  if (starting || live.on) return;
  starting = true; resting = false; lastVoice = performance.now();
  try {
    const { look } = await ask('look');
    light.setLook(look); Words.setLook(look, hour);
    await Sound.audio.resume();
    if (!await openMicrophone()) {
      const { trouble: code } = await ask('begin');
      if (code && !trouble) EVENTS.trouble({ code, text: boot.stored[code] });
      retry(15_000);
      return;
    }
    light.gathering = true;
    const { borrowed } = await live.start(mic.stream);
    tries = 0; trouble = null;
    if (!Words.asking) Words.hide();
    // Never another voice without a word about it.
    if (borrowed && !Words.asking) Words.show(boot.borrowed);
  } catch (err) {
    console.log(`voice did not start: ${err.code || err.name}`);
    if (['asleep', 'newer-world', 'older-world'].includes(err.code)) return Words.show(err.message, { stays: true });
    // The core says so, tries again and tells us with `back`. If it said so before this page was there, we say it ourselves.
    if (!trouble && ['no-key', 'bad-key', 'unreachable', 'clock'].includes(err.code)) EVENTS.trouble({ code: err.code, text: boot.stored[err.code] });
    if (trouble) return;
    if (err.code !== 'busy') {
      ask('begin').catch(() => {});                                                  // she greets in text
      if (tries === 1) Words.show(boot.stored.lost);
    }
    retry();
  } finally { starting = false; light.gathering = false; }
}
function retry(wait = AGAIN[Math.min(tries++, AGAIN.length - 1)]) { clearTimeout(again); again = setTimeout(begin, wait); }
function rest() { resting = true; live.stop(); }

async function giveKey(text) {
  // There is no browser here to copy it from, and it is far too long to type.
  if (boot.installed && !text.includes(PASTE)) text = `${text} ${PASTE}`;
  const key = await Words.typed(text, { secret: true });
  if (!key?.trim()) return;
  try { await ask('key', { key }); if (trouble) Words.show('One moment.'); } catch (err) { giveKey(err.message); }
}
// C27: the password goes to the system and nowhere else.
async function giveNetwork(text) {
  let networks;
  Words.show(text, { stays: true });
  const mine = need;
  try { ({ networks } = await ask('networks')); } catch (err) { if (need === mine) Words.show(err.code === 'no-wifi' ? `${text} ${err.message}` : text, { stays: true, alone: true }); return; }
  if (need !== mine) return;               // it came back while looking
  if (!networks.length) return Words.show(`${text} I see no Wi-Fi here. A cable works too.`, { stays: true, alone: true });
  const i = await Words.chosen(text, networks.map((n) => (n.current ? `${n.name} (in use)` : n.name)));
  if (i === null) return;
  joinNetwork(networks[i], `The password of ${networks[i].name}.`);
}
async function joinNetwork({ name, locked }, text) {
  const password = locked ? await Words.typed(text, { secret: true }) : '';
  if (password === null) return;
  const mine = need;
  Words.show('One moment.', { stays: true, alone: true });
  try { await ask('network.join', { name, ...(password && { password }) }); } catch (err) {
    if (need !== mine) return;
    return err.code === 'wrong-password' ? joinNetwork({ name, locked }, err.message) : giveNetwork(err.message);
  }
  if (need === mine) begin();              // on it. What is missing next, such as the key, comes by itself
}
async function type(first) {
  const text = await Words.typed('', { first });
  if (!text) return;
  askedFrom = true;
  Words.show('…', { stays: true });
  await ask('tell', { text }).catch((err) => Words.show(err.message));
}

const over = (app) => { document.body.classList.toggle('us', app === 'us'); document.body.classList.toggle('app', Boolean(app) && app !== 'us'); Words.paint(); };
const EVENTS = {
  say({ turn, text, kind }) {
    if (live.on && (kind === 'opening' || kind === 'silence')) return live.exchange.say({ turn, text, kind });
    if (kind === 'reply' && live.on && !askedFrom) return;      // typed in the terminal, answered there
    askedFrom = null;
    Words.show(text);
  },
  'voice.making'({ text }) { if (!Words.asking) Words.show(text, { stays: true }); },
  hush() { live.exchange?.hush(); },
  thinking({ on }) {
    light.gathering = on && !live.on;
    if (!on && askedFrom && !trouble) { askedFrom = null; Words.hide(); }      // she let the screen answer
  },
  trouble({ code, text }) {
    trouble = code;
    if (live.on) live.stop();
    need = /key/.test(code) ? () => giveKey(text || boot.stored[code]) : text === boot.stored.unreachable ? () => giveNetwork(text) : null;
    if (need) need(); else if (text) Words.show(text, { stays: true });
  },
  back() { trouble = need = null; Words.hide(); begin(); },
  'app.opened'({ app }) { over(app); },
  'app.closed'() { over(null); },
  icons({ show }) { light?.lift(show); document.body.classList.toggle('icons', show); Words.paint(); },
  'voice.note': (m) => live.exchange?.note(m),
  left() { rest(); mic.left = true; Words.hide(); },
  world({ state }) { live.stop(); if (state === 'awake') { Words.hide(); begin(); } else Words.show(state === 'asleep' ? boot.stored.asleep : 'I cannot read this world.', { stays: true }); },
  gone() { live.stop(); over(null); EVENTS.icons({ show: false }); },
  here() { trouble = need = null; begin(); },
};
for (const [type, f] of Object.entries(EVENTS)) window.loom.on(type, f);
window.loom.on('light', (name, given) => light?.[name === 'step-back' ? 'stepBack' : name](given));
window.loom.on('sound', (name, given) => Sound[name](given));
window.loom.on('volume', (step) => { her.volume = clamp(her.volume * step, 0.05, 1); heard(); });

// After a long silence or a goodbye. A goodbye is final until a key or a click, a silence also ends when someone speaks.
function wakeUp() { if (resting) { mic.left = false; begin(); } }
window.addEventListener('pointerdown', wakeUp);
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || Words.asking) return;
  if (pressed(e.key)) e.preventDefault();
});
// Also for a key pressed over an app or the icons, which the main process passes on: you can always type to her.
function pressed(key) {
  if (Words.held()) return true;
  if (Words.asking) { Words.add(key); return true; }
  wakeUp();
  if (need) { need(); return true; }                   // put away with Escape, and wanted again
  if (key.length !== 1 || key === ' ') return false;
  ask('stir').catch(() => {});
  type(key);
  return true;
}
window.loom.on('pressed', pressed);

// ---- Every frame

let last = 0, spokeSince = 0;
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  listen(dt);
  live.exchange?.tick(now, { you: mic.speech, her: her.loud });
  if (live.on && now - lastVoice > ALONE) rest();
  if (!mic.speech) spokeSince = now;
  if (resting && !mic.left && now - spokeSince > 300) wakeUp();
  light.step(dt);
  light.draw(hour());
  if (light.wake === 1) document.body.classList.add('awake');
  requestAnimationFrame(frame);
}
(async () => {
  boot = await window.loom.boot();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  light = new Light(document.querySelector('canvas'), boot.look, { reduced: calm.matches });
  calm.onchange = () => { light.reduced = calm.matches; };
  Words.setLook(boot.look, hour);
  requestAnimationFrame((now) => { last = spokeSince = now; frame(now); });
  if (boot.here) begin();
})();
