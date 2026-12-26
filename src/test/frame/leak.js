'use strict';
// Opens and closes an app many times and looks at what the main process and the network process keep of it.
const { app } = require('electron');
const assert = require('node:assert/strict');
const { test, run, launch, page, sleep } = require('./help.js');

test('opening and closing apps keeps nothing', async () => {
  // What belongs to a process alone, in KB, after the memory that may go has gone.
  const kept = async () => {
    await sleep(1500);
    const of = (type) => app.getAppMetrics().filter((m) => m.type === type).reduce((sum, m) => sum + m.memory.workingSetSize, 0);
    return { main: of('Browser'), network: of('Utility') };
  };
  const times = async (n) => { for (let i = 0; i < n; i++) { const { frame } = launch('again', page(`await loom.ask('data.set', { i: ${i} });`)); await frame.ready; frame.start(); await sleep(20); frame.close(); await sleep(20); } };
  const N = Number(process.env.TIMES) || 60;
  await times(40);                  // what is made once
  const before = await kept(); await times(N); const after = await kept();
  const each = (after.main + after.network - before.main - before.network) / N;
  assert.ok(each < 150, `${Math.round(each)} KB for each app that was opened. ${JSON.stringify({ before, after })}`);
  return { note: `${Math.round(each)} KB each` };
});

run();
