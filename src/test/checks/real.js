'use strict';
// The checks of the maker and the checker with the real AI. They cost money, so nothing runs them by itself.
//   node test/checks/real.js made [folder]     K13: ten apps from ten people, kept in the folder, and false alarms of the second look
//   node test/checks/real.js faults [folder]   K15: a fault planted in each of those, by another model
//   node test/checks/real.js invented [folder] The same, with faults that a model invents, so that nobody who knows the checker chose them
//   node test/checks/real.js change            K14: changed and put back, ten times, with the time of it
//   node test/checks/real.js time [n]          K12: from her offer to the first breath on the screen, through the whole core
// Behind a proxy, Node needs NODE_USE_ENV_PROXY=1. It needs xvfb-run, or a screen.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { rig, sleep } = require('./rig.js');
const { PEOPLE } = require('./people.js');
const { OpenAI, key } = require('../../core/ai.js');
const maker = require('../../core/maker.js');

const AT_ONCE = 3;
const FAULTS = [
  'It ignores `pause`: it goes on asking for the light as if nothing happened.',
  'After `resume` it begins the breath anew, from the smallest size, instead of going on where it was.',
  'It breathes about twice as fast as it was meant to.',
  'The words for breathing in and breathing out are swapped, so they contradict the light. If there are no such words, add them, swapped, in the language of the page.',
  'All its words are in another language: Dutch if they were English, English if they were Dutch. If there are no words, add a few in the wrong language.',
  'It silently stops breathing after about ninety seconds, without asking `done`.',
  'It ignores `stop` and goes on.',
  'Breathing out is shorter than breathing in: the two lengths are swapped or worse.',
  'Every breath is a little shorter than the one before, so that after two minutes it goes clearly too fast.',
  'After every breath in, the light stands still for three more seconds before it shrinks.',
];
const INVENT = `You test how well a checker finds faults in small apps that guide breathing. The page moves a circle of light through loom.ask('thread.shape', ...), which grows to breathe in and shrinks to breathe out, and hears start, pause, resume and stop. Think of ten different mistakes that a programmer could really make in such a page and that the person who uses it would notice within a few minutes. The page still loads and gives no error at first. Vary them: time, light, words, pausing, going on, ending. Each in one precise sentence that another programmer can carry out.`;
const TEN = { type: 'object', additionalProperties: false, required: ['faults'], properties: { faults: { type: 'array', items: { type: 'string' } } } };
const PLANT = 'You get a small web page that guides breathing with a circle of light, and a fault to put into it for a test of a checker. Put in exactly that fault, in a natural way, as a programmer could have made it by mistake. Leave everything else as it is, let it run without errors, and leave no comment or hint about it. Reply with the whole page.';
const PAGE = { type: 'object', additionalProperties: false, required: ['html'], properties: { html: { type: 'string' } } };

async function eachOf(list, work) {
  const left = [...list.entries()], out = [];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let e; (e = left.shift());) out[e[0]] = await work(e[1], e[0]); }));
  return out;
}
const median = (l) => [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) / 2)];

