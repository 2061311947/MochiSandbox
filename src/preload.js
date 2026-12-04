'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// 只把需要的几个方法暴露给渲染进程，不开放整个 ipcRenderer。
contextBridge.exposeInMainWorld('mochi', {
  checkSandboxie: () => ipcRenderer.invoke('sandbox:check'),
  pickProgram: () => ipcRenderer.invoke('sandbox:pick'),
  launch: (programPath) => ipcRenderer.invoke('sandbox:launch', programPath),
  reset: (box) => ipcRenderer.invoke('sandbox:reset', box),
});
