'use strict';
// 身份层：定义「一台机器的身份」由哪些注册表值构成，以及如何生成一份随机身份。
//
// 覆盖范围（注册表可见、Sandboxie 写时复制能隔离的部分）：
//   - MachineGuid   软件最常用来“认出这台电脑”的全局唯一 ID
//   - 计算机名      ComputerName / ActiveComputerName
//   - Windows 安装日期、ProductId
//   - 区域语言（可按需扩展）
// 覆盖不了（不走注册表，本工具老实承认）：网卡 MAC、主板/BIOS 序列号(SMBIOS)、CPUID。

const crypto = require('crypto');

// —— 给人类实现 generateIdentity 用的小工具 ——

// 随机十六进制字符串，n 个字符（小写）。
function randHex(n) {
  return crypto.randomBytes(Math.ceil(n / 2)).toString('hex').slice(0, n);
}
// [min, max] 闭区间随机整数。
function randInt(min, max) {
  return min + Math.floor((crypto.randomBytes(4).readUInt32BE(0) / 0x100000000) * (max - min + 1));
}
// 从数组里随机取一个。
function pick(arr) {
  return arr[randInt(0, arr.length - 1)];
}
// 标准格式的随机 UUID（8-4-4-4-12），MachineGuid 就长这样。
function randGuid() {
  return crypto.randomUUID();
}

// 给计算机名用的词库——拼出来要像普通家用机，别太扎眼。
const NAME_WORDS = ['DESKTOP', 'LAPTOP', 'PC', 'HOME', 'WIN'];

/**
 * 生成一份随机机器身份。返回对象字段：
 *   machineGuid  {string}  形如 "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
 *   computerName {string}  Windows 计算机名，≤15 字符、只含 A-Z0-9-
 *   productId    {string}  形如 "XXXXX-XXXXX-XXXXX-XXXXX"
 *   installDate  {number}  Windows 安装日期，Unix 秒（过去 1~4 年内的某个时间点）
 *
 * 取向：像一台普通的、已存在一段时间的家用机，而不是刚出厂/全随机的机器。
 */
function generateIdentity() {
  const grp = () => String(randInt(0, 99999)).padStart(5, '0'); // 5 位数字分组
  const daysAgo = randInt(365, 365 * 4);                        // 过去 1~4 年
  return {
    machineGuid: randGuid(),
    computerName: pick(NAME_WORDS) + '-' + randHex(6).toUpperCase(), // 如 DESKTOP-3F9A1C，≤15 字符
    productId: [grp(), grp(), grp(), grp()].join('-'),
    installDate: Math.floor(Date.now() / 1000) - daysAgo * 86400,
  };
}

// 把一份身份对象翻译成「要在盒子里执行的 reg add 列表」。
// 每条 { key, name, type, data }，由 sandbox.seedIdentity 逐条写入盒子虚拟注册表。
function toRegCommands(id) {
  const NT = 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion';
  const CN = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\ComputerName';
  return [
    { key: 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', name: 'MachineGuid', type: 'REG_SZ', data: id.machineGuid },
    { key: `${CN}\\ComputerName`, name: 'ComputerName', type: 'REG_SZ', data: id.computerName },
    { key: `${CN}\\ActiveComputerName`, name: 'ComputerName', type: 'REG_SZ', data: id.computerName },
    { key: NT, name: 'ProductId', type: 'REG_SZ', data: id.productId },
    { key: NT, name: 'InstallDate', type: 'REG_DWORD', data: id.installDate },
  ];
}

module.exports = {
  generateIdentity, toRegCommands,
  randHex, randInt, pick, randGuid, NAME_WORDS,
};
