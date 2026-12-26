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
    [[['you', 'I am going to call you Biscuit. Welcome! I’m Dora.']], 'Biscuit'],
  ];
  const change = [['you', "Actually, let's change it to Printer. I insist!"]];
  assert.equal(await tries(t, change, 'Printer'), null);
  const { core } = await H.core(t);
  core.settleName('her', { name: 'Clippy' });
  core.talk.keep('you', change[0][1], 'text');
  await require('../core/tools.js').run(core, 'settle_name', { who: 'her', name: 'Printer', say: 'PRIN-ter', spelling_confirmed: true, agreed: 'change it to Printer', another_name: true });
  assert.equal(core.world.names.her.name, 'Printer');
  for (const [said, name, agreed] of yes) assert.equal(await tries(t, said, name, agreed), name, JSON.stringify(said));
});

test('a confirmed spelling holds off another spelling, not another name', async (t) => {
  const { core } = await H.core(t);
  core.settleName('you', { name: 'Sarah', sure: true });
  assert.ok(core.settleName('you', { name: 'Sara' }).kept);
  assert.equal(core.settleName('you', { name: 'Rick' }).name, 'Rick');
});

test('what was heard is not a confirmed spelling, whatever the model says (C28, K24)', async (t) => {
  const settle = async (said) => {
    const { core } = await H.core(t);
    for (const [who, text] of said) core.talk.keep(who, text, 'voice');
    await require('../core/tools.js').run(core, 'settle_name', { who: 'you', name: 'Sophie', say: 'SO-fee', spelling_confirmed: true, agreed: '', another_name: false });
    return core;
  };
  const core = await settle([['you', "Hi, I'm Sophie."]]);
  assert.equal(core.world.names.you.spelling, 'guess');
  assert.equal((await settle([['you', "Hi, I'm Sophie, S-O-P-H-I-E."]])).world.names.you.spelling, 'sure');
  assert.equal((await settle([['you', "I'm Sophie with ph."]])).world.names.you.spelling, 'sure');
  assert.equal((await settle([['you', "Hi, I'm Sophie."], ['her', 'With ph, or with an f?'], ['you', 'The first']])).world.names.you.spelling, 'sure');
  core.settleName('you', { name: 'Sofie', typed: true, another: true });      // corrected in the terminal: said as before
  assert.deepEqual(core.world.names.you, { name: 'Sofie', say: 'SO-fee', spelling: 'sure' });
});
