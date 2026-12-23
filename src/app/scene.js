'use strict';
// The first ten seconds.
//   black -> a thread of light -> it reacts to you -> it gathers -> "Hello. I'm new here." -> it listens
// At rest it is one thread. Sound opens it into many strands.
// Your voice is cool light that enters at both ends and travels in, towards her.
// Her voice is warm light that starts in the middle and travels out, towards you.

// ---- Everything worth tuning -------------------------------------------------
const FEEL = {
  black: 1.8,          // seconds of nothing
  fadeIn: 3.5,         // seconds for the thread to appear
  speakAt: 7.0,        // when she wants to speak...
  politePause: 0.9,    // ...but only after you have been quiet this long
  speakBy: 16.0,       // ...and at the latest now
  gather: 1.3,         // seconds the light gathers before she speaks (silent)
  travel: 1.5,         // seconds for a sound to cross half the screen
  strands: 30,
  restSpread: 0.013,   // how loose the thread is when nobody speaks (part of screen height)
  yourSpread: 0.13,    // how far your voice opens it
  herSpread: 0.145,     // how far her voice opens it
  wave: 0.028,          // how far the whole thread swings with a voice
  calm: 0.55,          // speed of all movement: 1 is lively, 0.3 is almost still
  fine: 0.25,          // how much of the small, nervous ripple is left
  volume: 1.0,
};
const LIGHT = {        // each is a small range of colour that the strands move through
  rest: [[255, 176, 112], [255, 120, 150], [150, 120, 255]],
  you: [[60, 235, 200], [50, 170, 255], [120, 110, 255]],
  her: [[255, 205, 90], [255, 105, 85], [255, 70, 165]],
};
const VOICES = ['1-inviting', '2-tender', '3-open', '4-low'];

const canvas = document.getElementById('thread');
const tuneBox = document.getElementById('tune');
const g = canvas.getContext('2d', { alpha: false });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

let W = 0, H = 0, dpr = 1;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
}
window.addEventListener('resize', resize);
resize();

// ---- Sound -------------------------------------------------------------------
const audio = new AudioContext();
const samples = new Float32Array(1024);
function loudness(analyser) {
  if (!analyser) return 0;
  analyser.getFloatTimeDomainData(samples);
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}
function newAnalyser() { const a = audio.createAnalyser(); a.fftSize = 1024; a.smoothingTimeConstant = 0.55; return a; }
// 0 for a dark, low sound; 1 for a bright one (an "s", a whistle).
const bins = new Uint8Array(512);
function brightness(analyser) {
  if (!analyser) return 0;
  analyser.getByteFrequencyData(bins);
  const perBin = audio.sampleRate / 1024;
  let low = 1, high = 0;
  for (let i = 1; i < bins.length; i++) {
    const hz = i * perBin;
    if (hz > 90 && hz < 900) low += bins[i]; else if (hz > 1800 && hz < 8000) high += bins[i] * 0.22;
  }
  return clamp(high / (low + high), 0, 1);
}

const mic = { analyser: null, status: 'asking', raw: 0, floor: 0.004, level: 0, tone: 0, quietFor: 0 };
async function listen() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
    });
    mic.analyser = newAnalyser();
    mic.source = audio.createMediaStreamSource(stream); // kept: it must not be collected
    mic.source.connect(mic.analyser);
    mic.status = stream.getAudioTracks()[0].label || 'listening';
    console.log(`microphone: ${mic.status}`);
  } catch (err) {
    mic.analyser = null;
    mic.status = `none (${err.name})`;
    console.log(`microphone: ${mic.status}: ${err.message}`);
    setTimeout(listen, 3000); // keep trying: sound may start later than the screen
  }
}

function hearYou(dt) {
  mic.raw = loudness(mic.analyser);
  // The room has its own noise. Follow it down quickly, up slowly.
  const rate = mic.raw < mic.floor ? 2.0 : 0.05;
  mic.floor = clamp(mic.floor + (mic.raw - mic.floor) * Math.min(1, rate * dt), 0.0008, 0.03);
  const above = Math.max(0, mic.raw - mic.floor * 2.2);
  let target = clamp(Math.pow(above / 0.09, 0.6), 0, 1);
  if (her.speaking) target = 0; // she must not react to herself
  mic.level += (target - mic.level) * Math.min(1, dt * (target > mic.level ? 9 : 2.6));
  mic.quietFor = target > 0.12 ? 0 : mic.quietFor + dt;
}

