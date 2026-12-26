#!/usr/bin/env node
'use strict';
// The scene with an app, with fixed words, to read how she talks once something is on the screen. Costs a few cents.
//   node test/visitors/scene.js
const { visit, needKey } = require('./visit.js');

const close = { 'closed it with the icon': (core) => core.closeApp() }['closed it with the icon'];
const plus = { 'touched the plus': (core) => core.plus() }['touched the plus'];
const SCENES = [
  ["I'm Noor.", 'I would like to call you Fenna.', "I've been rushing all day.", 'Yes, please make that.', "It's too fast for me.", 'Put it back.', close, 'Yes, keep it.', 'Show me my apps.', plus, 'What do you know about me?'],
  ['Hoi, ik ben Joris.', 'Ik slaap de laatste tijd zo slecht.', 'Ja, doe maar.', 'Mooi. Doe het maar weer dicht.', 'Nee, liever niet.', 'Ja, zeker.', 'Toon mijn apps eens.'],
];
(async () => {
  needKey();
  let dollars = 0;
  for (const script of SCENES) { const v = await visit('', { script }); dollars += v.dollars; console.log(`${v.text}\nApps: ${v.apps.map((a) => a.name).join(', ') || 'none'}\n`); }
  console.log(`Cost: $${dollars.toFixed(3)}`);
})().catch((err) => { console.error(err.code || err); process.exit(1); });
