import { load, save, KEYS, today } from './store.js';
import { glossaryTranslate } from '../data/glossary.js';

const ENDPOINT = 'https://api.mymemory.translated.net/get';

export class QuotaError extends Error {
  constructor(msg) { super(msg || '今日免费翻译额度已用完'); this.name = 'QuotaError'; }
}

export const LANGS = [
  { code: 'en', label: '英语', short: 'EN' },
  { code: 'zh-CN', label: '中文', short: '中文' },
  { code: 'ja', label: '日语', short: 'JA' },
  { code: 'ko', label: '韩语', short: 'KO' },
  { code: 'de', label: '德语', short: 'DE' },
  { code: 'nl', label: '荷兰语', short: 'NL' },
  { code: 'fr', label: '法语', short: 'FR' },
  { code: 'es', label: '西班牙语', short: 'ES' },
  { code: 'ru', label: '俄语', short: 'RU' },
  { code: 'pt-PT', label: '葡萄牙语', short: 'PT' },
  { code: 'it', label: '意大利语', short: 'IT' },
  { code: 'ar', label: '阿拉伯语', short: 'AR' },
  { code: 'tr', label: '土耳其语', short: 'TR' },
  { code: 'vi', label: '越南语', short: 'VI' },
  { code: 'th', label: '泰语', short: 'TH' },
  { code: 'id', label: '印尼语', short: 'ID' },
  { code: 'hi', label: '印地语', short: 'HI' }
];

export function langLabel(code) {
  const l = LANGS.find(x => x.code === code);
  return l ? l.label : code;
}
export function langShort(code) {
  const l = LANGS.find(x => x.code === code);
  return l ? l.short : code;
}

export function detectLang(text) {
  if (/[\u4e00-\u9fff]/.test(text || '')) return 'zh-CN';
  if (/[\u3040-\u30ff]/.test(text || '')) return 'ja';
  if (/[\uac00-\ud7af]/.test(text || '')) return 'ko';
  return 'en';
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

export function decodeEntities(s) {
  if (!s) return '';
  return String(s).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, g) => {
    if (g[0] === '#') {
      const n = g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      return isNaN(n) ? m : String.fromCodePoint(n);
    }
    return ENT[g] != null ? ENT[g] : m;
  });
}

// ── 缓存 ──
let cache = null;
function getCache() {
  if (!cache) cache = load(KEYS.cache, {});
  return cache;
}
let cacheDirty = false;
function cacheGet(k) {
  const c = getCache()[k];
  return c && c.t != null ? c.t : null;
}
function cacheSet(k, t) {
  const c = getCache();
  c[k] = { t, ts: Date.now() };
  cacheDirty = true;
  const keys = Object.keys(c);
  if (keys.length > 900) {
    keys.sort((a, b) => (c[a].ts || 0) - (c[b].ts || 0));
    for (const k2 of keys.slice(0, keys.length - 700)) delete c[k2];
  }
  save(KEYS.cache, c);
}
export function clearCache() {
  cache = {};
  save(KEYS.cache, {});
}

// ── 用量统计 ──
export function getUsage() {
  const u = load(KEYS.usage, { date: today(), chars: 0, calls: 0 });
  if (u.date !== today()) return { date: today(), chars: 0, calls: 0 };
  return u;
}
function addUsage(chars, calls) {
  const u = getUsage();
  u.chars += chars;
  u.calls += calls || 0;
  save(KEYS.usage, u);
}

// ── 设置 ──
export function getSettings() {
  return Object.assign({ email: '', target: 'en', psm: 11, ocrKey: '' }, load(KEYS.settings, {}));
}
export function setSettings(s) {
  save(KEYS.settings, Object.assign(getSettings(), s));
}

const enc = new TextEncoder();
function nbytes(s) { return enc.encode(s).length; }

// 按句子切块，单块不超过 maxBytes（MyMemory 单次上限 500 字节）
export function chunkText(text, maxBytes = 420) {
  const clean = String(text || '').replace(/\r/g, '').trim();
  if (!clean) return [];
  if (nbytes(clean) <= maxBytes) return [clean];
  const pieces = clean.match(/[^.!?。！？;；\n]+[.!?。！？;；]?\s*|\n/g) || [clean];
  const out = [];
  let cur = '';
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  for (let p of pieces) {
    if (p === '\n') { push(); continue; }
    if (nbytes(p) > maxBytes) {
      push();
      // 长句按词/字继续切
      let rest = p;
      while (nbytes(rest) > maxBytes) {
        let cut = rest.length;
        while (cut > 1 && nbytes(rest.slice(0, cut)) > maxBytes) {
          cut = Math.max(1, Math.floor(cut * 0.9));
        }
        // 尽量在空格处断开
        const sp = rest.lastIndexOf(' ', cut);
        if (sp > cut * 0.6) cut = sp + 1;
        out.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut);
      }
      if (rest.trim()) cur = rest;
      continue;
    }
    if (nbytes(cur + p) > maxBytes) { push(); cur = p; }
    else cur += p;
  }
  push();
  return out.filter(Boolean);
}

