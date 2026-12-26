'use strict';
// SEAM: the builder of installer and stick fills these in, for a computer without internet (C27) and for the stick (W10).
// A password is given to the system and nowhere else: not to her, not to the log.
//   status()                     -> { internet: true | false | null, network: name | null }   null when it cannot be known
//   networks()                   -> [{ name, strength 0 to 100, locked }]
//   join({ name, password })     -> {}
//   setPassphrase({ passphrase })-> {}   for the encrypted partition of the stick
const { refuse } = require('./fail.js');

exports.status = async () => ({ internet: null, network: null });
exports.networks = async () => refuse('not-built', 'Choosing a network is not built yet.');
exports.join = async () => refuse('not-built', 'Choosing a network is not built yet.');
exports.setPassphrase = async () => refuse('not-built', 'Choosing a passphrase is not built yet.');
