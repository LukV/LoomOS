'use strict';
// SEAM: the builder of pack and unpack fills these in. Rules W11 to W15.
// The core has flushed all data and does nothing else while one of them runs. The passphrase is never logged or sent on.
//   pack({ dir, file, passphrase })    makes the file, opens it again and compares it, then -> { file, bytes }
//   unpack({ file, dir, passphrase })  checks everything first, then puts it at dir in one step -> {}
//                                      dir may exist: the core only calls this when that world is empty or asleep
const { refuse } = require('./fail.js');

exports.pack = async () => refuse('not-built', 'Packing is not built yet.');
exports.unpack = async () => refuse('not-built', 'Unpacking is not built yet.');
