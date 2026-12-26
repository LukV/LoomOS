'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Room = require('../app/room.js');
const { Way } = require('../app/light.js');
const { Exchange, LISTENING, plain } = require('../app/live.js');
const { CLAY, clean } = require('../core/look.js');

test('text on the room reads at every quarter of an hour, in Clay and in absurd looks (L12)', () => {
  const grey = (v) => [v, v, v];
  const looks = [CLAY, clean({ type: { onDark: grey(255), onLight: grey(255) } }).look,
    clean({ room: { day: [[0, grey(118), grey(118), 0], [24, grey(118), grey(118), 1]] } }).look,
    clean({ room: { day: [[0, [255, 0, 0], [0, 255, 0], 0], [12, grey(255), grey(0), 1], [24, [0, 0, 255], [255, 255, 0], 0]] } }).look];
  let shaded = 0, worst = 99;
  for (const [n, look] of looks.entries()) for (let hour = 0; hour < 24; hour += 0.25) for (const y of [0.05, 0.4, 0.8]) for (const x of [0.02, 0.4, 0.75]) {
    const t = Room.textFor(look, hour, { x, y, w: 0.23, h: 0.15 });
    assert.ok(t.contrast >= 4.5, `${n} ${hour} ${x} ${y}: ${t.contrast}`);
    worst = Math.min(worst, t.contrast); if (!n && t.strength) shaded++;
  }
  assert.ok(shaded > 0 && worst < 6);          // the shade is only there when it is needed
});

test('the room goes through the night without a jump, also over midnight and at dawn (L1)', () => {
  let last = Room.roomAt(CLAY.room.day, 23.999);
  for (let m = 0; m < 24 * 60; m++) {
    const now = Room.roomAt(CLAY.room.day, m / 60);
    for (const k of ['top', 'bottom']) now[k].forEach((v, i) => assert.ok(Math.abs(v - last[k][i]) < 3.5, `${m} ${k}`));
    last = now;
  }
});

test('a change that is replaced halfway bends and does not jump (L8)', () => {
  const w = new Way(0);
  let last = 0, speed = 0;
  const run = (n) => { for (let i = 0; i < n; i++) { w.step(1 / 60); const v = w.v - last; assert.ok(Math.abs(v) < 0.02 && Math.abs(v - speed) < 0.003, `${v} ${speed}`); last = w.v; speed = v; } };
  w.go(1, 3.3); run(100); w.go(0, 2.5); run(60); w.go(1, 3.3); run(230);
  assert.equal(w.v, 1);
});

// ---- Who said what

function room({ speaksFirst = false } = {}) {
  const asked = [], sent = [], r = { asked, sent, muted: false, now: 0, you: false, her: false };
  r.x = new Exchange({ speaksFirst, mute: (on) => { r.muted = on; }, ask: async (type, more = {}) => { asked.push({ type, ...more }); return type === 'voice.act' ? { say: r.say || '' } : {}; }, send: (type, more) => sent.push({ type, ...more }) });
  r.go = (ms) => { for (let i = 0; i < ms; i += 30) { r.now += 30; r.x.tick(r.now, { you: r.you, her: r.her }); } };
  r.she = (text, { stay = false } = {}) => { r.her = true; for (const w of `${text} `.match(/\S+\s*/g)) { r.x.take({ type: 'session.output_transcript.delta', delta: w, start_ms: r.now - r.x.startedAt }); r.go(240); } r.her = stay; };
  r.they = (text, at) => r.x.take({ type: 'session.input_transcript.delta', delta: text, start_ms: at });
  r.of = (type) => asked.filter((a) => a.type === type);
  r.x.now = 0; r.x.take({ type: 'session.started' }); r.go(60);
  return r;
}

test('her first line is reported when it was heard to the end, and not when it was cut', () => {
  const a = room({ speaksFirst: true });
  a.she("Hello. I'm new here.");
  assert.equal(a.of('voice.said').length, 0);
  a.go(1000);
  assert.deepEqual(a.of('voice.said'), [{ type: 'voice.said', text: "Hello. I'm new here.", cut: false, opening: true }]);
  const b = room({ speaksFirst: true });
  b.she("Hello. I'm", { stay: true }); b.they('who are you'); b.go(500); b.her = false; b.go(1000);
  assert.equal(b.of('voice.said')[0].opening, false);
  assert.equal(b.of('voice.said')[0].cut, true);
});

