'use strict';
// Pictures of her light beside the reference (K26), the curl (K27), bands in the room (L3) and the time of a frame.
//   xvfb-run -a npx electron test/screen/look.js --no-sandbox <folder for the pictures>
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { CLAY } = require('../../core/look.js');

const out = path.resolve(process.argv.at(-1));
const W = 1280, H = 800;
app.commandLine.appendSwitch('force-color-profile', 'srgb');
const window = (page) => { const w = new BrowserWindow({ width: W, height: H, useContentSize: true, frame: false, webPreferences: { offscreen: false, backgroundThrottling: false } }); w.webContents.on('console-message', (e) => console.log(e.message)); return w.loadFile(page).then(() => w); };
const save = async (w, name, code) => fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from((await w.webContents.executeJavaScript(code)).split(',')[1], 'base64'));

app.whenReady().then(async () => {
  fs.mkdirSync(out, { recursive: true });
  const theirs = await window(path.join(__dirname, '../../../spec/look-reference.html'));
  await theirs.webContents.insertCSS('main{position:fixed;inset:0;display:block}.room{display:none}#clay{display:block;position:fixed;inset:0}#clay span,footer{display:none}');
  const mine = await window(path.join(__dirname, 'look.html'));
  await mine.webContents.executeJavaScript(`setUp(${JSON.stringify(CLAY)})`);
  await new Promise((ok) => setTimeout(ok, 500));
  const only = process.env.ONLY;
  for (const [moment, seconds] of [['rest', 3], ['you', 3], ['her', 2.8], ['app', 8]]) for (const hour of [12, 17, 20, 23]) {
    if (only && only !== moment) continue;
    await save(theirs, `${moment}-${hour}-reference`, `seek('${moment}', ${seconds}, ${hour}, 'light'); document.querySelector('#clay canvas').toDataURL()`);
    await save(mine, `${moment}-${hour}-loomos`, `seek('${moment}', ${seconds}, ${hour}); document.querySelector('canvas').toDataURL()`);
  }
  if (!only) {
    console.log('curl', JSON.stringify(await mine.webContents.executeJavaScript('curl()')));
    console.log('bands', JSON.stringify(await mine.webContents.executeJavaScript('bands()')), 'reference', JSON.stringify(await theirs.webContents.executeJavaScript(`(${bandsOf})`)));
    console.log('frame', JSON.stringify(await mine.webContents.executeJavaScript('times()')));
  }
  app.quit();
});
// The longest straight edge of one step in the empty top of the room at 23:00: many pixels that all step at once are a band.
const bandsOf = `[12, 17, 20, 23].map((h) => { seek('rest', 3, h, 'light'); const c = document.querySelector('#clay canvas'); return flat(c); })`.replace('flat(c)', `(${flat})(c)`);
function flat(c) {
  // Along a column: how long the colour stays exactly the same.
  const x = Math.round(c.width * 0.6), h = Math.round(c.height * 0.35), p = c.getContext('2d').getImageData(x, 0, 1, h).data;
  let longest = 0, run = 1;
  for (let y = 1; y < h; y++) { run = [0, 1, 2].every((k) => p[y * 4 + k] === p[y * 4 - 4 + k]) ? run + 1 : 1; longest = Math.max(longest, run); }
  return longest;
}
