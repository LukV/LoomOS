'use strict';
// The made-up AI of the whole run, without keeping what it was asked: over hours that would look like a leak of LoomOS.
const Whole = require('../whole/ai.js');
module.exports = class extends Whole {
  async converse(request) { this.requests.length = this.voices.length = 0; return super.converse(request); }
};
