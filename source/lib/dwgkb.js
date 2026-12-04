// 资料库查询：把图上认出来的文字 → 命中的知识条目
import { KB_ALL } from '../data/dwgkb.js';
import { guessForm } from './wordform.js';

const byLen = KB_ALL.map(e => ({ e, n: (e.re.source || '').length }));

// 带兜底的查询：词表没命中就用词形判断，永远能给出一个说法
export function explainWithFallback(text) {
  const t = String(text || '').trim();
  let hits = lookup(t);
  if (hits.length) return { hits, form: null, covered: 'kb' };

  // 词骨架：把数字、单位、标点剥掉，只留文字骨架再去查
  // 例：PREHEAT 100C → PREHEAT；WELD NO. 12 → WELD NO；CURRENT 90-120A → CURRENT A
  const bones = skeleton(t);
  for (const b of bones) {
    const h = lookup(b);
    if (h.length) return { hits: h, form: null, covered: 'bone', bone: b };
  }

  const form = guessForm(t);
  return { hits: [], form, covered: form ? 'form' : 'none' };
}

// 生成「词骨架」候选：去掉数值、单位、编号后剩下的词
function skeleton(t) {
  const out = [];
  const stripped = t
    .replace(/\d+(\.\d+)?\s*[-–—~]\s*\d+(\.\d+)?/g, ' ')   // 90-120
    .replace(/\d+(\.\d+)?/g, ' ')                              // 100 / 99.99
    .replace(/[%°℃]/g, ' ')
    .replace(/[^A-Za-z\u4e00-\u9fff\s\/.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped && stripped !== t) {
    out.push(stripped);
    // 再退一步：只保留纯字母词（去掉 NO. / MAX 之类）
    const words = stripped.split(/[\s\/.]+/).filter(w => w.length >= 2);
    if (words.length > 1) out.push(words.join(' '));
    for (const w of words) if (w.length >= 3) out.push(w);
  }
  // 带冒号/等号的：SLOPE 1:100 → SLOPE
  const m = t.match(/^([A-Za-z][A-Za-z\s]{2,})\s*[:=]/);
  if (m) out.push(m[1].trim());
  return [...new Set(out)].filter(Boolean);
}

// 覆盖率统计：词表 / 词形 / 都没覆盖
export function coverage(items) {
  let kb = 0, form = 0, none = 0, bones = 0;
  const missing = new Map();
  for (const it of items || []) {
    const t = String(it.text || '').trim();
    if (!t) continue;
    const hits = lookup(t);
    if (hits.length) { kb++; continue; }
    if (skeleton(t).some(b => lookup(b).length)) { kb++; continue; }
    bones++;
    const f = guessForm(t);
    if (f) { form++; continue; }
    none++;
    missing.set(t, (missing.get(t) || 0) + 1);
  }
  const list = [...missing.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => ({ t, n }));
  const total = kb + form + none;
  return {
    kb, form, none, total, bones,
    pct: total ? Math.round((kb + form) / total * 100) : 0,          // 统称覆盖（含兜底）
    realPct: total ? Math.round(kb / total * 100) : 0,               // 真有解释的比例
    missing: list
  };
}

export function lookup(text) {
  const t = String(text || '').trim();
  if (!t) return [];
  const out = [];
  for (const e of KB_ALL) {
    try {
      // 去掉 g 标志，避免多行匹配时 lastIndex 污染
      const re = e.re.global ? new RegExp(e.re.source, e.re.flags.replace('g', '')) : e.re;
      if (re.test(t)) out.push(e);
    } catch (err) { /* 单条正则出错不影响整体 */ }
  }
  return out;
}

// 命中条目 → 图的分类（对应 dwgparse 的 CATS）
const CAT_MAP = {
  'w-': 'weld', 'wa-': 'weld', 'ws-': 'weld', 'p': 'weld', 'g-': 'size', 'j-': 'weld',
  'sec-': 'mat', 'pi-': 'line', 'v-': 'tag', 'i-': 'tag',
  'h-': 'note', 'l-': 'note', 'm-': 'title', 'd-r': 'elev', 'd-sr': 'elev', 'd-dia': 'size',
  'd-tol': 'size', 'd-angle': 'size', 'q-': 'note', 's-': 'mat'
};

export function catOf(entry) {
  const id = entry.id || '';
  for (const k of Object.keys(CAT_MAP)) if (id.startsWith(k)) return CAT_MAP[k];
  return 'note';
}

// 主分类：先查库，查不到再交给旧的规则
export function classifyByKb(text) {
  const hits = lookup(text);
  if (!hits.length) return null;
  // 优先级：管线号 > 焊接 > 材料/型材 > 尺寸 > 位号 > 其他
  const order = ['pi-', 'w-', 'wa-', 'ws-', 'j-', 'g-', 'sec-', 's-', 'v-', 'i-', 'd-', 'm-', 'q-', 'h-', 'l-'];
  for (const p of order) {
    const h = hits.find(x => x.id.startsWith(p));
    if (h) return catOf(h);
  }
  return catOf(hits[0]);
}

// 给单条文字生成解释（最多取 3 条，避免刷屏）
export function explain(text, limit = 3) {
  return lookup(text).slice(0, limit);
}

// 整批：把 OCR 结果转成带解释的清单
export function explainAll(items, limit = 2) {
  return (items || []).map(it => {
    const hits = explain(it.text, limit);
    return { text: it.text, conf: it.conf, box: it.box, hits, known: hits.length > 0 };
  });
}

// 汇总命中的知识类别，用于报告顶部
export function digest(items, opt = {}) {
  const minConf = opt.minConf == null ? 70 : opt.minConf;
  // 泛泛的数字类解释：不算「知识」，只统计数量，不逐条列
  const GENERIC = /^(n-|f-int|f-dec|f-num|d-thk)/;
  const seen = new Map();
  let generic = 0;
  const genericSample = [];
  let dropped = 0;

  for (const it of items) {
    const conf = typeof it.conf === 'number' ? it.conf : 90;
    const hits = lookup(it.text);
    if (!hits.length) continue;
    if (conf < minConf) { dropped++; continue; }
    // 已判定「两个标注粘在一起」的，不再按正常术语解释（否则会给出错误结论）
    const stuck = hits.some(h => h.id === 'x-stuck');
    for (const h of hits) {
      if (stuck && h.id !== 'x-stuck') continue;
      if (GENERIC.test(h.id)) { generic++; if (genericSample.length < 6) genericSample.push(it.text); continue; }
      if (!seen.has(h.id)) seen.set(h.id, { ...h, sample: it.text });
    }
  }

  const groups = { weld: [], struct: [], steel: [], section: [], piping: [], hull: [], lng: [], mark: [], qc: [], dim: [] };
  for (const h of seen.values()) {
    const id = h.id;
    if (/^(w-|wa-|ws-|p\d|g-|j-)/.test(id)) groups.weld.push(h);
    else if (/^sec-/.test(id)) groups.section.push(h);
    else if (/^s-|^mf-|^me-/.test(id)) groups.steel.push(h);
    else if (/^(pi-|is-|px-|v-|vm-|i-|in-|fl-|fa-)/.test(id)) groups.piping.push(h);
    else if (/^(sk-|sc-|st-|sf-)/.test(id)) groups.struct.push(h);
    else if (/^(h-|hx-|sg-|sd-|sp-|op-|pr-)/.test(id)) groups.hull.push(h);
    else if (/^(l-|lx-)/.test(id)) groups.lng.push(h);
    else if (/^(m-|cv-|df-)/.test(id)) groups.mark.push(h);
    else if (/^(q-|qm-|ti-|qm)/.test(id)) groups.qc.push(h);
    else groups.dim.push(h);
  }
  // 每组最多 6 条，避免长列表
  for (const k of Object.keys(groups)) {
    if (groups[k].length > 6) groups[k] = groups[k].slice(0, 6);
  }
  return { groups, total: seen.size, generic, genericSample, dropped };
}
