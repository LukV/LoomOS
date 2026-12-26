'use strict';
// The made-up AI of the tests, whose voice is the page in app.js. It runs in the core, which is another process.
// What she says here is written down beforehand, so it proves how the parts work together and nothing about who she is.
const { FakeAI, answer } = require('../fake-ai.js');
const ask = require('./ask.js');

const AFTER = [
  [/^Their name is kept/, "Noor. I don't have a name yet, myself."],
  [/^Your name is kept/, 'Fenna. Yes. That sounds like someone.'],
  [/^You are offering/, "You've been rushing all day. Shall I make something that breathes slowly with you?"],
  [/^You started making/, "I'm starting on it."],
  [/^You started on a new version/, "I'll make it slower."],
  [/is back at version/, "It's back the way it was."],
  [/^The icons are on/, 'Here they are.'],
];
module.exports = class extends FakeAI {
  constructor() {
    super({ answer: (request, last) => {
      const line = last.type === 'function_call_output' && AFTER.find(([result]) => result.test(last.output))?.[1];
      return line ? { say: line } : answer(request, last);
    } });
  }
  async openVoice(request) {
    await super.openVoice(request);
    const opening = /Say exactly: "(.*?)" Then/.exec(request.session.input.at(-1)?.content[0].text)?.[1];
    return { sdp: await ask('peer', `answer(${JSON.stringify(request.sdp)}, ${JSON.stringify({ opening })})`) };
  }
};