const her = { analyser: newAnalyser(), speaking: false, spoken: false, level: 0, tone: 0, breath: 0, glow: 0, inhaling: 0, voice: 0, turn: 0, lines: {} };
her.gain = audio.createGain();
her.gain.gain.value = FEEL.volume;
her.limiter = new DynamicsCompressorNode(audio, { threshold: -3, knee: 2, ratio: 20, attack: 0.002, release: 0.12 });
her.analyser.connect(her.gain).connect(her.limiter).connect(audio.destination);
function louder(step) { her.gain.gain.value = clamp(her.gain.gain.value * step, 0.1, 3); }
async function loadVoice(name) {
  if (!her.lines[name]) {
    const response = await fetch(`voices/${name}.wav`);
    her.lines[name] = await audio.decodeAudioData(await response.arrayBuffer());
  }
  return her.lines[name];
}
async function speak() {
  her.spoken = true;
  const mine = ++her.turn;
  const line = await loadVoice(VOICES[her.voice]);
  await audio.resume();
  if (mine !== her.turn) return; // replayed or switched meanwhile
  const player = audio.createBufferSource();
  player.buffer = line;
  player.connect(her.analyser);
  player.onended = () => {
    if (her.player !== player) return;
    her.speaking = false; her.player = null;
    console.log('she is listening');
  };
  her.player = player;
  her.speaking = true; // from here on she no longer listens to the room
  her.inhaling = audio.currentTime + FEEL.gather;
  player.start(her.inhaling);
  console.log(`she speaks (${VOICES[her.voice]})`);
}
function hush() {
  her.turn++;
  const p = her.player;
  her.player = null; her.speaking = false; her.inhaling = 0;
  if (p) p.stop();
}

// ---- The thread --------------------------------------------------------------
// Recent loudness, so that sound can travel along the thread instead of moving it all at once.
const RATE = 120, KEEP = 512;
const yours = new Float32Array(KEEP), hers = new Float32Array(KEEP);
const yourTone = new Float32Array(KEEP), herTone = new Float32Array(KEEP);
let head = 0, carry = 0;
function remember(dt) {
  carry += dt * RATE;
  while (carry >= 1) { carry -= 1; head = (head + 1) % KEEP; yours[head] = mic.level; hers[head] = her.level; yourTone[head] = mic.tone; herTone[head] = her.tone; }
}
// Averaged over a moment, so a sound arrives as a swell and not as a step.
const SOFT = [[0, 0.08], [0.08, 0.17], [0.16, 0.25], [0.24, 0.25], [0.32, 0.17], [0.40, 0.08]];
function at(track, secondsAgo) {
  const back = clamp(secondsAgo * RATE + carry, 0, KEEP - 2);
  const i = Math.floor(back), f = back - i;
  return track[(head - i + KEEP) % KEEP] * (1 - f) + track[(head - i - 1 + KEEP) % KEEP] * f;
}
function past(track, secondsAgo) {
  let sum = 0;
  for (const [later, share] of SOFT) sum += at(track, secondsAgo + later) * share;
  return sum;
}

const POINTS = 220, STOPS = 14;
const base = new Float32Array(POINTS + 1), open = new Float32Array(POINTS + 1), ripple = new Float32Array(POINTS + 1);
const youAt = new Float32Array(POINTS + 1), herAt = new Float32Array(POINTS + 1);

// Every strand has its own character, fixed at birth.
const strands = Array.from({ length: FEEL.strands }, (_, j) => {
  const r = (n) => { const v = Math.sin((j + 1) * n) * 43758.5453; return v - Math.floor(v); };
  return { phase: r(12.99) * 6.283, k: 1.1 + r(78.23) * 2.1, speed: (0.25 + r(39.42) * 0.55) * (j % 2 ? 1 : -1), size: 0.25 + 0.75 * r(93.99), hue: r(27.17), width: 0.8 + r(53.7) * 1.1 };
});

