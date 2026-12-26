'use strict';
// Saves without end, and says what is settled right after. The test kills it.
const { World } = require('../core/world.js');
const { Apps } = require('../core/apps.js');
const { page } = require('./fake-ai.js');

const tell = (m) => new Promise((ok) => process.send(m, ok));
(async () => {
  const w = new World(process.argv[2]), a = new Apps(w);
  await tell({});
  const made = (n) => ({ name: 'Breathing', html: page(n), needs: ['thread'], checked: 'passed' });
  for (let n = 1; ; n++) {
    w.settleName('you', { name: `N${n}`, typed: true });
    await tell({ name: n });
    if (n === 1) a.create(made(1), 'words'); else a.change('breathing', made(n), { asked: 'again' });
    await tell({ versions: n, apps: 1 });
    a.setData('breathing', { n });
    a.flush();
    await tell({ data: n });
  }
})();
