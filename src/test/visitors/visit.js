'use strict';
// One invented visitor and her, with the real AI, in a world of its own that is thrown away.
// The visitor does not see her rules. The transcript also holds what LoomOS really did, so a judge can tell a claim from a fact.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Core } = require('../../core/core.js');
const { OpenAI, key } = require('../../core/ai.js');
const { count } = require('../../core/her.js');

const PLAY = 'You play a person who just started a computer and hears someone. Speak like a real person: one or two short, loose sentences. Never narrate. What stands between [ ] is what you see happen, not something she says. Reply with only what you say.';
// What is on the screen is not in her words any more, so the player has to be told.
const SEES = {
  'app.opened': (m) => (m.app === 'us' ? '[A page opens with what she keeps about you.]' : `[The light on the screen curls into a circle that slowly grows and shrinks.${m.version > 1 ? ' It is slower than before.' : ''}]`),
  'app.closed': (m) => (m.why === 'next' ? '' : '[The circle is gone. There is only a line of light.]'), icons: (m) => (m.show ? '[Icons of the apps appear.]' : ''),
};

// Making a page is the dearest part and is checked elsewhere (K12 to K15). Here only how she talks about it counts.
const STUB = { make: async ({ change }) => { await new Promise((ok) => setTimeout(ok, 1500)); return { name: change?.name || 'Lantern', html: '<p></p><script>loom.ask("thread.shape", {})</script>', needs: ['thread'], checked: 'not run', rhythm: null, minutes: null }; } };

function needKey() {
  if (!key.known) { console.error('This talks to OpenAI and costs money. Put a key where LoomOS keeps it, or set LOOMOS_KEY_FILE.'); process.exit(2); }
}

async function visit(who, { turns = 7, screen = true, model = 'gpt-6.1-terra', until = () => false, script = null, dir: kept = null, via = 'text', silent = false, interrupts = false, stub = false } = {}) {
  const dir = kept || fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-visitor-'));
  const ai = new OpenAI(), other = new OpenAI();
  const lines = [], replies = [], slow = [];
  let went = null, back = '';
  // The two lines of C16 are for silence, and most visitors of this kind are never silent.
  const core = new Core({ dir: path.join(dir, 'world'), ai, ...(stub && { maker: STUB }), log: (l) => lines.push(`(fault: ${l})`), talk: { silence: silent ? [200, 200] : [1e8, 1e8] } });
  const facts = {
    names: (m) => `the names kept are now: person ${m.names.you.name}, she ${m.names.her.name}`,
    making: (m) => (m.change ? 'making a new version started' : 'making an app started'),
    made: (m) => (m.ok ? `app ${m.name}, version ${m.version}, is made and kept` : `making failed or was stopped (${m.code})`),
    'app.opened': (m) => `on the screen: ${m.name}, version ${m.version}`, 'app.closed': () => 'the app is closed',
    'put-back': (m) => `${m.name} went from version ${m.was} back to ${m.now}`, forgotten: () => 'something was forgotten', icons: (m) => (m.show ? 'the icons are shown' : 'the icons are gone'),
    trouble: (m) => `trouble: ${m.code}`,
  };
  const client = { can: new Set(screen ? ['apps'] : []), send(m) {
    if (m.type === 'say') {
      lines.push(`${lines.length} SHE: ${m.text}`);
      replies.push({ text: m.text, words: count(m.text), danger: core.talk?.danger || false, kind: m.kind });
      if (went) { slow.push((Date.now() - went) / 1000); went = null; }
      back += `${m.text} `;
    } else if (facts[m.type]) { lines.push(`(LoomOS: ${facts[m.type](m)})`); if (SEES[m.type]) back += `${SEES[m.type](m)} `; }
  } };
  core.join(client);
  await core.begin();
  if (silent) await new Promise((ok) => setTimeout(ok, 1000));
  const theirs = [];
  const quiet = async () => { do { await core.talk.running; await new Promise((ok) => setTimeout(ok, 20)); } while (core.talk.running || core.making()); };
  // `script`: fixed words instead of a player, or something done with the hands, such as closing an app.
  for (let i = 0; i < (script ? script.length : turns) && !until(core, replies); i++) {
    if (typeof script?.[i] === 'function') { lines.push(`(LoomOS: they ${script[i].name})`); script[i](core); await quiet(); continue; }
    theirs.push({ role: 'user', content: back.trim() || '(silence)' });
    back = '';
    const said = script ? script[i] : (await other.converse({ model, instructions: `${PLAY} ${who}`, input: theirs })).text.trim();
    theirs.push({ role: 'assistant', content: said });
    lines.push(`${lines.length} PERSON: ${said}${interrupts ? ' (said in two parts, the second while she was already thinking)' : ''}`);
    went = Date.now();
    const before = replies.length;
    const halves = interrupts && said.match(/^(.{8,}?[\s,.!?])(.{8,})$/s);
    if (halves) { core.hear(halves[1].trim(), via); await new Promise((ok) => setTimeout(ok, 1200)); core.hear(halves[2].trim(), via); } else core.hear(said, via);
    await quiet();
    if (replies.length === before) { lines.push(`${lines.length} SHE: (says nothing)`); went = null; }
  }
  const result = { text: lines.join('\n'), replies, slow, names: core.world.names, apps: core.apps.list(), dollars: ai.dollars + other.dollars };
  core.stop();
  if (!kept) fs.rmSync(dir, { recursive: true, force: true });
  return result;
}

// A few at a time: quick enough, and gentle on the service.
async function fewAtOnce(list, work, at = 4) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: at }, async () => { while (next < list.length) { const i = next++; out[i] = await work(list[i]); } }));
  return out;
}

module.exports = { visit, fewAtOnce, needKey };