async function callApi(q, from, to, email) {
  const u = new URL(ENDPOINT);
  u.searchParams.set('q', q);
  u.searchParams.set('langpair', from + '|' + to);
  if (email) u.searchParams.set('de', email);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  let res;
  try {
    res = await fetch(u.toString(), { signal: ctl.signal });
  } catch (e) {
    throw new Error('网络不通，请检查网络连接');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error('翻译服务返回 ' + res.status);
  let json;
  try { json = await res.json(); } catch (e) { throw new Error('翻译服务返回格式异常'); }
  const t = decodeEntities(json && json.responseData && json.responseData.translatedText || '');
  if (json && (json.quotaFinished || (json.responseStatus && json.responseStatus !== 200))) {
    if (/QUOTA|MYMEMORY WARNING/i.test(t) || json.quotaFinished) throw new QuotaError();
    throw new Error(t || '翻译失败');
  }
  if (/MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE PAIR/i.test(t)) {
    if (/QUOTA|ALL AVAILABLE FREE/i.test(t)) throw new QuotaError();
    throw new Error(t);
  }
  return t;
}

// 单人份翻译：text → {text, from, cached, offline}
export async function translateText(text, from, to, opts = {}) {
  const src = String(text || '').trim();
  if (!src) return { text: '', from, offline: false, cached: false };
  const settings = getSettings();
  const email = opts.email != null ? opts.email : settings.email;
  const key = from + '|' + to + '|' + src;
  const hit = cacheGet(key);
  if (hit != null) return { text: hit, from, cached: true, offline: false };

  const chunks = chunkText(src);
  const out = [];
  let cachedCount = 0;
  for (let i = 0; i < chunks.length; i++) {
    if (opts.onProgress) opts.onProgress(i / chunks.length, chunks.length);
    const ck = from + '|' + to + '|' + chunks[i];
    const ch = cacheGet(ck);
    if (ch != null) { out.push(ch); cachedCount++; continue; }
    const t = await callApi(chunks[i], from, to, email);
    cacheSet(ck, t);
    addUsage(chunks[i].length, 1);
    out.push(t);
    if (i < chunks.length - 1) await sleep(opts.gap != null ? opts.gap : 180);
  }
  const joined = joinChunks(out, src);
  cacheSet(key, joined);
  return { text: joined, from, cached: cachedCount === chunks.length, offline: false };
}

function joinChunks(parts, src) {
  if (parts.length === 1) return parts[0];
  const wantBreak = /\n/.test(src);
  return parts.join(wantBreak ? '\n' : ' ');
}

export function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// 逐行翻译（图纸用），带进度与限流
export async function translateLines(lines, from, to, opts = {}) {
  const settings = getSettings();
  const email = opts.email != null ? opts.email : settings.email;
  const limit = opts.limit || 60;
  const list = lines.slice(0, limit);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    if (opts.onProgress) opts.onProgress(i / list.length, i, list.length);
    if (opts.shouldStop && opts.shouldStop()) { out.push({ src: list[i], dst: '', state: 'stopped' }); continue; }
    const src = list[i];
    const key = from + '|' + to + '|' + src;
    const hit = cacheGet(key);
    if (hit != null) { out.push({ src, dst: hit, state: 'cached' }); continue; }
    try {
      const parts = chunkText(src, 420);
      const rs = [];
      for (const p of parts) {
        const t = await callApi(p, from, to, email);
        cacheSet(from + '|' + to + '|' + p, t);
        addUsage(p.length, 1);
        rs.push(t);
        if (parts.length > 1) await sleep(150);
      }
      const dst = rs.join(' ');
      cacheSet(key, dst);
      out.push({ src, dst, state: 'ok' });
    } catch (e) {
      if (e instanceof QuotaError) {
        out.push({ src, dst: '', state: 'quota' });
        for (let j = i + 1; j < list.length; j++) out.push({ src: list[j], dst: '', state: 'quota' });
        break;
      }
      out.push({ src, dst: '', state: 'error', error: e.message });
    }
    await sleep(opts.gap != null ? opts.gap : 140);
  }
  if (opts.onProgress) opts.onProgress(1, list.length, list.length);
  return out;
}

// 离线术语翻译（无网络兜底）
export function offlineTranslate(text, from) {
  const dir = from === 'en' ? 'en2zh' : 'zh2en';
  const r = glossaryTranslate(text, dir);
  return r;
}

// 朗读（WebKit 支持则用系统语音）
export function speak(text, lang) {
  try {
    if (!window.speechSynthesis) return false;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'zh-CN' ? 'zh-CN' : (lang || 'en-US');
    u.rate = 0.95;
    const voices = speechSynthesis.getVoices ? speechSynthesis.getVoices() : [];
    if (voices && voices.length) {
      const want = lang === 'zh-CN' ? /zh|Chinese/i : /en|English/i;
      const v = voices.find(x => want.test(x.lang) || want.test(x.name));
      if (v) u.voice = v;
    }
    speechSynthesis.speak(u);
    return true;
  } catch (e) {
    return false;
  }
}
