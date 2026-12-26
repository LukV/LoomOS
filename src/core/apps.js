'use strict';
// Her apps on disk: kept, versioned, changed and put back. The rules are in spec/apps.md and spec/world.md.
// A version is committed by app.json, which is always written last. What is not in it yet did not happen.
const fs = require('node:fs');
const path = require('node:path');
const { refuse } = require('./fail.js');
const { save, saveFolder, syncFolder, short, UNFIT, UNFINISHED } = require('./world.js');

const PAGE_LIMIT = 200 * 1024;   // A6
const DATA_LIMIT = 256 * 1024;
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const RESERVED = ['us', 'plus'];
const DEEPEST = 100;   // of what an app keeps. Written with indents, lists inside lists grow a thousandfold on disk

// A world can come from elsewhere, so nothing in it is taken on trust: a version made from itself would be followed for ever.
const words = (v) => v === undefined || v === null || typeof v === 'string';
const breath = (r) => ['in', 'hold', 'out', 'rest'].every((k) => r?.[k] >= 0 && r[k] <= 60);
const isVersion = (v) => Number.isInteger(v?.n) && v.n > 0 && words(v.asked) && words(v.repair) && (v.from === undefined || (Number.isInteger(v.from) && v.from < v.n))
  && (v.rhythm === undefined || (Array.isArray(v.rhythm) && v.rhythm.length <= 60 && v.rhythm.every(breath))) && (v.minutes === undefined || (typeof v.minutes === 'number' && v.minutes > 0));
const isApp = (a) => typeof a?.id === 'string' && Boolean(a.name) && short(a.name, 60) && words(a.because) && Array.isArray(a.needs) && a.needs.every((n) => typeof n === 'string')
  && Array.isArray(a.versions) && a.versions.length > 0 && a.versions.every(isVersion)
  && a.versions.some((v) => v.n === a.current);
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

class Apps {
  constructor(world) {
    this.world = world;
    this.all = new Map();
    this.waiting = new Map();   // data not on disk yet: an app may save many times a second
    this.load();
  }

  load() {
    const dir = this.world.file('apps');
    for (const id of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
      if (!NAME.test(id) || !fs.statSync(path.join(dir, id)).isDirectory()) continue;
      const app = this.world.read(`apps/${id}/app.json`, (a) => isApp(a) && a.id === id, { what: `the note about my app ${id}` }) || this.rebuild(id);
      if (!app) continue;
      this.all.set(id, app);
      // A version that was still being written when the power went is not in app.json, and never happened.
      for (const n of this.pages(id)) if (!app.versions.some((v) => v.n === n)) fs.rmSync(this.path(id, 'versions', String(n)), { recursive: true });
      const left = this.pages(id);
      const lost = app.versions.filter((v) => !left.includes(v.n));
      for (const v of lost) this.world.missing.push({ file: `apps/${id}/versions/${v.n}/index.html`, what: `version ${v.n} of ${app.name}` });
      if (!left.length) { this.all.delete(id); continue; }
      if (lost.length) {   // told once, so it also leaves the list
        app.versions = app.versions.filter((v) => left.includes(v.n));
        if (!left.includes(app.current)) app.current = left.at(-1);
        this.commit(app);
      }
      this.world.read(`apps/${id}/data.json`, () => true, { what: `what you did in ${app.name}`, expected: false });
      for (const n of left) this.world.read(`apps/${id}/before-${n}.json`, () => true, { what: `a copy of what you did in ${app.name}`, expected: false });
    }
  }
  // The pages are the app. If only the note about them is lost, the words that led to them are gone, and she says so.
  rebuild(id) {
    const pages = this.pages(id);
    if (!pages.length) return null;
    const app = {
      id, name: id[0].toUpperCase() + id.slice(1).replaceAll('-', ' '), because: null, needs: needsOf(this.page(id, pages.at(-1))), current: pages.at(-1),
      versions: pages.map((n) => ({ n, made: fs.statSync(this.path(id, 'versions', String(n))).mtime.toISOString(), asked: null, checked: 'unknown' })),
    };
    this.commit(app);
    return app;
  }

