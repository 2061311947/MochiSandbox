'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { Sandbox } = require('./sandbox');
const { generateIdentity, toRegCommands } = require('./identity');
const gate = require('./update-gate');
const { createGateStore } = require('./update-store');

const sandbox = new Sandbox();
const BOX = 'MochiSandbox';

// 「Mochi 系列」小区块的链接白名单——渲染进程只能请求打开这几个地址。
const MOCHI_LINKS = new Set([
  'https://mochimind.cc/',
  'https://canvas.mochimind.cc/intro/',
  'https://mochimind.cc/browser/',
  'https://mochimind.cc/git/',
]);

let gateStore = null;
let gateState = null; // 非 null = 被最低版本拦住：不开主窗口
let mainWindow = null;
let gateWindow = null;

function createWindow() {
  if (gateState) return;
  mainWindow = new BrowserWindow({
    width: 560, height: 560,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

// 「需要更新」小窗：网站上的 minVersion 比当前版本新时，只开这一个窗口。
function openGate(state) {
  gateState = state;
  if (mainWindow) { mainWindow.close(); mainWindow = null; }
  if (gateWindow) { gateWindow.focus(); return; }
  gateWindow = new BrowserWindow({
    width: 460, height: 320, resizable: false, minimizable: false, maximizable: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  gateWindow.loadFile(path.join(__dirname, 'renderer', 'gate.html'));
  gateWindow.on('closed', () => { gateWindow = null; });
}

async function runCheck(current) {
  const r = await gate.check({
    url: gate.feedUrl(process.env.MOCHISANDBOX_VERSION_URL),
    current,
    readCache: () => gateStore.read(),
    writeCache: (o) => gateStore.write(o),
  });
  if (r.blocked && !gateState) openGate(r);
}

// ---------- IPC ----------
ipcMain.handle('sandbox:check', async () => ({ available: sandbox.available, installDir: sandbox.installDir }));

ipcMain.handle('sandbox:pick', async () => {
  const r = await dialog.showOpenDialog({
    title: '选择要在沙盒里运行的程序', properties: ['openFile'],
    filters: [{ name: '程序', extensions: ['exe'] }],
  });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('sandbox:launch', async (_e, programPath) => {
  if (!sandbox.available) return { ok: false, msg: '未检测到 Sandboxie-Plus，请先安装。' };
  const id = generateIdentity();
  if (!id || !id.machineGuid) return { ok: false, msg: '身份生成未实现。' };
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

// Mochi 系列链接：只放行白名单里的外部地址。
ipcMain.handle('open:external', async (_e, url) => {
  if (MOCHI_LINKS.has(url)) { await shell.openExternal(url); return { ok: true }; }
  return { ok: false };
});

// 更新窗口用的接口
ipcMain.handle('gate:info', async () => gateState || { blocked: false });
ipcMain.handle('gate:download', async () => {
  const p = gateState && gateState.page ? gateState.page : gate.DEFAULT_PAGE;
  await shell.openExternal(p); // page 已由 update-gate.safePage 校验过
  return { ok: true };
});
ipcMain.handle('gate:quit', async () => { app.quit(); });

// ---------- 启动 ----------
app.whenReady().then(() => {
  gateStore = createGateStore(path.join(app.getPath('userData'), 'update-gate.json'));
  const current = app.getVersion();
  const cached = gate.decideCached({ current, readCache: () => gateStore.read() }); // 先只看记住的，被拦就直接开更新窗口
  if (cached.blocked) openGate(cached);
  else { createWindow(); runCheck(current); }
  setInterval(() => runCheck(current), gate.CHECK_INTERVAL);
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
