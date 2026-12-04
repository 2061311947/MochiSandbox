'use strict';
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { Sandbox } = require('./sandbox');
const { generateIdentity, toRegCommands } = require('./identity');

const sandbox = new Sandbox();

// 每个被拖进来的程序分到一个盒子。MVP 先用固定一个盒子；后续可做多盒子/多档案。
const BOX = 'MochiSandbox';

function createWindow() {
  const win = new BrowserWindow({
    width: 560,
    height: 520,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

ipcMain.handle('sandbox:check', async () => {
  return { available: sandbox.available, installDir: sandbox.installDir };
});

ipcMain.handle('sandbox:pick', async () => {
  const r = await dialog.showOpenDialog({
    title: '选择要在沙盒里运行的程序',
    properties: ['openFile'],
    filters: [{ name: '程序', extensions: ['exe'] }],
  });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('sandbox:launch', async (_e, programPath) => {
  if (!sandbox.available) return { ok: false, msg: '未检测到 Sandboxie-Plus，请先安装。' };
  const id = generateIdentity();
  if (!id || !id.machineGuid) {
    return { ok: false, msg: '身份生成未实现（generateIdentity 还没填）。' };
  }
  await sandbox.ensureBox(BOX);
  await sandbox.seedIdentity(BOX, toRegCommands(id));
  await sandbox.launch(BOX, programPath);
  return { ok: true, box: BOX, identity: id };
});

ipcMain.handle('sandbox:reset', async (_e, box) => {
  if (!sandbox.available) return { ok: false, msg: '未检测到 Sandboxie-Plus。' };
  await sandbox.reset(box || BOX);
  return { ok: true };
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
