'use strict';
(async () => {
  const info = await window.mochi.gateInfo();
  const noteEl = document.getElementById('note');
  if (info && info.required) noteEl.textContent = (info.note ? info.note + ' ' : '') + '（需要 ' + info.required + ' 或更高）';
  document.getElementById('download').addEventListener('click', () => window.mochi.gateDownload());
  document.getElementById('quit').addEventListener('click', () => window.mochi.gateQuit());
})();
