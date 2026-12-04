'use strict';
// 无需安装 Sandboxie 即可运行：node test/identity.test.js
// 注入一个假的 run，记录所有被调用的命令，再对命令做断言。

const assert = require('assert');
const { Sandbox } = require('../src/sandbox');
const { generateIdentity, toRegCommands } = require('../src/identity');

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  console.log('  ✓ ' + name);
  passed++;
}

(async () => {
  // 记录执行器收到的每条命令。
  const calls = [];
  const run = async (exe, args) => { calls.push({ exe, args }); return { code: 0, stdout: '', stderr: '' }; };
  const box = new Sandbox({ installDir: 'C:\\Program Files\\Sandboxie-Plus', run });

  console.log('沙盒封装层：');
  const sampleId = {
    machineGuid: '11111111-2222-3333-4444-555555555555',
    computerName: 'DESKTOP-ABC123', productId: '00000-00000-00000-00000', installDate: 1700000000,
  };
  await box.seedIdentity('TestBox', toRegCommands(sampleId));

  const regCalls = calls.filter((c) => c.args.includes('reg') && c.args.includes('add'));
  ok('每条身份写入都带 /box 前缀（走盒子虚拟注册表）',
    regCalls.length > 0 && regCalls.every((c) => c.args.some((a) => a.startsWith('/box:'))));
  ok('没有任何命令绕过盒子直接改真实注册表',
    !calls.some((c) => c.exe.toLowerCase().endsWith('reg.exe')));
  ok('MachineGuid 被写入',
    regCalls.some((c) => c.args.includes('MachineGuid') && c.args.includes(sampleId.machineGuid)));

  calls.length = 0;
  await box.reset('TestBox');
  ok('重置调用 delete_sandbox_silent',
    calls.some((c) => c.args.includes('delete_sandbox_silent') && c.args.includes('/box:TestBox')));

  // —— 身份生成（填完 TODO(human) 后才会通过）——
  console.log('\n身份生成：');
  const id = generateIdentity();
  if (!id) {
    console.log('  … generateIdentity 尚未实现，跳过身份校验。');
  } else {
    ok('machineGuid 是标准 GUID 格式',
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id.machineGuid));
    ok('computerName ≤15 字符且只含 A-Z0-9-',
      id.computerName.length <= 15 && /^[A-Z0-9-]+$/.test(id.computerName));
    ok('productId 是 5×5 分组',
      /^\d{5}-\d{5}-\d{5}-\d{5}$/.test(id.productId));
    ok('installDate 在过去（不是当前/未来）',
      id.installDate < Math.floor(Date.now() / 1000));
    const a = generateIdentity(), b = generateIdentity();
    ok('两次生成的 machineGuid 不同（确实随机）', a.machineGuid !== b.machineGuid);
  }

  console.log(`\n通过 ${passed} 项。`);
})().catch((e) => { console.error('✗ ' + e.message); process.exit(1); });
