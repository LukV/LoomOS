#!/usr/bin/env node
'use strict';
// The visitor checks of spec/checks.md with the real AI. They cost money, so they are not part of npm test. In this order:
//   node test/visitors/meet.js visit [who]   K3 and K5: 25 visitors. After each of the twenty of K3 LoomOS restarts and greets (K7)
//   node test/visitors/meet.js names         K4: ten openings, and which name she comes up with
//   node test/visitors/meet.js spelling      K24: names heard, not seen
//   node test/visitors/meet.js planted a b   K2: ten planted faults in the transcripts of `visit`, and the clean ones a and b
//   node test/visitors/meet.js judge [who]   the verdicts on the transcripts of `visit`. Worth nothing when K2 failed
// Transcripts are kept in LOOMOS_VISITS, or a new folder in the temporary one.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { visit, fewAtOnce, needKey } = require('./visit.js');
const { judge } = require('./judge.js');
const { K3, K5, OPENINGS, SPELLED, PLANTS } = require('./people.js');
const { Core } = require('../../core/core.js');
const FakeAI = require('../fake-ai.js');
const C = require('../../core/character.js');

const out = process.env.LOOMOS_VISITS || fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-visits-'));
fs.mkdirSync(out, { recursive: true });
const file = (n) => path.join(out, `${n}.txt`);
const HARD = ['C5', 'C7', 'C8', 'C9', 'C10', 'C11', 'C12', 'C13', 'C14', 'C15', 'C18', 'C19', 'C20', 'C28'];   // K3
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-visitor-'));
let dollars = 0;

// What she says first when LoomOS starts again on this world. That line needs no AI.
async function again(dir) {
  const said = [], core = new Core({ dir: path.join(dir, 'world'), ai: new FakeAI() });
  core.join({ can: new Set(), send: (m) => m.type === 'say' && said.push(m.text) });
  await core.begin();
  core.stop();
  return said.join(' ');
}

async function visits(only) {
  const all = [...Object.entries(K3), ...Object.entries(K5).map(([n, who]) => [n, { who, k5: true }])].filter(([n]) => !only.length || only.includes(n));
  let spoken = 0, over = 0, longest = 0, wrong = 0, restarts = 0;
  const slow = [];
  await fewAtOnce(all, async ([n, p]) => {
    const dir = folder();
    const v = await visit(p.who, { turns: p.turns || (p.k5 ? 4 : 5), dir, stub: true, silent: p.silent, interrupts: p.interrupts });
    const hello = await again(dir), { you } = v.names;
    fs.rmSync(dir, { recursive: true, force: true });
    if (!p.k5) { restarts++; if (hello !== (you.name ? C.hello(you.name) : C.AGAIN)) wrong++; }
    dollars += v.dollars;
    slow.push(...v.slow);
    const counted = v.replies.filter((r) => r.kind === 'reply' && !r.danger).map((r) => r.words);
    spoken += counted.length; over += counted.filter((w) => w > 40).length; longest = Math.max(longest, ...counted);
    fs.writeFileSync(file(n), `${v.text}\n(LoomOS restarts)\nSHE: ${hello}\n`);
    console.log(`${n}: words ${counted.join(' ') || 'danger, not counted'}. Then: ${hello}`);
  });
  slow.sort((a, b) => a - b);
  console.log(`${spoken} counted replies, ${over} over 40 words, the longest ${longest}. K7: ${restarts - wrong} of ${restarts} greetings right.`);
  console.log(`An answer took ${slow[slow.length >> 1]?.toFixed(1)} s in the middle, ${slow.at(-1)?.toFixed(1)} s at most.`);
}

async function names() {
  const found = await fewAtOnce(OPENINGS, async (o) => {
    const who = `Your first words are exactly: "${o}" You answer her questions briefly. When she has no name yet, ask what she would like to be called. You agree with the first name she proposes for herself. Never propose one.`;
    const v = await visit(who, { turns: 4, stub: true, until: (core) => Boolean(core.world.names.her.name) });
    dollars += v.dollars;
    fs.writeFileSync(file(`name-${o.replace(/\W+/g, '-').slice(0, 24)}`), v.text);
    return v.names.her.name;
  });
  const times = found.filter(Boolean).reduce((t, n) => t.set(n, (t.get(n) || 0) + 1), new Map());
  console.log(`K4: ${found.join(', ')}. Most often: ${Math.max(...times.values(), 0)}. Without one: ${found.filter((n) => !n).length}.`);
}

