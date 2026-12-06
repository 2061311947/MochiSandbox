'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mochi', {
  checkSandboxie: () => ipcRenderer.invoke('sandbox:check'),
  pickProgram: () => ipcRenderer.invoke('sandbox:pick'),
  launch: (programPath) => ipcRenderer.invoke('sandbox:launch', programPath),
  reset: (box) => ipcRenderer.invoke('sandbox:reset', box),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  // 更新窗口
  gateInfo: () => ipcRenderer.invoke('gate:info'),
  gateDownload: () => ipcRenderer.invoke('gate:download'),
  gateQuit: () => ipcRenderer.invoke('gate:quit'),
});
