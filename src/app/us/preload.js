'use strict';
// The only way between the page and LoomOS.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('loomos', {
  ask: (type, more) => ipcRenderer.invoke('us', String(type), more),
  onChanged: (f) => { ipcRenderer.on('us.changed', (_e, type) => f(String(type))); },
});