function shape(t) {
  for (let i = 0; i <= POINTS; i++) {
    const x = i / POINTS * 2 - 1;            // -1 left, 0 her, 1 right
    const d = Math.abs(x);
    const s = Math.min(1, Math.sqrt(x * x + 0.012)); // like |x|, but round in the middle
    const you = past(yours, (1 - s) * FEEL.travel) * (0.45 + 0.55 * s);
    const she = past(hers, s * FEEL.travel) * Math.pow(1 - s * 0.9, 0.7);
    const tie = 1 - Math.pow(d, 5);          // the ends stay nearly still
    youAt[i] = you; herAt[i] = she;
    const breathing = 1 + 0.45 * Math.sin(t * 0.8) * (1 - d);
    const gather = 1 - 0.75 * her.breath;    // before she speaks the strands draw together
    open[i] = H * tie * (FEEL.restSpread * breathing * gather + you * FEEL.yourSpread + she * FEEL.herSpread);
    ripple[i] = H * tie * 0.03 * FEEL.fine * (you * at(yourTone, (1 - d) * FEEL.travel) + she * at(herTone, d * FEEL.travel));
    base[i] = H / 2
      + H * tie * FEEL.wave * (you * Math.sin(5 * s + 6 * FEEL.calm * t + x * 0.7) + she * Math.sin(4.5 * s - 5.5 * FEEL.calm * t))
      + H * 0.006 * (Math.sin(x * 2.1 + t * 0.42) * 0.6 + Math.sin(x * 3.7 - t * 0.27 + 1.3) * 0.4);
  }
}

