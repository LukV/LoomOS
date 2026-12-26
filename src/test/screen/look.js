'use strict';
// Pictures of her light beside the reference (K26), the curl (K27), bands in the room (L3) and the time of a frame.
//   xvfb-run -a npx electron test/screen/look.js --no-sandbox <folder for the pictures>
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { CLAY } = require('../../core/look.js');

const out = path.resolve(process.argv.at(-1));
const [W, H] = (process.env.SIZE || '1280x800').split('x').map(Number);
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
    console.log('bands', JSON.stringify(await mine.webContents.executeJavaScript(`[12, 17, 20, 23].map((h) => { seek('rest', 3, h); return (${steps})(canvas); })`)), 'reference', JSON.stringify(await theirs.webContents.executeJavaScript(`[12, 17, 20, 23].map((h) => { seek('rest', 3, h, 'light'); return (${steps})(document.querySelector('#clay canvas')); })`)));
    console.log('frame', JSON.stringify(await mine.webContents.executeJavaScript('times()')));
  }
  app.quit();
});
// Bands (L3): the largest step in the empty part of the room after averaging 9 by 9 pixels. A plain gradient has steps of 0.6.
function steps(c) {
  const w = Math.round(c.width * 0.7), h = Math.round(c.height * 0.3), x0 = Math.round(c.width * 0.23), p = c.getContext('2d').getImageData(x0, 20, w, h).data, N = 9;
  const mean = (x, y) => { let n = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) n += p[((y + j) * w + x + i) * 4]; return n / N / N; };
  let most = 0;
  for (let y = 0; y + N * 3 < h; y += 3) for (let x = 0; x + N * 3 < w; x += 7) {   // the middle against both sides
    most = Math.max(most, Math.abs(mean(x + N, y) - (mean(x, y) + mean(x + 2 * N, y)) / 2), Math.abs(mean(x, y + N) - (mean(x, y) + mean(x, y + 2 * N)) / 2));
  }
  return +most.toFixed(2);
}