  path(id, ...rest) { return this.world.file('apps', id, ...rest); }
  pages(id) {
    const dir = this.path(id, 'versions');
    return (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((n) => /^\d+$/.test(n) && fs.existsSync(path.join(dir, n, 'index.html'))).map(Number).sort((a, b) => a - b);
  }
  commit(app) { save(this.path(app.id, 'app.json'), app); }

  get(id) { return this.all.get(id) || refuse('unknown', 'There is no app with that name.'); }
  list() { return [...this.all.values()].map((a) => structuredClone(a)); }
  // By id or by the name she gave it, because people say names.
  find(word) {
    const w = String(word || '').trim().toLowerCase();
    if (!w && this.all.size === 1) return this.list()[0];
    return this.list().find((a) => a.id === w || a.name.toLowerCase() === w) || refuse('unknown', 'There is no app with that name.');
  }
  page(id, n = this.get(id).current) {
    const file = this.path(id, 'versions', String(n), 'index.html');
    if (!Number.isInteger(n) || !fs.existsSync(file)) refuse('unknown', 'There is no such version.');
    return fs.readFileSync(file, 'utf8');
  }

  version(id, n = this.get(id).current) { return this.get(id).versions.find((v) => v.n === n) || refuse('unknown', 'There is no such version.'); }
  has(id, n) { return Boolean(this.all.get(id)?.versions.some((v) => v.n === n)); }
  // Everything about one version that the maker and the checker need. `asked` holds the changes that led to it, oldest first.
  detail(id, n) {
    const app = this.get(id), data = this.data(id), asked = [], v = this.version(id, n);
    let was = null;
    for (let at = v; at; at = app.versions.find((o) => o.n === at.from)) {
      if (!at.asked) continue;
      if (!asked.length) was = app.versions.find((o) => o.n === at.from)?.rhythm || null;
      asked.unshift(at.asked);
    }
    return { name: app.name, because: app.because, asked, was, html: this.page(id, n), needs: needsOf(this.page(id, n)), rhythm: v.rhythm || null, minutes: v.minutes ?? null, data, fields: plain(data) ? Object.keys(data) : [] };
  }
  // What a check found out about a version. The version itself is never edited (A13).
  mark(id, n, { checked, second }) {
    const app = structuredClone(this.get(id)), v = app.versions.find((o) => o.n === n);
    Object.assign(v, checked && { checked }, second && { second });
    this.commit(app);
    this.all.set(id, app);
  }

  // made: { name, html, needs, checked, rhythm, minutes } as the maker gives it.
  create(made, because) {
    checkPage(made.html);
    const name = String(made.name || 'Breathing').replace(new RegExp(UNFIT, 'gu'), '').trim().slice(0, 40) || 'Breathing';
    const base = name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 34) || 'breathing';
    let id = base;
    for (let i = 2; this.all.has(id) || RESERVED.includes(id) || fs.existsSync(this.path(id)); i++) id = `${base}-${i}`;
    const app = { id, name, because, needs: made.needs, current: 1, versions: [{ n: 1, made: this.world.stamp(), asked: null, ...kept(made) }] };
    saveFolder(this.path(id), { 'versions/1/index.html': made.html, 'app.json': app });
    this.all.set(id, app);
    return structuredClone(app);
  }

  // `asked` holds the person's words. `repair` says what was mended when nobody asked (A12).
  // `from` is the version it was made from, so that putting back after an earlier put back lands where you were.
  change(id, made, { asked = null, repair = null } = {}) {
    checkPage(made.html);
    const app = structuredClone(this.get(id));
    const n = Math.max(...app.versions.map((v) => v.n), ...this.pages(id)) + 1;
    saveFolder(this.path(id, 'versions', String(n)), { 'index.html': made.html });
    app.versions.push({ n, made: this.world.stamp(), asked, ...kept(made), from: app.current, ...(repair && { repair }) });
    app.current = n;
    app.needs = made.needs;
    this.commit(app);
    this.all.set(id, app);
    return structuredClone(app);
  }

  // Without a number: to what it was before the current version. Undone by asking for the number it came from.
  putBack(id, n = null) {
    const app = structuredClone(this.get(id));
    const was = app.current;
    const now = app.versions.find((v) => v.n === was);
    if (n === null) {
      // A repair is not what they asked for, so it goes together with the change it mended.
      let asked = now;
      while (asked?.repair && asked.from) asked = app.versions.find((v) => v.n === asked.from);
      n = asked?.from ?? now.from ?? app.versions.filter((v) => v.n < was).at(-1)?.n;
    }
    if (n === undefined) refuse('nothing-earlier', 'This is its first version. There is nothing earlier.');
    if (!app.versions.some((v) => v.n === n) || !this.pages(id).includes(n)) refuse('unknown', 'There is no such version.');
    app.current = n;
    app.needs = needsOf(this.page(id, n));
    this.commit(app);
    this.all.set(id, app);
    return { app: structuredClone(app), was, now: n };
  }

