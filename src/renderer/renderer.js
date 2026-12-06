'use strict';
const statusEl = document.getElementById('status');
const dropEl = document.getElementById('drop');
const logEl = document.getElementById('log');
const resetBtn = document.getElementById('reset');

function log(msg) { logEl.textContent = msg; }

// 看板娘匣宁：按状态切表情
const mascotEl = document.getElementById('mascot');
function setMascot(name) { if (mascotEl) mascotEl.src = '../../assets/mascot/' + name + '.png'; }

(async () => {
  const s = await window.mochi.checkSandboxie();
  if (s.available) {
    statusEl.textContent = '✓ 已检测到 Sandboxie-Plus：' + s.installDir;
    statusEl.style.color = 'var(--ok)';
    setMascot('xianing');
  } else {
    statusEl.textContent = '⚠ 未检测到 Sandboxie-Plus，请先安装后重启本程序。';
    statusEl.style.color = 'var(--warn)';
    setMascot('curious');
  }
})();

async function runProgram(programPath) {
  if (!programPath) return;
  log('正在生成随机身份并在盒子里启动…\n' + programPath);
  const r = await window.mochi.launch(programPath);
  if (r.ok) {
    log('已启动。本次盒子身份：\n' + JSON.stringify(r.identity, null, 2));
    setMascot('thumbsup');
  } else {
    log('启动失败：' + r.msg);
    setMascot('surprise');
  }
}

dropEl.addEventListener('click', async () => {
  const p = await window.mochi.pickProgram();
  runProgram(p);
});

['dragenter', 'dragover'].forEach((ev) =>
  dropEl.addEventListener(ev, (e) => { e.preventDefault(); dropEl.classList.add('hot'); }));
['dragleave', 'drop'].forEach((ev) =>
  dropEl.addEventListener(ev, (e) => { e.preventDefault(); dropEl.classList.remove('hot'); }));

dropEl.addEventListener('drop', (e) => {
  const f = e.dataTransfer.files[0];
  if (f && f.path) runProgram(f.path);
});

resetBtn.addEventListener('click', async () => {
  log('正在重置盒子…');
  const r = await window.mochi.reset();
  log(r.ok ? '盒子已重置，假身份已清空。' : '重置失败：' + r.msg);
  setMascot(r.ok ? 'seal' : 'surprise');
});

// Mochi 系列：用系统浏览器打开（主进程按白名单放行）
document.querySelectorAll('.series a').forEach((a) =>
  a.addEventListener('click', () => window.mochi.openExternal(a.dataset.url)));

// 打赏作者
document.getElementById('support').addEventListener('click', () =>
  window.mochi.openExternal('https://mochimind.cc/#support'));

// 设置：关闭行为
(async () => {
  const sel = document.getElementById('closeAction');
  const s = await window.mochi.getSettings();
  sel.value = s.closeAction || 'ask';
  sel.addEventListener('change', () => window.mochi.setSettings({ closeAction: sel.value }));
})();
