'use strict';
// A screen without Electron: it answers `check` with the log of a breathing app that only exists as numbers.
//   breathing({ steps, in, out, hold, faults... }) -> a report as src/app/check.js gives it
const STEP = 100;

exports.breathing = ({ steps, in: rise = 4, out = 6, hold = 0, low = 0.2, high = 0.7, words = ['Breathe in', 'Breathe out'],
  deaf = false, anew = false, endless = false, quits = Infinity, shrinks = 0, done = Infinity, problems = [], ended = null, data = null, extra = [] }) => {
  const log = [...extra];
  let now = 0, breath = 0, state = '', said = '', over = false;
  const size = () => {                      // where the light should be, `breath` ms into the app's own time
    let t = breath, f = 1;
    for (let whole = (rise + hold + out) * 1000; t >= whole * f;) { t -= whole * f; f = Math.max(0.2, f - shrinks); }
    const [a, h, b] = [rise * 1000 * f, hold * 1000 * f, out * 1000 * f];
    return t < a ? [low + (high - low) * t / a, 0] : t < a + h ? [high, 0] : [high - (high - low) * (t - a - h) / b, 1];
  };
  for (const [step, ms] of steps) {
    log.push([now, 'loomos', step]);
    if (step === 'resume' && anew) breath -= breath % ((rise + hold + out) * 1000);
    state = step;
    for (let t = 0; t < ms; t += STEP, now += STEP) {
      const goes = state === 'start' || state === 'resume' || (state === 'pause' && deaf) || (state === 'stop' && endless);
      if (!goes || over || breath > quits) continue;
      if (breath >= done) { log.push([now, 'done', {}]); over = true; continue; }
      const [s, part] = size();
      if (words[part] !== said) log.push([now, 'text', said = words[part]]);
      log.push([now, 'thread.shape', { form: 'circle', size: s, warmth: 0.5, seconds: STEP / 1000 }, ...(state === 'pause' ? ['The app is paused.'] : state === 'stop' ? ['The app is not running.'] : [])]);
      breath += STEP;
    }
  }

  log.push([now, 'loomos', 'end']);
  return { log, problems, ended, data };
};

// `behaves(page, n)` says how the page of the n-th check behaves: what breathing() takes, a whole report, or null for no answer.
exports.answerChecks = (client, behaves = () => ({})) => {
  client.checks = [];
  client.on('check', (page) => {
    client.checks.push(page);
    const how = behaves(page, client.checks.length);
    if (how) client.ask('check.done', { check: page.check, report: how.log ? how : exports.breathing({ data: page.data, ...how, steps: page.steps }) }).catch(() => {});
  });
  return client.ask('check.ready');
};
