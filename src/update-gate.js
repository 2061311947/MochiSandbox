'use strict';
// 强制更新（最低版本）：网站上的 version.json（https://mochimind.cc/sandbox/version.json）写了 minVersion，
// 比它旧的麻薯沙盒就不能再用了，只显示「需要更新」小窗（窗口、定时检查、IPC 在 main.js）。
// 做法照搬 MochiGit 的 update-gate.js，去掉了商店相关逻辑（麻薯沙盒不上商店）。
//
// 这个文件只管：比较版本号、读 version.json、整理上次记住的结果、算出要不要拦。不碰 Electron，node 单元测试直接 require。
// - 请求：一次普通 GET，6 秒超时；只带「MochiSandbox/版本号」的 User-Agent 和 Accept。Node fetch：无 cookie、不带 token/账号/本机数据。
// - 记住：每次成功读到的结果存进 userData/update-gate.json；离线时照样按它拦；
//   网站读不到、也从来没读到过 → 放行（第一次打开没网也能用，不能把人锁在外面）。
// - 防手误：minVersion 比同一文件里的 version 还新就不认——否则一个笔误会把所有人（含离线的）都拦死。
// - 版本号只认「主.次.修订」（可带 v 前缀；-beta.1、+build 后缀只认格式，比较时忽略）。写错格式 = 没写 = 不拦。

const fs = require('fs');
const { fileURLToPath } = require('url');

const DEFAULT_URL = 'https://mochimind.cc/sandbox/version.json';
// 「下载新版本」打开的页面。mochimind.cc/sandbox/ 介绍页暂未上线，先指向仓库 Releases（真实存在）。
const DEFAULT_PAGE = 'https://github.com/2061311947/MochiSandbox/releases';
const PAGE_PREFIXES = [
  'https://github.com/2061311947/MochiSandbox/',
  'https://mochimind.cc/', 'https://www.mochimind.cc/',
  'https://github.com/2061311947/MochiMind-site/',
];
const CHECK_INTERVAL = 6 * 3600 * 1000; // 启动一次，之后每 6 小时
const FETCH_TIMEOUT = 6000;
const MAX_BYTES = 64 * 1024;
const MAX_NOTE = 200;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

// ---------- 版本号 ----------
const VERSION_RE = /^v?(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/i;

function parseVersion(v) {
  if (typeof v !== 'string' || v.length > 64) return null;
  const m = VERSION_RE.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function normVersion(v) {
  const p = parseVersion(v);
  return p ? p.join('.') : null;
}
// a 比 b 旧 → -1，一样 → 0，更新 → 1；有一个不合法 → null（调用方当「不拦」）
function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  return 0;
}

// ---------- version.json ----------
function safePage(u) {
  if (typeof u !== 'string' || !u.trim() || u.length > 500) return DEFAULT_PAGE;
  try {
    const x = new URL(u.trim());
    if (x.username || x.password) return DEFAULT_PAGE;
    return PAGE_PREFIXES.some((p) => x.href.startsWith(p)) ? x.href : DEFAULT_PAGE;
  } catch {
    return DEFAULT_PAGE;
  }
}
function cleanNote(s) {
  if (typeof s !== 'string') return '';
  return s.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim().slice(0, MAX_NOTE);
}
// → { version, minVersion, note, page }；格式不对 → null（当没读到，沿用上次记住的）
function parseFeed(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.product !== undefined && raw.product !== 'MochiSandbox') return null; // 放错别的产品的 version.json：整份不认
  const version = normVersion(raw.version);
  if (!version) return null;
  const floor = (v) => {
    const n = normVersion(v);
    return n && compareVersions(n, version) <= 0 ? n : null; // 比 version 新 = 笔误，不认
  };
  return { version, minVersion: floor(raw.minVersion), note: cleanNote(raw.minVersionNote), page: safePage(raw.page) };
}
function toCache(feed, now = Date.now()) {
  return {
    v: 1,
    checkedAt: new Date(now).toISOString(),
    feed: { version: feed.version, minVersion: feed.minVersion, minVersionNote: feed.note, page: feed.page },
  };
}
function fromCache(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
  return parseFeed(raw.feed);
}

// ---------- 要不要拦 ----------
function decide({ current, fetched, cached }) {
  const feed = fetched || cached || null;
  const required = feed ? feed.minVersion || null : null;
  const blocked = !!required && compareVersions(current, required) === -1;
  return {
    blocked,
    source: fetched ? 'fetched' : cached ? 'cached' : 'none',
    current: String(current || ''),
    required: blocked ? required : null,
    note: blocked && feed ? feed.note : '',
    page: feed ? feed.page : DEFAULT_PAGE,
  };
}
// 启动时先只看记住的结果（同步、不联网）
function decideCached({ current, readCache }) {
  let cached = null;
  try { cached = fromCache(readCache ? readCache() : null); } catch { cached = null; }
  return decide({ current, fetched: null, cached });
}

// ---------- 读网站 ----------
function feedUrl(override) {
  if (!override) return DEFAULT_URL;
  try {
    const u = new URL(String(override));
    if (u.protocol === 'https:' || u.protocol === 'file:' || (u.protocol === 'http:' && LOOPBACK.has(u.hostname))) return u.href;
  } catch { /* 不是网址 */ }
  return DEFAULT_URL;
}
async function fetchFeed(url, { current = '', fetchImpl = fetch, timeout = FETCH_TIMEOUT } = {}) {
  const u = new URL(url);
  let text;
  if (u.protocol === 'file:') {
    text = await fs.promises.readFile(fileURLToPath(u), 'utf8');
  } else {
    const res = await fetchImpl(u.href, {
      headers: { 'User-Agent': 'MochiSandbox/' + current, Accept: 'application/json' },
      signal: AbortSignal.timeout(timeout),
    });
    if (!res.ok) throw new Error('网站返回 ' + res.status);
    const len = Number(res.headers && res.headers.get ? res.headers.get('content-length') : 0);
    if (len > MAX_BYTES) throw new Error('version.json 太大');
    text = await res.text();
  }
  if (text.length > MAX_BYTES) throw new Error('version.json 太大');
  let raw;
  try { raw = JSON.parse(text.replace(/^﻿/, '')); } catch { throw new Error('version.json 不是合法 JSON'); }
  const feed = parseFeed(raw);
  if (!feed) throw new Error('version.json 格式不对');
  return feed;
}
// 检查一次：读网站（读到就记）→ 和记住的一起算要不要拦。不抛错；读不到时结果带 error（仅日志/测试用）
async function check({ url = DEFAULT_URL, current, readCache, writeCache, fetchImpl, timeout, now } = {}) {
  let cached = null;
  try { cached = fromCache(readCache ? readCache() : null); } catch { cached = null; }
  let fetched = null;
  let error = '';
  try { fetched = await fetchFeed(url, { current, fetchImpl, timeout }); } catch (err) { error = (err && err.message) || String(err); }
  if (fetched && writeCache) { try { writeCache(toCache(fetched, now)); } catch { /* 写不进也没关系 */ } }
  const r = decide({ current, fetched, cached });
  return error ? { ...r, error } : r;
}

module.exports = {
  DEFAULT_URL, DEFAULT_PAGE, CHECK_INTERVAL, FETCH_TIMEOUT,
  parseVersion, normVersion, compareVersions, safePage, parseFeed,
  toCache, fromCache, decide, decideCached, feedUrl, fetchFeed, check,
};
