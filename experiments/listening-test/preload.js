const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('loom', {
  start: () => ipcRenderer.invoke('start'),
  makeVoice: (key, prompt) => ipcRenderer.invoke('make-voice', key, prompt),
  meet: (key, choice, sdp) => ipcRenderer.invoke('meet', key, choice, sdp),
});
