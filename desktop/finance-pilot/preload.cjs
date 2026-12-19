'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('gleamLocalModel', {
  open: () => ipcRenderer.send('finance:diagnose'),
});
