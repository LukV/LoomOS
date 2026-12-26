'use strict';
// Does one step of moving or forgetting in a process of its own, so that a test can kill it at any moment.
//   node move.js pack|unpack|forget DIR FILE     prints "go" when the work starts, and "done" when it said it was done
const { World } = require('../core/world.js');
const { Apps } = require('../core/apps.js');
const pack = require('../core/pack.js');
const know = require('../core/know.js');

const [, , what, dir, file] = process.argv;
const say = (s) => require('node:fs').writeSync(1, `${s}\n`);
(async () => {
  if (what === 'forget') {
    const w = new World(dir), a = new Apps(w);
    say('go');
    for (const id of ['you.name', 'apps/reading/data', 'apps/breathing', 'apps/reading/asked/2']) { know.forget(w, a, id); say(id); }
  } else {
    say('go');
    await pack[what]({ dir, file, passphrase: 'a long enough one', work: 4 });
  }
  say('done');
})();
