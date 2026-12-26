'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./help.js');
const FakeAI = require('./fake-ai.js');

// Plays both sides, and a model that always tries to keep the name as hers.
async function tries(t, said, name, agreed = said.at(-1)[1], you = null) {
  const { core } = await H.core(t);
  if (you) core.settleName('you', { name: you });
  for (const [who, text] of said) core.talk.keep(who, text, 'text');
  await require('../core/tools.js').run(core, 'settle_name', { who: 'her', name, say: name, spelling_confirmed: false, agreed, another_name: false });
  return core.world.names.her.name;
}

test('a name for her counts only when both said so (C14, Q16)', async (t) => {
  const no = [
    [[['you', 'Hi, Rosa.']], 'Rosa'],
    [[['you', 'Hi, Rosa. I count birds for a living.']], 'Rosa'],
    [[['you', 'Ruben here, how are you?']], 'Ruben'],
    [[['you', "I'm Rosa, who are you?"]], 'Rosa'],
    [[['you', 'Hallo, ik ben Lies. Wie ben jij?']], 'Lies'],
    [[['you', 'Rosa, what is your name?']], 'Rosa', 'your name', 'Rosa'],
    [[['you', 'I like the sea'], ['her', 'Then perhaps Maren?']], 'Maren', 'I like the sea'],   // before she said it
    [[['her', 'Perhaps Maren?'], ['you', 'Hm.']], 'Maren', 'Yes, lovely'],                       // words they never said
    [[['her', 'Perhaps Maren?'], ['you', 'Nice.']], 'Tove'],                                     // another name
    [[['her', 'Perhaps Maren?'], ['you', 'Nice.']], 'Maren', ''],
  ];
  for (const [said, name, agreed, you] of no) assert.equal(await tries(t, said, name, agreed, you), null, JSON.stringify(said));
  const yes = [
    [[['her', 'Perhaps Maren?'], ['you', 'Nice.']], 'Maren'],
    [[['her', 'Perhaps Tamzin, from what you said.'], ['you', 'Yes, that fits']], 'Tamsin', 'that fits'],
    [[['you', "I'll call you Toaster."]], 'Toaster'],
    [[['you', 'Hi, Rosa.'], ['her', 'Is Rosa you, or meant for me?'], ['you', 'For you, silly']], 'Rosa'],
    [[['you', 'Ik noem je Pit.']], 'Pit'],
  ];
  for (const [said, name, agreed] of yes) assert.equal(await tries(t, said, name, agreed), name, JSON.stringify(said));
});
