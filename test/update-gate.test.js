'use strict';
// node test/update-gate.test.js —— 强制更新逻辑，无需联网/Electron。
const assert = require('assert');
const g = require('../src/update-gate');

let passed = 0;
function ok(name, cond) { assert.ok(cond, name); console.log('  ✓ ' + name); passed++; }

(async () => {
  console.log('版本比较：');
  ok('1.0.0 < 1.0.1', g.compareVersions('1.0.0', '1.0.1') === -1);
  ok('v2.0.0 > 1.9.9', g.compareVersions('v2.0.0', '1.9.9') === 1);
  ok('带后缀忽略：1.2.3-beta == 1.2.3', g.compareVersions('1.2.3-beta.1', '1.2.3') === 0);
  ok('非法版本 → null（不拦）', g.compareVersions('abc', '1.0.0') === null);

  console.log('\nversion.json 解析：');
  ok('别的产品的 feed 整份不认', g.parseFeed({ product: 'MochiMind', version: '9.9.9', minVersion: '9.9.9' }) === null);
  ok('minVersion 比 version 新 = 笔误，被丢弃',
    g.parseFeed({ product: 'MochiSandbox', version: '1.0.0', minVersion: '2.0.0' }).minVersion === null);
  ok('page 只认项目自己的地址',
    g.parseFeed({ version: '1.0.0', page: 'https://evil.example/x' }).page === g.DEFAULT_PAGE);

  console.log('\n拦截判定：');
  const feed = { version: '1.2.0', minVersion: '1.1.0', note: '', page: g.DEFAULT_PAGE };
  ok('比 minVersion 旧 → 拦', g.decide({ current: '1.0.0', fetched: feed }).blocked === true);
  ok('等于 minVersion → 不拦', g.decide({ current: '1.1.0', fetched: feed }).blocked === false);
  ok('没写 minVersion → 默认不拦（关闭）',
    g.decide({ current: '0.0.1', fetched: { version: '1.0.0', minVersion: null, page: g.DEFAULT_PAGE } }).blocked === false);
  ok('读不到也没记过 → 放行', g.decide({ current: '0.0.1', fetched: null, cached: null }).blocked === false);
  ok('读不到时沿用上次记住的（离线照拦）',
    g.decide({ current: '1.0.0', fetched: null, cached: feed }).blocked === true);

  console.log('\ncheck 读网站（注入假 fetch）：');
  const body = JSON.stringify({ product: 'MochiSandbox', version: '2.0.0', minVersion: '2.0.0' });
  const fakeFetch = async () => ({ ok: true, headers: { get: () => String(body.length) }, text: async () => body });
  let written = null;
  const r = await g.check({ url: g.DEFAULT_URL, current: '1.0.0', fetchImpl: fakeFetch, writeCache: (o) => { written = o; } });
  ok('读到更新的 minVersion → 拦', r.blocked === true && r.source === 'fetched');
  ok('成功读到后写入了缓存', written && written.feed.minVersion === '2.0.0');

  console.log(`\n通过 ${passed} 项。`);
})().catch((e) => { console.error('✗ ' + e.message); process.exit(1); });
