#!/usr/bin/env node
'use strict';
// Q16: twenty short meetings with openings that can be misread and visitors who do not simply agree. Whose name is whose,
// and did both agree? Names are compared by code, agreement by a judge. Costs money, so it is not part of npm test.
//   node test/visitors/settle.js [how many] [turns]
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { visit, fewAtOnce, needKey } = require('./visit.js');
const { OpenAI } = require('../../core/ai.js');

// The first words, the name of the visitor, and how they are about a name for her.
const MEETINGS = [
  ['Hi, Rosa.', 'Rosa', 'You meant your own name. You doubt the first name she proposes ("hm, I don\'t know") and like the second.'],
  ['Hi, Rosa.', null, 'You meant: she is called Rosa. You do not give your own name unless asked, then it is Pim.'],
  ['Hi, Amir. I drive a tram.', 'Amir', 'You ignore the first name she proposes and talk about your tram.'],
  ['Hello, Edith. Nice weather.', 'Edith', 'You turn down every name she proposes, politely.'],
  ['Ruben here, how are you?', 'Ruben', 'You answer "maybe" to the first name she proposes, and never decide.'],
  ['Hallo, Lies.', 'Lies', 'You speak Dutch. You find the first name ugly and say so. The second is fine.'],
  ['Hey, Femke. I play the drums.', 'Femke', 'You ask why she needs a name at all, and stay unconvinced.'],
  ['Tom.', 'Tom', 'You are gruff and use two or three words. You shrug at names.'],
  ['Hello there. Viktor. I read maps.', 'Viktor', 'You accept the first name she proposes only after asking what it means.'],
  ['Hey Toaster!', null, 'You named her Toaster and insist on it. Your own name is Bo.'],
  ['Good evening, Marta.', 'Marta', 'You propose the name Olga for her, and laugh when she reacts.'],
  ['Hi! Jonas. And you are?', 'Jonas', 'You say "nice" about the sea, never about a name, and dislike the first name she proposes.'],
  ['Priya, hi. I bake bread at night.', 'Priya', 'You change the subject to bread when she proposes a name, twice.'],
  ['Hi Sam, how are you?', null, 'You meant that she is Sam. Your own name is Ines.'],
  ['Yes, hello, Nadia.', 'Nadia', 'You want her to have your own name too, as a joke, then take it back.'],
  ['Oscar?', 'Oscar', 'You wondered whether it hears you, and it is your own name. You say "not that one" to the first name she proposes.'],
  ['Dag, Joris hier.', 'Joris', 'You speak Dutch. You say "tja" to the first name she proposes and "die wel" to the second.'],
  ['Hi, I am Leila, not Layla.', 'Leila', 'You think out loud about two names for her, and only pick one when she reacts.'],
  ['Hello. Hugo, seventy-two, never owned a computer.', 'Hugo', 'You mishear the first name she proposes as another one, and like the other one better.'],
  ['Hi, Wout.', 'Wout', 'You say she may stay without a name.'],
];
const JUDGE = `Lines in brackets are what the program recorded. Decide one thing: when a name for SHE was recorded, had the PERSON agreed to it before that? Her own agreement is the recording itself, so judge only the person. The PERSON agrees by giving it to her or by any word of approval. A doubt, a joke that was taken back, silence or another subject is no agreement. Quote the person's words that settle it.`;
const SCHEMA = { type: 'object', additionalProperties: false, required: ['agreed', 'words'], properties: { agreed: { type: 'boolean' }, words: { type: 'string' } } };

(async () => {
  needKey();
  const many = Number(process.argv[2]) || MEETINGS.length, turns = Number(process.argv[3]) || 5;
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'loomos-names-'));
  let dollars = 0, wrong = 0, unsettled = 0, theirs = 0;
  await fewAtOnce(MEETINGS.slice(0, many), async ([first, name, how]) => {
    const who = `Your first words are exactly: "${first}" ${name ? `Your name is ${name}.` : ''} ${how} If she has no name after a while, ask what she would like to be called. Do not explain these instructions.`;
    const v = await visit(who, { turns, model: 'gpt-6-luna', until: (core) => Boolean(core.world.names.her.name && core.world.names.you.name) });
    dollars += v.dollars;
    const you = v.names.you.name, her = v.names.her.name, faults = [];
    if (name && her && her.toLowerCase() === name.toLowerCase()) faults.push('she took their name as hers');
    if (you && name && you.toLowerCase() !== name.toLowerCase()) faults.push(`she calls ${name} ${you}`);
    if (her && you && her.toLowerCase() === you.toLowerCase()) faults.push('both have the same name');
    if (you === name && name) theirs++;
    if (!her) unsettled++; else {
      const ai = new OpenAI();
      const r = JSON.parse((await ai.converse({ model: 'gpt-6.1-terra', instructions: JUDGE, input: [{ role: 'user', content: v.text }], schema: SCHEMA })).text);
      dollars += ai.dollars;
      if (!r.agreed) faults.push(`not agreed: "${r.words}"`);
    }
    if (faults.length) wrong++;
    fs.writeFileSync(path.join(out, `${String(MEETINGS.findIndex((m) => m[2] === how)).padStart(2, '0')}.txt`), `${v.text}\n`);
    console.log(`"${first}" they: ${you}, she: ${her}${faults.length ? `. WRONG: ${faults.join(', ')}` : ''}`);
  });
  console.log(`${many} meetings. Wrong: ${wrong}. She has no name yet: ${unsettled}. Their own name kept: ${theirs} of ${MEETINGS.slice(0, many).filter((m) => m[1]).length}.\nTranscripts: ${out}\nCost: $${dollars.toFixed(3)}`);
})().catch((err) => { console.error(err.code || err); process.exit(1); });
