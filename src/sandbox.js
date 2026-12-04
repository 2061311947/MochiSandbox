'use strict';
// Sandboxie-Plus 封装层。
//
// 设计原则：我们自己不碰真实注册表、不注入 DLL。所有对「机器身份」的改写，
// 都是在盒子里执行 reg add —— 因为 Sandboxie 的注册表是写时复制的，盒子里
// 的写入只落到盒子的虚拟副本，真实 HKLM 一个字都不动。盒子重置后假身份即消失。
//
// 命令执行层 (run) 是可注入的：默认用 child_process 调真实的 Start.exe，
// 测试时注入一个假的 run 就能在没装 Sandboxie 的机器上验证“生成了哪些命令”。

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const INSTALL_CANDIDATES = [
  'C:\\Program Files\\Sandboxie-Plus',
  'C:\\Program Files\\Sandboxie',
  path.join(process.env['ProgramFiles(x86)'] || '', 'Sandboxie-Plus'),
];

// 找到 Sandboxie-Plus 的安装目录（含 Start.exe）。找不到返回 null。
function findInstall() {
  for (const dir of INSTALL_CANDIDATES) {
    if (dir && fs.existsSync(path.join(dir, 'Start.exe'))) return dir;
  }
  return null;
}

// 默认执行器：调真实 exe，resolve 成 { code, stdout, stderr }。
function defaultRun(exe, args) {
  return new Promise((resolve) => {
    execFile(exe, args, { windowsHide: true }, (err, stdout, stderr) => {
      resolve({ code: err ? (err.code ?? 1) : 0, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

class Sandbox {
  // opts.installDir  覆盖安装目录（测试用）
  // opts.run         覆盖命令执行器（测试用）
  constructor(opts = {}) {
    this.installDir = opts.installDir || findInstall();
    this.run = opts.run || defaultRun;
  }

  get available() {
    return !!this.installDir;
  }

  _start() {
    if (!this.installDir) throw new Error('未检测到 Sandboxie-Plus，请先安装。');
    return path.join(this.installDir, 'Start.exe');
  }

  _sbieIni() {
    return path.join(this.installDir, 'SbieIni.exe');
  }

  // 创建/配置一个盒子（通过 SbieIni 往全局 INI 写入这个盒子的设置，再 /reload 生效）。
  async ensureBox(box, settings = {}) {
    const defaults = {
      Enabled: 'y',
      BlockNetworkFiles: 'y', // 隐私默认：禁止盒内程序读取盒外真实文件网络路径
      AutoDelete: 'n',        // 重置由我们显式控制
    };
    const all = { ...defaults, ...settings };
    for (const [key, val] of Object.entries(all)) {
      await this.run(this._sbieIni(), ['set', box, key, String(val)]);
    }
    await this.run(this._start(), ['/reload']);
  }

  // 在盒子里执行一条 reg add，写入盒子的虚拟注册表（不碰真实系统）。
  async _regAdd(box, keyPath, valueName, type, data) {
    const args = [
      `/box:${box}`, '/wait', '/hide_window',
      'reg', 'add', keyPath, '/v', valueName, '/t', type, '/d', String(data), '/f',
    ];
    return this.run(this._start(), args);
  }

  // 把一组 identity 命令（来自 identity.js 的 toRegCommands）逐条写入盒子虚拟注册表。
  async seedIdentity(box, regCommands) {
    const results = [];
    for (const c of regCommands) {
      results.push(await this._regAdd(box, c.key, c.name, c.type, c.data));
    }
    return results;
  }

  // 读回盒子里的某个注册表值（验证用）。
  async readBoxValue(box, keyPath, valueName) {
    const args = [`/box:${box}`, '/wait', '/hide_window', 'reg', 'query', keyPath, '/v', valueName];
    return this.run(this._start(), args);
  }

  // 在盒子里启动目标程序。
  async launch(box, programPath, programArgs = []) {
    return this.run(this._start(), [`/box:${box}`, programPath, ...programArgs]);
  }

  // 重置盒子：删光盒内所有文件和虚拟注册表，假身份随之消失。
  async reset(box) {
    return this.run(this._start(), [`/box:${box}`, '/wait', 'delete_sandbox_silent']);
  }
}

module.exports = { Sandbox, findInstall };
