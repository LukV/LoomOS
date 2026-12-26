'use strict';
// An expected refusal. The code is for programs, the message is for people and never holds what was said.
class Refused extends Error {
  constructor(code, message) { super(message); this.code = code; this.refused = true; }
}
exports.Refused = Refused;
exports.refuse = (code, message) => { throw new Refused(code, message); };
