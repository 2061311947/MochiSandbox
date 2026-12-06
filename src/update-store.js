'use strict';
// update-gate 记住上次结果用的小存储：就是一个 JSON 文件读写。
// 做成工厂（传入文件路径）是为了能用 node 直接单元测试，不依赖 Electron 的 userData。
const fs = require('fs');

function createGateStore(file) {
  return {
    read() { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } },
    write(obj) { try { fs.writeFileSync(file, JSON.stringify(obj, null, 2)); } catch { /* 写不进：磁盘满/没权限，下次再记 */ } },
  };
}

module.exports = { createGateStore };
