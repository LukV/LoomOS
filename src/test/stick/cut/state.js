'use strict';
// What has to survive, in as few characters as possible: names, voice, and each app with its versions, pages and data.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
module.exports = (dir) => {
  const json = (...p) => { try { return JSON.parse(fs.readFileSync(path.join(dir, ...p), 'utf8')); } catch { return null; } };
  const names = json('names.json'), apps = {};
  for (const id of fs.existsSync(path.join(dir, 'apps')) ? fs.readdirSync(path.join(dir, 'apps')).sort() : []) {
    const app = json('apps', id, 'app.json');
    if (!app) continue;
    const pages = createHash('sha256');
    for (const v of app.versions) pages.update(fs.readFileSync(path.join(dir, 'apps', id, 'versions', String(v.n), 'index.html')));
    apps[id] = [app.current, app.versions.length, pages.digest('hex').slice(0, 6), json('apps', id, 'data.json')?.n ?? 0];
  }
  return { you: names?.you.name ?? null, her: names?.her.name ?? null, voice: json('voice.json')?.id ?? null, apps };
};
