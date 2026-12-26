const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('loom', {
  start: () => ipcRenderer.invoke('start'),
  makeVoice: (key, prompt) => ipcRenderer.invoke('make-voice', key, prompt),
  judge: (id, opinion) => ipcRenderer.invoke('judge', id, opinion),
  copy: (id, model) => ipcRenderer.invoke('copy', id, model),
  meet: (key, choice, sdp) => ipcRenderer.invoke('meet', key, choice, sdp),
});
