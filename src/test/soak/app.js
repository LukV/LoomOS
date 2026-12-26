'use strict';
// The graphical layer of the whole run. It also writes down which process draws which page, for memory.py.
const { app, webContents } = require('electron');
const fs = require('node:fs');
require('../whole/app.js');
app.whenReady().then(() => setInterval(() => {
  const pages = {};
  for (const w of webContents.getAllWebContents()) if (!w.isDestroyed()) (pages[w.getOSProcessId()] ||= []).push(/^loom-app:/.test(w.getURL()) ? 'app' : w.getURL().split('/').pop() || 'empty');
  fs.writeFile(process.env.PAGES, JSON.stringify(pages), () => {});
}, 5000));
