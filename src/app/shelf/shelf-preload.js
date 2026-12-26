// What the page with the icons may say to apps.js, and hear from it.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('shelf', {
  open: (app) => ipcRenderer.send('shelf:open', app),
  hide: () => ipcRenderer.send('shelf:hide'),
  close: () => ipcRenderer.send('shelf:close'),
  onShow: (f) => ipcRenderer.on('shelf:show', (_e, now) => f(now)),
});
ipcRenderer.on('shelf:style', (_e, vars) => {
  for (const [name, value] of Object.entries(vars)) document.documentElement.style.setProperty(name, value);
});