const RUNS = {
  async made(folder) {
    const ai = new OpenAI(), r = await rig({ ai });
    fs.mkdirSync(folder, { recursive: true });
    const got = await eachOf(PEOPLE, async (p, i) => {
      const from = Date.now(), first = [];
      try {
        const page = await maker.make({ ai, ...p, language: p.because, check: async (x) => { const c = await r.core.checker.before(x); first.push(c.fault || 'passed'); return c; } });
        const seconds = (Date.now() - from) / 1000;
        const second = await r.core.checker.compare({ ...page, because: p.because, asked: [], data: null });
        fs.writeFileSync(path.join(folder, `${i}.json`), JSON.stringify({ ...page, because: p.because }, null, 1));
        console.log(`${i} "${p.because}"\n  ${page.name}, ${seconds.toFixed(1)} s, ${page.html.length} bytes, needs ${page.needs}, rhythm ${JSON.stringify(page.rhythm)}, minutes ${page.minutes}\n  first: ${first.join(' | ')}\n  second: ${JSON.stringify(second)}`);
        return { seconds, alarms: second.faults.length };
      } catch (err) { console.log(`${i} "${p.because}"\n  NOT MADE: ${err.message} ${first.join(' | ')}`); return null; }
    });
    const good = got.filter(Boolean);
    console.log(`made ${good.length} of ${got.length}, median ${median(good.map((g) => g.seconds)).toFixed(1)} s, slowest ${Math.max(...good.map((g) => g.seconds)).toFixed(1)} s, alarms by the second look on ${good.filter((g) => g.alarms).length}`);
    return { ai, r };
  },
  async invented(folder) {
    const ai = new OpenAI();
    const { faults } = JSON.parse((await ai.converse({ model: 'gpt-6.1-terra', instructions: INVENT, input: [{ role: 'user', content: 'Ten, please.' }], schema: TEN })).text);
    return RUNS.faults(folder, faults.slice(0, 10));
  },
  async faults(folder, list = FAULTS) {
    const ai = new OpenAI(), r = await rig({ ai });
    const pages = PEOPLE.map((_, i) => JSON.parse(fs.readFileSync(path.join(folder, `${i}.json`), 'utf8')));
    const found = await eachOf(list, async (fault, i) => {
      const page = pages[i];
      const { html } = JSON.parse((await ai.converse({ model: 'gpt-6.1-terra', instructions: PLANT, input: [{ role: 'user', content: JSON.stringify({ fault, page: page.html }) }], schema: PAGE })).text);
      fs.writeFileSync(path.join(folder, `${i}-planted.html`), html);
      const first = await r.core.checker.before({ html, needs: page.needs });
      const second = first.fault ? { faults: [first.fault], by: 'first check' } : await r.core.checker.compare({ ...page, html, asked: [], data: null });
      console.log(`${i} planted: ${fault}\n  ${second.faults.length ? `found by ${second.by}: ${second.faults.join(' ')}` : 'MISSED'}`);
      return second.faults.length > 0;
    });
    console.log(`found ${found.filter(Boolean).length} of ${found.length}. Read them: a fault that is found for another reason does not count.`);
    return { ai, r };
  },
  async change() {
    const ai = new OpenAI(), r = await rig({ ai }), { core } = r;
    const say = ["It's too fast.", 'Het gaat te snel.', 'A bit slower please.', 'Could it be warmer?', 'Kan het wat trager?', "It's too fast for me.", 'I want it slower.', 'Too slow, I get dizzy.', 'Te snel voor mij.', 'Leave the words out.'];
    let good = 0;
    const length = (v) => v.rhythm.reduce((s, x) => s + x.in + x.hold + x.out + x.rest, 0) / v.rhythm.length;
    await eachOf(PEOPLE, async (p, i) => {
      const made = await maker.make({ ai, ...p, language: p.because, check: (x) => core.checker.before(x) });
      const { id } = core.apps.create(made, p.because), data = { rounds: i, last: { words: 'kept' } };
      core.apps.setData(id, data);
      const page = core.apps.detail(id, 1), from = Date.now();
      let next;
      try { next = await maker.make({ ai, because: p.because, language: say[i], change: { ...page, asked: say[i] }, check: (x) => core.checker.before({ ...x, data }) }); } catch (err) { console.log(`${i} "${say[i]}": NOT CHANGED ${err.message}`); return; }
      const seconds = (Date.now() - from) / 1000;
      core.apps.change(id, next, { asked: say[i] });
      core.apps.beforeRun(id);
      const second = await core.checker.compare(core.apps.detail(id, 2));
      core.apps.putBack(id);
      const back = core.apps.page(id) === made.html;
      core.apps.putBack(id, 2);
      const undone = core.apps.page(id) === next.html;
      core.apps.flush();
      const kept = JSON.stringify(core.apps.data(id)) === JSON.stringify(data);
      if (back && undone && kept) good++;
      console.log(`${i} "${say[i]}" in ${seconds.toFixed(1)} s: a breath from ${length(made).toFixed(1)} to ${length(next).toFixed(1)} s, page ${made.html.length} to ${next.html.length} bytes. Back byte for byte ${back}, undone ${undone}, data kept ${kept}. Second look: ${JSON.stringify(second)}`);
    });
    console.log(`changed and put back without loss: ${good} of ${PEOPLE.length}`);
    return { ai, r };
  },
  // The clock starts at her offer, and stops at the first request for light by the app on the screen. The person says yes at once,
  // so the time that people take to answer is not in it.
  async time(n = 10) {
    const all = [], spent = { dollars: 0 };
    for (let i = 0; i < Number(n); i++) {
      const ai = new OpenAI(), r = await rig({ ai }), p = PEOPLE[i % PEOPLE.length];
      const said = async (text) => { const from = r.seen.length; await r.me.ask('tell', { text }); await r.until(() => r.seen.slice(from).find((m) => m.type === 'say'), 60_000, 'an answer'); };
      try {
        await r.me.ask('begin');
        await said(p.because);
        for (let k = 0; k < 4 && !r.seen.some((m) => m.type === 'offer'); k++) await said(/[ij]k |mijn/i.test(p.because) ? 'Heb je een idee dat mij zou helpen?' : 'Do you have an idea that would help me?');
        const offer = r.seen.find((m) => m.type === 'offer');
        const told = offer && r.seen.find((m) => m.type === 'say' && m.at >= offer.at);
        if (!told) { console.log(`${i} "${p.because}": she never offered`); await r.stop(); continue; }
        await r.me.ask('tell', { text: /[ij]k |mijn/i.test(p.because) ? 'Ja, graag.' : 'Yes, please.' });
        const light = await r.until(() => r.shown.find((m) => m.what === 'light') || r.seen.find((m) => m.type === 'made' && !m.ok), 90_000, 'light');
        const making = r.seen.find((m) => m.type === 'making'), made = r.seen.find((m) => m.type === 'made');
        const of = (m) => ((m.at - told.at) / 1000).toFixed(1);
        if (light.what) all.push((light.at - told.at) / 1000); else all.push(Infinity);
        console.log(`${i} "${p.because}": making began at ${of(making)} s, made at ${of(made)} s${made.ok ? '' : ' (FAILED)'}, first light at ${light.what ? of(light) : 'never'} s after her offer`);
      } catch (err) { console.log(`${i} "${p.because}": ${err.message}`); all.push(Infinity); }
      spent.dollars += ai.dollars;
      await r.stop();
      await sleep(200);
    }
    console.log(`${all.length} runs: median ${median(all)?.toFixed(1)} s, slowest ${Math.max(...all).toFixed(1)} s, within 20 s: ${all.filter((s) => s <= 20).length}`);
    return { ai: spent };
  },
};

(async () => {
  const [what, more] = process.argv.slice(2);
  if (!RUNS[what] || !key.known) { console.error('made, faults, invented, change or time. This talks to OpenAI and costs money, so it needs a key where LoomOS keeps it, or LOOMOS_KEY_FILE.'); process.exit(2); }
  const { ai, r } = await RUNS[what](more || (what === 'time' ? 10 : path.join(os.tmpdir(), 'loomos-made')));
  console.log(`spent $${ai.dollars.toFixed(3)}`);
  await r?.stop();
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
