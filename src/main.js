'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const { Sandbox } = require('./sandbox');
const { generateIdentity, toRegCommands } = require('./identity');
const gate = require('./update-gate');
const { createGateStore } = require('./update-store');

const sandbox = new Sandbox();
const BOX = 'MochiSandbox';
const ICON = path.join(__dirname, '..', 'assets', 'icon.png');

// 「Mochi 系列」和「打赏作者」——渲染进程只能请求打开这几个地址。
const EXTERNAL_LINKS = new Set([
  'https://mochimind.cc/',
  'https://canvas.mochimind.cc/intro/',
  'https://mochimind.cc/browser/',
  'https://mochimind.cc/git/',
  'https://mochimind.cc/#support', // 打赏作者
]);

let gateStore = null;
let settingsStore = null;
let gateState = null;
let mainWindow = null;
let gateWindow = null;
let tray = null;

const DEFAULT_SETTINGS = { closeAction: 'ask' }; // ask | tray | quit
function loadSettings() {
  const raw = settingsStore && settingsStore.read();
  const s = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
  if (!['ask', 'tray', 'quit'].includes(s.closeAction)) s.closeAction = 'ask';
  return s;
}
function saveSettings(patch) {
  settingsStore.write({ ...loadSettings(), ...patch });
}

function createWindow() {
  if (gateState) return;
  mainWindow = new BrowserWindow({
    width: 560, height: 620,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.on('close', onMainClose);
  mainWindow.on('closed', () => { mainWindow = null; });
}

// 点关闭：按设置决定「最小化到托盘 / 退出 / 每次询问」。
function onMainClose(e) {
  if (app.isQuitting) return;
  const s = loadSettings();
  if (s.closeAction === 'quit') { app.isQuitting = true; return; } // 直接退出：放行关闭并真正退出
  e.preventDefault();
  if (s.closeAction === 'tray') { mainWindow.hide(); return; }
  // ask：弹选择，可记住
  dialog.showMessageBox(mainWindow, {
    type: 'question',
    buttons: ['最小化到托盘', '退出'],
    defaultId: 0, cancelId: 0,
    checkboxLabel: '记住我的选择',
    message: '关闭 麻薯沙盒',
    detail: '最小化到托盘后程序在后台继续运行，可从托盘图标重新打开。',
  }).then(({ response, checkboxChecked }) => {
    const quit = response === 1;
    if (checkboxChecked) saveSettings({ closeAction: quit ? 'quit' : 'tray' });
    if (quit) { app.isQuitting = true; app.quit(); } else mainWindow.hide();
  });
}

function showMain() {
  if (gateState) return;
  if (!mainWindow) createWindow();
  else { mainWindow.show(); mainWindow.focus(); }
}

function createTray() {
  try {
    const img = nativeImage.createFromPath(ICON);
    tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
    tray.setToolTip('麻薯沙盒');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开 麻薯沙盒', click: showMain },
      { type: 'separator' },
      { label: '退出', click: () => { app.isQuitting = true; app.quit(); } },
    ]));
    tray.on('click', showMain);
  } catch { /* 托盘建不起来（极少见）就算了，不影响主功能 */ }
}

function openGate(state) {
  gateState = state;
  if (mainWindow) { mainWindow.removeListener('close', onMainClose); mainWindow.close(); mainWindow = null; }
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
    current, readCache: () => gateStore.read(), writeCache: (o) => gateStore.write(o),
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
ipcMain.handle('open:external', async (_e, url) => {
  if (EXTERNAL_LINKS.has(url)) { await shell.openExternal(url); return { ok: true }; }
  return { ok: false };
});
ipcMain.handle('settings:get', async () => loadSettings());
ipcMain.handle('settings:set', async (_e, patch) => { saveSettings(patch || {}); return loadSettings(); });

ipcMain.handle('gate:info', async () => gateState || { blocked: false });
ipcMain.handle('gate:download', async () => {
  await shell.openExternal(gateState && gateState.page ? gateState.page : gate.DEFAULT_PAGE);
  return { ok: true };
});
ipcMain.handle('gate:quit', async () => { app.isQuitting = true; app.quit(); });

// ---------- 启动 ----------
app.whenReady().then(() => {
  gateStore = createGateStore(path.join(app.getPath('userData'), 'update-gate.json'));
  settingsStore = createGateStore(path.join(app.getPath('userData'), 'settings.json'));
  const current = app.getVersion();
  const cached = gate.decideCached({ current, readCache: () => gateStore.read() });
  if (cached.blocked) { openGate(cached); return; }
  createTray();
  createWindow();
  runCheck(current);
  setInterval(() => runCheck(current), gate.CHECK_INTERVAL);
});

// 托盘常驻：窗口全关（隐藏到托盘）不退出；真正退出走 app.isQuitting。
app.on('window-all-closed', () => { if (process.platform === 'darwin') return; if (app.isQuitting) app.quit(); });
app.on('before-quit', () => { app.isQuitting = true; });