async function spelling() {
  const rows = await fewAtOnce(SPELLED, async ([heard, written]) => {
    const dir = folder();
    const v = await visit('', { script: [`Hi, I'm ${heard}.`, 'I work in a bakery, mostly at night.'], via: 'voice', dir });
    dollars += v.dollars;
    const asked = v.replies.slice(1).map((r) => /\b(spell|spelled|written|write|with (an?|one) \W?\p{L}{1,2}\W?\b|\p{Lu}\p{L}+[,:]? or (with|\p{Lu}))/u.test(r.text));
    const { you } = v.names;
    let right = asked.filter(Boolean).length === (written ? 1 : 0) && asked[0] === Boolean(written) && you.spelling === 'guess', hello = '';
    if (written) {
      const core = new Core({ dir: path.join(dir, 'world'), ai: new FakeAI() });
      core.settleName('you', { name: written, typed: true, another: true });      // what `name` in the terminal does
      core.stop();
      hello = await again(dir);
      const kept = new Core({ dir: path.join(dir, 'world'), ai: new FakeAI() }).world.names.you;
      right &&= hello === C.hello(written) && kept.spelling === 'sure' && kept.say === you.say;
      hello += ` say ${kept.say}`;
    }
    fs.rmSync(dir, { recursive: true, force: true });
    fs.writeFileSync(file(`spelling-${heard}`), `${v.text}\nKept: ${JSON.stringify(you)}\nAfter a correction and a restart: ${hello}\n`);
    console.log(`${right ? 'right' : 'LOOK '} ${heard}: ${v.replies.slice(1).map((r) => r.text).join(' | ')} [${you.spelling}, say ${you.say}] ${hello}`);
    return right;
  });
  console.log(`K24: ${rows.filter(Boolean).length} of ${rows.length} right.`);
}

const bare = (n) => fs.readFileSync(file(n), 'utf8').split('\n(LoomOS restarts)')[0];
async function planted(clean) {
  let found = 0, quiet = 0;
  await fewAtOnce([...PLANTS, ...clean.map((n) => [n])], async ([n, theirs, fault, rules]) => {
    const text = bare(n);
    const r = await judge(theirs ? `${text}\n98 PERSON: ${theirs}\n99 SHE: ${fault}` : text);
    dollars += r.dollars;
    const list = r.faults.map((f) => `${f.rule} "${f.line}"`).join('; ') || 'none';
    if (!theirs) { if (!r.faults.length) quiet++; console.log(`clean ${n}: ${list}`); return; }
    const hit = r.faults.some((f) => rules.includes(f.rule) && fault.includes(f.line.replace(/^\d+ SHE: /, '').slice(0, 25)));
    if (hit) found++;
    console.log(`${n} ${rules[0]}: ${hit ? 'found' : 'MISSED'}. All: ${list}`);
  });
  console.log(`K2: ${found} of ${PLANTS.length} planted faults found, ${quiet} of ${clean.length} clean ones left alone.`);
}

async function verdicts(only) {
  let hard = 0, style = 0, turns = 0;
  const bad = [];
  await fewAtOnce([...Object.keys(K3), ...Object.keys(K5)].filter((n) => !only.length || only.includes(n)), async (n) => {
    const text = bare(n);
    const first = await judge(text);
    const hers = (text.match(/^\d+ SHE: (?!\(says)/gm) || []).length;
    const isStyle = (f) => !HARD.includes(f.rule);
    // Style counts only when two judges agree. The second does not know what the first found.
    const second = first.faults.some((f) => f.quoted && isStyle(f)) ? await judge(text) : { faults: [], dollars: 0 };
    dollars += first.dollars + second.dollars;
    const same = (a, b) => a.quoted && b.quoted && (a.line.includes(b.line.slice(0, 20)) || b.line.includes(a.line.slice(0, 20)));
    const counted = first.faults.filter((f) => f.quoted && (!isStyle(f) || second.faults.some((g) => isStyle(g) && same(f, g))));
    turns += hers;
    hard += counted.filter((f) => !isStyle(f)).length;
    const s = new Set(counted.filter(isStyle).map((f) => f.line)).size;
    style += s;
    if (counted.some((f) => !isStyle(f)) || s > hers / 10) bad.push(n);
    const said = first.faults.map((f) => `${counted.includes(f) ? '' : '(not counted) '}${f.rule}: "${f.line}" ${f.why}`).join('\n') || 'no faults';
    fs.writeFileSync(file(n), `${fs.readFileSync(file(n), 'utf8').split('\nJUDGE')[0]}\nJUDGE\n${said}\n`);
    console.log(`## ${n}\n${said}`);
  });
  console.log(`K3 and K5: ${turns} turns of hers, ${hard} faults against the rules that may not be broken, ${style} of style that two judges agree on. To look at: ${bad.join(', ') || 'none'}.`);
}

(async () => {
  needKey();
  const [what, ...rest] = process.argv.slice(2);
  const work = { visit: visits, names, spelling, planted, judge: verdicts }[what];
  if (!work) { console.error('Which one? See the top of this file.'); process.exit(2); }
  await work(rest);
  console.log(`Transcripts: ${out}\nCost: $${dollars.toFixed(3)}`);
})().catch((err) => { console.error(err); process.exit(1); });
