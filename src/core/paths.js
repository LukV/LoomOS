'use strict';
// Where things live. Everything can be moved with an environment variable, so tests never touch a real world.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

exports.world = () => process.env.LOOMOS_WORLD || path.join(os.homedir(), 'world');
exports.key = () => process.env.LOOMOS_KEY_FILE
  || path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'loomos', 'key');
exports.log = () => process.env.LOOMOS_LOG
  || path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'loomos', 'core.log');
exports.toldStick = () => path.join(path.dirname(exports.log()), 'told-about-the-stick');
exports.socket = () => process.env.LOOMOS_SOCKET
  || path.join(process.env.XDG_RUNTIME_DIR || `/tmp/loomos-${process.getuid()}`, process.env.XDG_RUNTIME_DIR ? 'loomos' : '', 'core.sock');

// A folder in /tmp could have been made by someone else first, so ownership is checked.
exports.privateFolder = (dir) => {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const s = fs.lstatSync(dir);
  if (!s.isDirectory() || s.uid !== process.getuid()) throw new Error('The folder for the socket belongs to someone else');
  return dir;
};
