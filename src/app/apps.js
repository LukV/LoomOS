'use strict';
// Her apps on the screen (spec/apps.md, A10, A11, A26 to A30, A37). The core decides which app is open, this shows it.
//
//   const apps = attach({ window, core, light, sound })
//   await apps.showIcons()   await apps.hideIcons()   await apps.open(id)   await apps.closeCurrent()
//   apps.onKey(input)        call it from before-input-event of the window. True when the key was used here
//
// Three layers in one window: the page with her light, the app, and on top the shelf, a page of LoomOS that draws the
// icons and the close icon. Over a sealed app the shelf covers everything and is see-through, so every key and click
// lands there and none reach the app (A19). Keys for the rest of LoomOS, such as the volume, are for whoever listens to
// before-input-event on every page (main.js). The app that is always there gets its keys and clicks itself.
//
// Leaving never waits for anything: not for the app, not for the core and not for the shelf (A3).
const { WebContentsView, webContents } = require('electron');
const { createHash } = require('node:crypto');
const path = require('node:path');
const frame = require('./frame.js');
const style = require('./frame-style.js');
const { clean } = require('../core/look.js');

const CORNER = 80; // the close icon with the space around it: 16 + 48 + 16
const FADE = 320;

function attach({ window, core, light, sound, openUs = (options) => require('./us').openUs(options), now = () => new Date() }) {
  let look = clean(null).look;
  let shown = null;    // the app on the screen: { app, name, version, stop({ keepLight }), pause(), resume(), dress(), frame?, view }
  let opening = null;  // the app that is being opened: { app, name, version, paused, cancel() }
  let icons = null;    // the list while the icons are there
  let byKey = false;
  const tooHeavy = new Set(); // pages that held her light. They do not get a second chance until LoomOS starts again

  const logged = (what) => (err) => { if (!['gone', 'nothing-open'].includes(err?.code)) console.error(`[shell] apps: ${what}: ${err?.code || err?.name}`); };
  const quietly = (type, more) => core.ask(type, more).catch(logged(type));

  // ---- The shelf

  const shelf = new WebContentsView({ webPreferences: {
    preload: path.join(__dirname, 'shelf/shelf-preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false,
    spellcheck: false, backgroundThrottling: false,
  } });
  shelf.setBackgroundColor('#00000000');
  shelf.setVisible(false);
  window.contentView.addChildView(shelf);
  const page = shelf.webContents;
  const load = () => page.loadFile(path.join(__dirname, 'shelf/shelf.html')).then(() => { page.send('shelf:style', style.forIcons(look, now())); draw(); }).catch(logged('shelf'));
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
  page.on('will-navigate', (event) => event.preventDefault());
  page.on('render-process-gone', () => { if (!window.isDestroyed()) load(); });
  page.on('before-input-event', (event, input) => { if (onKey(input)) event.preventDefault(); });
  // The close icon also works while the shelf itself is too busy to notice a click.
  page.on('before-mouse-event', (event, mouse) => {
    if (!current() || mouse.x < shelf.getBounds().width - CORNER || mouse.y > CORNER || !['mouseDown', 'mouseUp'].includes(mouse.type) || mouse.button !== 'left') return;
    event.preventDefault();
    if (mouse.type === 'mouseUp') closeCurrent();
  });
  page.ipc.on('shelf:open', (_e, app) => open(app).catch(logged('open')));
  page.ipc.on('shelf:hide', () => hideIcons());
  page.ipc.on('shelf:close', () => closeCurrent());

  const current = () => opening || shown;
  const ours = new WeakSet(); // pages of apps shown here
  let hiding, said = '';
  function draw() {
    if (window.isDestroyed()) return;
    const app = current();
    clearTimeout(hiding);
    if (icons || app) {
      place();
      app?.view?.setVisible(!icons); // icons between the words of an app would be hard to read. It goes on meanwhile
      window.contentView.addChildView(shelf); // back on top of whatever was added
      shelf.setVisible(true);
      if (icons || app.app !== 'us' || !app.view) page.focus(); else app.view.webContents.focus();
    } else {
      // Back to her, unless the person is somewhere else by now, such as in the text view.
      const focused = webContents.getFocusedWebContents();
      if (!focused || focused === page || ours.has(focused)) window.webContents.focus();
      hiding = setTimeout(() => shelf.setVisible(false), FADE);
    }
    const say = icons ? '' : app ? `${app.name} is open. Escape closes it.` : '';
    page.send('shelf:show', { icons, app: app?.name || null, byKey, over: Boolean(icons && app), say: say === said ? '' : say });
    said = say;
  }
  function place() {
    const { width, height } = window.getContentBounds();
    // The app that is always there takes keys and clicks itself, so only the corner is kept from it.
    const corner = !icons && current()?.app === 'us';
    shelf.setBounds(corner ? { x: width - CORNER, y: 0, width: CORNER, height: CORNER } : { x: 0, y: 0, width, height });
    for (const it of [shown, opening]) it?.view?.setBounds({ x: 0, y: 0, width, height });
  }
  window.on('resize', place);

  function dress() {
    const css = style.forApp(look, now());
    shown?.dress?.(css);
    page.send('shelf:style', style.forIcons(look, now()));
    return css;
  }
  async function readLook() {
    try { look = clean((await core.ask('look')).look).look; } catch (err) { logged('look')(err); }
    return dress();
  }
  const minutes = setInterval(dress, 60e3); // the room changes with the hour
  minutes.unref?.();

  // ---- Icons

  function showIcons({ key = false } = {}) { byKey = key; return core.ask('icons', { show: true }); }
  async function hideIcons() {
    if (!icons) return;
    icons = null;
    draw();
    await quietly('icons', { show: false });
  }
  async function open(app) { await core.ask('app.open', { app }); }

  // ---- One app at a time

  async function show(m) {
    opening?.cancel();
    const mine = opening = { app: m.app, name: m.name, version: m.version ?? null, paused: false, cancel() { this.cancelled = true; this.frame?.close(); } };
    icons = null;
    draw();
    let next;
    try { next = m.app === 'us' ? await makeUs(mine) : await makeSealed(mine, m.needs); } catch (err) {
      if (mine.cancelled) return;
      console.error(`[shell] apps: ${m.app === 'us' ? 'us' : 'an app'} did not open: ${/^The app did not open: ([\w ().-]+)\.$/.exec(err.message)?.[1] || err.code || err.name}`);
      opening = null;
      leave();
      draw();
      return void quietly('app.failed', { app: m.app });
    }
    if (mine.cancelled || !next) return;
    // Her light goes straight from the old one to the new one, without uncurling in between.
    const old = shown;
    if (old) { old.replaced = true; await old.stop({ keepLight: next.usesLight }); }
    if (mine.cancelled) return;
    shown = next;
    opening = null;
    draw();
    next.start?.();
    if (mine.paused) { next.paused = true; next.pause?.(); }
  }

  async function makeSealed(mine, needs) {
    const [{ html }, { changes }, css] = await Promise.all([
      core.ask('app.page', { app: mine.app, version: mine.version }), core.ask('changes'), readLook()]);
    if (mine.cancelled) return null;
    const made = changes.find((c) => c.kind === 'app' && c.id === mine.app && c.version === mine.version);
    if (made?.checked === 'failed') throw new Error('it failed its check'); // A10
    const key = createHash('sha256').update(html).digest('hex');
    if (tooHeavy.has(key)) throw new Error('it held her light before');
    const { width, height } = window.getContentBounds();
    let it = null, wrong = 0;
    const f = mine.frame = frame.openApp({
      id: mine.app, html, needs, style: css, light, sound, window, bounds: { x: 0, y: 0, width, height },
      store: { get: async (id) => (await core.ask('data.get', { app: id })).data, set: (id, data) => core.ask('data.set', { app: id, data }) },
      onDone: () => { if (shown === it) closeCurrent('done'); },
      onProblem: () => { if (!wrong++) console.error('[shell] apps: the open app has an error in it'); },
      onKey,
      onEnd(reason) {
        // Not while it was leaving: then the next thing on the screen may be what is slow.
        if (reason === 'slows her light' && (it ? shown === it && !it.replaced : !mine.cancelled)) tooHeavy.add(key);
        if (!it || shown !== it || it.replaced) return; // it never got as far as the screen, or it was ended here
        shown = null;
        draw();
        console.error(`[shell] apps: the open app was ended: ${reason}`);
        quietly('app.failed', { app: mine.app });
      },
    });
    mine.view = f.view;
    ours.add(f.view.webContents);
    window.contentView.addChildView(shelf); // the app came in on top of it
    await f.ready;
    it = {
      ...pick(mine), view: f.view, usesLight: needs.includes('thread'),
      start: () => f.start(), pause: () => f.pause(), resume: () => f.resume(), stop: (how) => f.stop(how), dress: (s) => f.dress(s),
    };
    return it;
  }

  // The one app that belongs to LoomOS (A36). It has its own page, keys and clicks, and asks to be closed on Escape.
  async function makeUs(mine) {
    const { width, height } = window.getContentBounds();
    const view = await openUs({ core, bounds: { x: 0, y: 0, width, height }, onClose: () => closeCurrent() });
    const wc = view.webContents;
    const stop = () => {
      if (!window.isDestroyed()) window.contentView.removeChildView(view);
      light['step-back']?.({ back: false });
      if (!wc.isDestroyed()) wc.close();
    };
    if (mine.cancelled) { stop(); return null; }
    ours.add(wc);
    let there = false; // until its page is there, nothing in it can hear Escape
    wc.once('did-finish-load', () => { there = true; });
    wc.on('before-input-event', (event, input) => { if (!there && onKey(input)) event.preventDefault(); });
    wc.on('render-process-gone', () => {
      if (current()?.view !== view) return;
      leave(); draw();
      quietly('app.failed', { app: 'us' });
    });
    window.contentView.addChildView(view);
    // The page leaves the bottom of the screen to her.
    return { ...pick(mine), view, start: () => light['step-back']?.({ back: true }), stop: async () => stop() };
  }
  const pick = ({ app, name, version }) => ({ app, name, version });

  // Ends what is on the screen here and now. Gives back when it has saved.
  function leave() {
    opening?.cancel();
    opening = null;
    const old = shown;
    shown = null;
    if (old?.replaced) light.release(); // it was being kept for the version that now does not come
    if (!old || old.replaced) return Promise.resolve();
    return Promise.resolve(old.stop()).catch(logged('stop'));
  }
  async function closeCurrent(why = 'asked') {
    if (!current()) return;
    const gone = leave();
    draw();
    quietly('app.close', { why: why === 'done' ? 'done' : 'asked' });
    await gone;
  }

  // ---- What the core says

  // A repair that nobody asked for waits for a pause (A11, A12). What the person asked for comes when it is ready.
  async function isRepair(m) {
    if (shown?.app !== m.app || !shown.version || !(m.version > shown.version)) return false;
    const { changes } = await core.ask('changes');
    return Boolean(changes.find((c) => c.kind === 'app' && c.id === m.app && c.version === m.version)?.repair);
  }
  let waiting; // an app the core closed because the next one is coming
  const heard = {
    icons(m) { icons = m.show ? m.icons : null; if (icons) readLook(); draw(); byKey = false; },
    async 'app.opened'(m) {
      clearTimeout(waiting);
      if (shown && !shown.paused && !opening && await isRepair(m).catch(() => false)) return;
      await show(m);
    },
    'app.closed'(m) {
      if (current()?.app !== m.app) return;
      clearTimeout(waiting);
      const go = () => { leave(); draw(); };
      if (m.why === 'next') waiting = setTimeout(go, 1000); else go();
    },
    'app.paused'(m) {
      if (opening?.app === m.app) opening.paused = true;
      else if (shown?.app === m.app) { shown.paused = true; shown.pause?.(); }
    },
    async 'app.resumed'(m) {
      if (opening?.app === m.app) { opening.paused = false; return; }
      const it = shown;
      if (it?.app !== m.app) return;
      it.paused = false;
      // The moment at which a repair may come in. The core copies the data first (A16), so it goes through the core.
      const newest = it.version && await core.ask('changes').then(({ changes }) => changes.find((c) => c.kind === 'app' && c.id === it.app && c.current)?.version, () => null);
      if (shown !== it || it.paused) return;
      if (newest && newest !== it.version) { it.paused = true; await open(it.app).catch(() => { it.paused = false; it.resume(); }); } else it.resume?.();
    },
    gone() { icons = null; leave(); draw(); },
  };
  for (const [type, f] of Object.entries(heard)) { heard[type] = (m) => { try { Promise.resolve(f(m)).catch(logged(type)); } catch (err) { logged(type)(err); } }; core.on(type, heard[type]); }

  // ---- Keys

  // Escape is the way out: first of the icons, then of the app. Tab asks for the icons when nothing is open.
  function onKey(input) {
    if (input.type !== 'keyDown' || input.control || input.alt || input.meta) return false;
    if (input.key === 'Escape') {
      if (icons) hideIcons(); else if (current()) closeCurrent(); else return false;
      return true;
    }
    if (input.key === 'Tab' && !input.shift && !icons && !current()) {
      if (!input.isAutoRepeat) showIcons({ key: true }).catch(logged('icons'));
      return true;
    }
    return false;
  }
  window.once('closed', detach);
  function detach() {
    clearInterval(minutes); clearTimeout(hiding); clearTimeout(waiting);
    for (const type of Object.keys(heard)) core.off(type, heard[type]);
    leave();
    if (!page.isDestroyed()) page.close();
  }

  load();
  return { showIcons, hideIcons, open, closeCurrent, onKey, detach, isShelf: (contents) => contents === page, now: () => ({ app: current()?.app || null, version: shown?.version ?? null, icons: Boolean(icons), opening: Boolean(opening) }) };
}

module.exports = { attach };