test('K23 in small: no line of C16 over someone, whenever they begin', () => {
  const line = { turn: 5, text: 'What should I call you?', kind: 'silence' };
  for (const when of ['before', 'just before', 'during', 'after']) {
    const r = room();
    r.go(2000);
    if (when === 'before') { r.you = true; r.go(240); }
    r.x.say(line);
    if (when === 'before') { assert.equal(r.sent.length, 0); continue; }
    if (when === 'just before') { r.you = true; r.go(300); assert.ok(r.muted); r.she('What should I'); assert.ok(r.muted); assert.equal(r.of('voice.said').length, 0); }
    if (when === 'during') { r.she('What should', { stay: true }); r.you = true; r.go(300); assert.ok(r.muted); r.her = false; r.go(3000); assert.ok(!r.muted); assert.equal(r.of('voice.said').length, 0); }
    if (when === 'after') { r.she(line.text); r.go(800); assert.deepEqual(r.of('spoken'), [{ type: 'spoken', turn: 5 }]); r.you = true; r.go(300); assert.ok(!r.muted); }
    assert.equal(r.of('stir').length, 1, when);
  }
});

test('after a line that was called off, her real answer is heard', () => {
  const r = room();
  r.go(2000); r.x.say({ turn: 5, text: 'What should I call you?', kind: 'silence' });
  r.you = true; r.go(300); r.they('Noor'); r.you = false; r.go(600);
  r.she('Noor. Where does that come from?', { stay: true });
  assert.ok(!r.muted);
  r.her = false; r.go(1000);
  assert.deepEqual(r.asked.map((a) => a.text).filter(Boolean), ['Noor', 'Noor. Where does that come from?']);
});

test('K25 in small: signs of listening and real interruptions, in English and Dutch', () => {
  for (const s of ['Yes.', 'Mm-hm', 'right', 'Ja, ja.', 'Oké', 'I see', 'uh-huh', 'Precies!', 'Oh wow', 'ja, inderdaad']) assert.match(plain(s), LISTENING, s);
  for (const s of ['Yes, but', 'wait', 'No', 'ja maar', 'stop', 'Actually I', 'right, and what about', 'wacht even', 'hoe bedoel je', 'mm I am not sure']) assert.doesNotMatch(plain(s), LISTENING, s);
  const r = room();
  r.she('One two three', { stay: true }); r.they('Mm, right.'); r.she('four five six.'); r.go(1000);
  assert.deepEqual(r.of('voice.said').map((s) => [s.text, s.cut]), [['One two three four five six.', false]]);
  const b = room();
  b.she('One two three', { stay: true }); b.they('Yes, but wait'); b.go(480);
  assert.ok(b.muted);
  b.she('four five six.'); b.go(1000);
  assert.deepEqual(b.of('voice.said').map((s) => s.cut), [true]);
  assert.ok(!b.of('voice.said')[0].text.includes('six'));
  assert.ok(!b.muted);
});

test('words that arrive late do not cut off the answer to them', () => {
  const r = room();
  r.you = true; r.go(500); const at = r.now - r.x.startedAt - 400; r.you = false; r.go(300);
  r.she('Dirk. Where', { stay: true }); r.they('Dirk.', at); r.she('does that name come from?'); r.go(1000);
  assert.ok(!r.muted);
  assert.equal(r.sent.length, 0);
  assert.deepEqual(r.of('voice.said').map((s) => [s.text, s.cut]), [['Dirk. Where does that name come from?', false]]);
});

test('her own words from the loudspeaker are neither an interruption nor something you said', () => {
  const r = room();
  r.she('The evening is quiet and slow today', { stay: true }); r.they('is quiet and slow'); r.she('for once.'); r.go(3500);
  assert.equal(r.of('voice.heard').length, 0);
  assert.equal(r.of('stir').length, 0);
  assert.equal(r.of('voice.said')[0].cut, false);
});

test('a delegation: no "one moment", first what was heard, then the tools, then her sentence', async () => {
  const r = room();
  r.say = 'Kept.';
  r.they('call me Noor'); r.x.take({ type: 'session.delegation.created', delegation: { id: 'd' } });
  await r.x.acting;
  assert.deepEqual(r.asked.map((a) => a.type), ['stir', 'voice.heard', 'voice.act']);
  assert.deepEqual(r.sent, [{ type: 'session.thinking.append', delegation_id: 'd', content: '' }, { type: 'session.commentary.append', delegation_id: 'd', content: 'Kept.' }]);
});

test('news waits until nobody speaks', () => {
  const r = room();
  r.they('and then I'); r.x.note({ how: 'say', text: 'It is ready.' }); r.go(1500);
  assert.equal(r.sent.length, 0);
  r.go(2500);
  assert.equal(r.sent.length, 1);
});