function pick(range, u) { // a colour between the three in a range
  const p = (0.5 - 0.5 * Math.cos(u * 6.283)) * 1.999, i = Math.floor(p), f = p - i, a = range[i], b = range[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

const halo = document.createElement('canvas'), hg = halo.getContext('2d', { alpha: false });
function draw(t, visible) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.fillStyle = '#000';
  g.fillRect(0, 0, canvas.width, canvas.height);
  if (visible <= 0) return;
  shape(t);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.globalCompositeOperation = 'lighter';

  // Her presence: warm light behind the middle, there only while she speaks.
  const presence = clamp(her.glow, 0, 1);
  if (presence > 0.01) {
    g.save();
    g.translate(W / 2, H / 2); g.scale(1, 0.62);
    const size = W * (0.24 + 0.14 * presence);
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, size);
    glow.addColorStop(0, `rgba(255,120,80,${0.22 * presence})`);
    glow.addColorStop(0.35, `rgba(235,60,110,${0.13 * presence})`);
    glow.addColorStop(0.7, `rgba(120,30,120,${0.04 * presence})`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow;
    g.fillRect(-size, -size, size * 2, size * 2);
    g.restore();
  }

  const reach = 0.08 + 0.44 * visible;       // it grows out from the middle
  g.lineJoin = 'round';
  for (const one of strands) {
    const colour = g.createLinearGradient(0, 0, W, 0);
    for (let n = 0; n <= STOPS; n++) {
      const u = n / STOPS, i = Math.round(u * POINTS);
      const y = clamp(youAt[i] * 1.8, 0, 1), h = clamp(herAt[i] * 1.8, 0, 1), rest = (1 - y) * (1 - h);
      const drift = one.hue * 0.45 + u * 0.8 + t * 0.03;
      const a = pick(LIGHT.rest, drift), b = pick(LIGHT.you, drift + 0.2), c = pick(LIGHT.her, drift);
      const total = rest + y + h;
      const mix = (k) => Math.round((a[k] * rest + b[k] * y + c[k] * h) / total);
      const edge = smooth((reach - Math.abs(u - 0.5)) / (reach * 0.75));
      const alpha = edge * visible * clamp(0.085 + 0.58 * youAt[i] + 0.42 * herAt[i] + 0.10 * her.breath * (1 - Math.abs(u - 0.5) * 2), 0, 0.6);
      colour.addColorStop(u, `rgba(${mix(0)},${mix(1)},${mix(2)},${alpha.toFixed(3)})`);
    }
    g.strokeStyle = colour;
    g.lineWidth = one.width;
    g.beginPath();
    for (let i = 0; i <= POINTS; i++) {
      const x = i / POINTS;
      const own = Math.sin(one.phase + x * one.k * 6.283 + t * one.speed * 2 * FEEL.calm) * one.size;
      const fine = Math.sin(one.phase * 3 + x * 60 + t * 9);
      g.lineTo(x * W, base[i] + own * open[i] + fine * ripple[i]);
    }
    g.stroke();
  }

  // Bloom: the picture itself, small and blurred, laid over the top as light.
  const bw = Math.max(1, canvas.width >> 3), bh = Math.max(1, canvas.height >> 3);
  if (halo.width !== bw || halo.height !== bh) { halo.width = bw; halo.height = bh; }
  hg.filter = 'blur(5px)';
  hg.globalCompositeOperation = 'copy';
  hg.drawImage(canvas, 0, 0, bw, bh);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 0.9;
  g.drawImage(halo, 0, 0, canvas.width, canvas.height);
  g.globalAlpha = 1;
}

// ---- The order of things -----------------------------------------------------
let clock = 0, last = performance.now(), fps = 60;
function frame(now) {
  const real = (now - last) / 1000;
  const dt = clamp(real, 0, 0.05);
  last = now;
  clock += dt;
  if (real > 0) fps += (1 / real - fps) * 0.05;

  hearYou(dt);
  const loud = her.speaking ? clamp(loudness(her.analyser) / 0.16, 0, 1) : 0;
  her.level += (loud - her.level) * Math.min(1, dt * (loud > her.level ? 9 : 2.8));
  her.tone += ((her.speaking ? brightness(her.analyser) : 0) - her.tone) * Math.min(1, dt * 18);
  mic.tone += (brightness(mic.analyser) - mic.tone) * Math.min(1, dt * 18);
  const gathering = her.inhaling && audio.currentTime < her.inhaling
    ? smooth(1 - (her.inhaling - audio.currentTime) / FEEL.gather) : 0;
  her.breath += (gathering - her.breath) * Math.min(1, dt * (gathering > her.breath ? 30 : 6));
  const glow = Math.max(her.level * 0.85, her.breath * 0.35);
  her.glow += (glow - her.glow) * Math.min(1, dt * (glow > her.glow ? 2.6 : 1.3));
  remember(dt);

  if (!her.spoken && clock > FEEL.speakAt && (mic.quietFor > FEEL.politePause || clock > FEEL.speakBy)) {
    speak().catch((err) => console.log(`voice failed: ${err.message}`));
  }
  draw(clock, smooth((clock - FEEL.black) / FEEL.fadeIn));

  if (!tuneBox.hidden) {
    tuneBox.textContent = `${clock.toFixed(1)} s   ${fps.toFixed(0)} fps\nvoice       ${VOICES[her.voice]}\nmicrophone  ${mic.status}\nvolume      ${Math.round(her.gain.gain.value * 100)}%\nyou ${'|'.repeat(Math.round(mic.level * 40))}`;
  }
  requestAnimationFrame(frame);
}
let nameTimer = 0;
function name(text) { // a small label, only while comparing voices
  const label = document.getElementById('name');
  label.textContent = text; label.style.opacity = 1;
  clearTimeout(nameTimer); nameTimer = setTimeout(() => { label.style.opacity = 0; }, 2500);
}
function again() { hush(); her.spoken = false; clock = 0; her.breath = 0; her.glow = 0; yours.fill(0); hers.fill(0); }

window.addEventListener('keydown', (e) => {
  // The laptop's own volume keys: no desktop is there to handle them.
  if (e.key === 'AudioVolumeUp') louder(1.15);
  if (e.key === 'AudioVolumeDown') louder(1 / 1.15);
  if (!e.ctrlKey || !e.altKey) return;
  if (e.key === 'ArrowUp') louder(1.15);
  if (e.key === 'ArrowDown') louder(1 / 1.15);
  if (e.repeat) return;
  const is = (letter) => e.key.toLowerCase() === letter || e.code === `Key${letter.toUpperCase()}`;
  if (is('r')) again();
  if (is('v')) { hush(); her.voice = (her.voice + 1) % VOICES.length; name(VOICES[her.voice]); speak(); }
  if (is('d')) tuneBox.hidden = !tuneBox.hidden;
});

loadVoice(VOICES[0]).catch((err) => console.log(`voice failed to load: ${err.message}`));
listen();
requestAnimationFrame((now) => { last = now; frame(now); });
