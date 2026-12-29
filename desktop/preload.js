const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  screenSource: () => ipcRenderer.invoke('screen-source'),
  setSharing: on => ipcRenderer.send('sharing', !!on),
  requestStop: () => ipcRenderer.send('stop-request'),
  onStop: cb => ipcRenderer.on('stop', () => cb()),
});
