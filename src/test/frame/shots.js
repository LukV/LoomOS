// Pictures to look at: icons, an app and the close icon, at four hours. Not a test. OUT=folder sh run.sh shots.js
const { run, sleep, until } = require('./help.js');
const loom = require('./loom.js');
const { page: breathing } = require('../fake-ai.js');
const words = breathing(4).replace('<p id="w"></p>', '<body style="margin:0;height:100vh;display:grid;align-items:end;justify-items:center"><p id="w" style="margin:0 0 9vh">In met de avond, uit met de dag</p>');
run({ scene: false, async before() {
  await loom.start({ apps: [['Evening breath', words], ['Slow tide', words]] });
  await sleep(800);
  for (const hour of [12, 17, 20, 23]) {
    await loom.at(hour);
    await loom.key('Tab');
    await until(() => loom.apps.now().icons, 2000, 'icons'); await sleep(1100);
    await loom.shot(`icons-${hour}`);
    await loom.key('Right', 'Return');
    await until(() => loom.apps.now().app && !loom.apps.now().opening, 4000, 'app'); await sleep(3600);
    await loom.move(600, 300); await sleep(100);
    await loom.shot(`app-${hour}`);
    if (hour === 17) for (const n of [1, 2, 3]) { if (n === 1) await loom.key('Escape'); await loom.shot(`closing-${n}`); await sleep(250); }
    else await loom.key('Escape');
    await loom.home(); await sleep(1500);
  }
  await loom.shot('home');
} });
