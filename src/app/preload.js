'use strict';
// The only way from a page of LoomOS to the rest: requests to the core, and what the main process sends.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('loom', {
  boot: () => ipcRenderer.invoke('boot'),
  // An error keeps its code this way. Electron would drop it.
  ask: async (type, more) => ipcRenderer.invoke('ask', type, more),
  on: (type, f) => { ipcRenderer.on(type, (_e, ...given) => f(...given)); },
  asking: (on) => ipcRenderer.send('asking', Boolean(on)),   // while something is typed here, Escape and Tab belong to it
  type: (line) => ipcRenderer.send('type', line),       // only for the text view
});