  // A16: called right before a version is shown. Copies the data once, before its first run.
  beforeRun(id) {
    const { current } = this.get(id);
    const copy = this.path(id, `before-${current}.json`);
    if (current === 1 || fs.existsSync(copy)) return;
    this.flush(id);
    save(copy, this.data(id));
  }

  data(id) {
    this.get(id);
    if (this.waiting.has(id)) return structuredClone(this.waiting.get(id).data);
    try { return JSON.parse(fs.readFileSync(this.path(id, 'data.json'), 'utf8')); } catch { return null; }
  }
  // A15: a field that a version leaves out is kept, because an earlier version may need it.
  setData(id, data) {
    if (data === undefined) refuse('bad-value', 'There is no document.');
    if (deeper(data, DEEPEST)) refuse('bad-value', 'The document has too many lists inside lists.');
    const old = this.data(id);
    const next = plain(old) && plain(data) ? { ...old, ...data } : data;
    if (Buffer.byteLength(JSON.stringify(next)) > DATA_LIMIT) refuse('too-large', 'An app can keep at most 256 KB.');
    clearTimeout(this.waiting.get(id)?.timer);
    const since = this.waiting.get(id)?.since || Date.now();
    this.waiting.set(id, { data: next, since, timer: setTimeout(() => this.flush(id), Math.max(0, Math.min(300, since + 1000 - Date.now()))) });
  }
  flush(id) {
    for (const k of id ? [id] : [...this.waiting.keys()]) {
      const w = this.waiting.get(k);
      if (!w) continue;
      clearTimeout(w.timer);
      this.waiting.delete(k);
      if (this.all.has(k)) try { save(this.path(k, 'data.json'), w.data); } catch (err) {
        if (!err.refused) throw err;
        w.timer = setTimeout(() => this.flush(k), 5000).unref();   // kept in memory until the disk takes it
        this.waiting.set(k, w);
      }
    }
  }

  // Forgetting. An app goes as a whole, or only the words or the data in it.
  remove(id) {
    this.get(id);
    clearTimeout(this.waiting.get(id)?.timer);
    this.waiting.delete(id);
    // Out of sight in one step. If the power goes now, the rest is removed at the next start and half an app never comes back.
    const going = this.world.file('apps', `${UNFINISHED}${id}`);
    fs.renameSync(this.path(id), going);
    syncFolder(this.world.file('apps'));
    this.all.delete(id);
    fs.rmSync(going, { recursive: true });
    syncFolder(this.world.file('apps'));
  }
  removeData(id) {
    this.get(id);
    clearTimeout(this.waiting.get(id)?.timer);
    this.waiting.delete(id);
    // The document itself last: as long as it is there, `know` still offers to forget the rest.
    for (const f of fs.readdirSync(this.path(id)).sort()) if (/^(data|before-\d+)\.json$/.test(f)) fs.rmSync(this.path(id, f));
    syncFolder(this.path(id));
  }
  editWords(id, edit) {
    const app = structuredClone(this.get(id));
    edit(app);
    this.commit(app);
    this.all.set(id, app);
  }
}

// Level by level and not by calling itself, because the depth is what may be too much.
function deeper(value, most) {
  let level = [value];
  for (let n = 0; level.length; n++) {
    if (n > most) return true;
    level = level.flatMap((v) => (v && typeof v === 'object' ? Object.values(v).filter((x) => x && typeof x === 'object') : []));
  }
  return false;
}
const kept = ({ checked, second, rhythm, minutes }) => ({ checked, ...(second && { second }), ...(rhythm && { rhythm }), ...(minutes && { minutes }) });
function checkPage(html) {
  if (typeof html !== 'string' || !html.trim()) refuse('bad-page', 'There is no page.');
  if (Buffer.byteLength(html) > PAGE_LIMIT) refuse('too-large', 'The page is larger than 200 KB.');
}
// `clock.now` belongs to the need `clock`. Read from the page, so app.json cannot promise less than the page uses.
const needsOf = (html) => [...new Set([...html.matchAll(/\.ask\(\s*['"`]([a-z]+)\.[a-z]+['"`]/g)].map((m) => m[1]))].sort();

module.exports = { Apps, needsOf, PAGE_LIMIT, DATA_LIMIT };
