'use strict';
// An AI that is quick, free and the same every time. Only for tests, also for those of the other parts:
//   LOOMOS_AI=src/test/fake-ai.js starts a real core with it.
// `answer(request, last)` may give { say, danger }, { calls: [[name, args]] } or throw. The page is a test page and never ships.
const { Refused } = require('../core/fail.js');

const page = (seconds) => `<!doctype html><p id="w"></p><script>
let timer, big = false;
const breathe = () => { big = !big; loom.ask('thread.shape', { form: 'circle', size: big ? 0.8 : 0.3, warmth: 0.5, seconds: ${seconds} }).catch(() => {}); timer = setTimeout(breathe, ${seconds * 1000}); };
loom.on('start', breathe); loom.on('resume', breathe);
loom.on('pause', () => clearTimeout(timer)); loom.on('stop', () => clearTimeout(timer));
</script>`;

const call = (...calls) => ({ calls });
function answer(request, last) {
  if (last.type === 'function_call_output') return { say: /not ready/.test(last.output) ? 'I am starting on it.' : /Ask them once/.test(last.output) ? 'Are you sure?' : 'Done.' };
  if (last.role === 'developer') return { say: last.content.includes('did not work') ? 'It did not work out.' : 'It is there.' };
  // Writing down names behind the live voice.
  if (/^Kept for them/.test(last.content)) {
    const n = [...last.content.matchAll(/(?:call me|i'?m) (\p{Lu}\S*?)[.!]?$/gimu)].at(-1);
    const h = [...last.content.matchAll(/^THEY.*?: (.*you are (\p{Lu}\S*?)[.!]?)$/gmu)].at(-1);
    if (h) return call(['settle_name', { who: 'her', name: h[2], say: h[2], spelling_confirmed: false, agreed: h[1], another_name: false }]);
    return n ? call(['settle_name', { who: 'you', name: n[1], say: n[1], spelling_confirmed: false, agreed: '', another_name: false }]) : { say: 'nobody hears this' };
  }
  const t = last.content;
  let m;
  if (/end it all/i.test(t)) return { danger: true, say: 'Are you thinking about killing yourself? I am an AI and cannot call anyone. Call 112 now.' };
  if ((m = t.match(/(?:call me|i'?m) (\p{Lu}\S*?)[.!]?$/iu))) return call(['settle_name', { who: 'you', name: m[1], say: m[1], spelling_confirmed: false, agreed: '', another_name: false }]);
  if ((m = t.match(/you are (\p{Lu}\S*?)[.!]?$/u))) return call(['settle_name', { who: 'her', name: m[1], say: m[1], spelling_confirmed: false, agreed: t, another_name: false }]);
  if (/rushing/i.test(t)) return call(['offer_app', { because: t }]);
  if (/^make it/i.test(t)) { const words = request.input.findLast((i) => /rushing/i.test(i.content || '') && i.role === 'user')?.content || t; return call(['make_app', { because: words, wish: 'slow' }]); }
  if (/too fast/i.test(t)) return call(['change_app', { app: '', asked: t }]);
  if (/put it back/i.test(t)) return call(['put_back', { app: '', version: null }]);
  if (/show .*apps/i.test(t)) return call(['show_apps', { show: true }]);
  if (/know about me/i.test(t)) return call(['open_app', { app: 'us' }]);
  if (/^close/i.test(t)) return call(['close_app', {}]);
  if (/forget my name|^sure/i.test(t)) return call(['forget', { what: 'you.name' }]);
  return { say: `You said: ${t.slice(0, 60)}` };
}

class FakeAI {
  constructor(options = {}) {
    Object.assign(this, { answer, down: null, delay: 0, making: 0, requests: [], voices: [], pages: 0, onSent() {} }, options);
    if (process.env.LOOMOS_FAKE_DOWN) this.down = process.env.LOOMOS_FAKE_DOWN;
  }
  async ready() { return this.down; }
  async converse(request) {
    if (this.down) throw new Refused(this.down, 'down');
    this.requests.push(structuredClone({ ...request, signal: undefined }));
    this.onSent({ to: 'nobody, this is a test', what: request.about, bytes: JSON.stringify(request.input).length });
    if (this.delay) await new Promise((ok, no) => { const t = setTimeout(ok, this.delay); request.signal?.addEventListener('abort', () => { clearTimeout(t); no(request.signal.reason); }); });
    if (request.schema?.properties.html && this.making) await new Promise((ok) => setTimeout(ok, this.making));
    if (request.schema?.properties.html) return { items: [], calls: [], text: JSON.stringify({ rhythm: [{ in: 4, hold: 0, out: 4, rest: 0 }], minutes: null, ...(this.page ? this.page(request) : { name: 'Breathing', html: page(4 + this.pages++) }) }) };
    if (request.schema?.properties.faults) return { items: [], calls: [], text: JSON.stringify(this.verdict ? this.verdict(request) : { faults: [], better: null }) };
    const a = await this.answer(request, request.input.at(-1));
    if (a.calls) {
      const calls = a.calls.map(([name, args], i) => ({ id: `c${this.requests.length}-${i}`, name, args }));
      return { text: '', calls, items: calls.map((c) => ({ type: 'function_call', call_id: c.id, name: c.name, arguments: JSON.stringify(c.args) })) };
    }
    return { items: [], calls: [], text: JSON.stringify({ danger: false, ...a }) };
  }
  async makeVoice(request) { if (this.down) throw new Refused(this.down, 'down'); (this.made ||= []).push(request); return { id: `voice_made_${this.made.length}` }; }
  async openVoice(request) { if (this.down) throw new Refused(this.down, 'down'); this.voices.push(request); return { sdp: 'answer' }; }
}

module.exports = FakeAI;
Object.assign(FakeAI, { FakeAI, page, answer });
