// 资料库查询：把图上认出来的文字 → 命中的知识条目
import { KB_ALL } from '../data/dwgkb.js';

const byLen = KB_ALL.map(e => ({ e, n: (e.re.source || '').length }));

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
export function digest(items) {
  const seen = new Map();
  for (const it of items) {
    for (const h of lookup(it.text)) if (!seen.has(h.id)) seen.set(h.id, { ...h, sample: it.text });
  }
  const groups = { weld: [], steel: [], section: [], piping: [], hull: [], lng: [], mark: [], qc: [], dim: [] };
  for (const h of seen.values()) {
    const id = h.id;
    if (/^(w-|wa-|ws-|p\d|g-|j-)/.test(id)) groups.weld.push(h);
    else if (/^sec-/.test(id)) groups.section.push(h);
    else if (/^s-/.test(id)) groups.steel.push(h);
    else if (/^(pi-|v-|i-)/.test(id)) groups.piping.push(h);
    else if (/^h-/.test(id)) groups.hull.push(h);
    else if (/^l-/.test(id)) groups.lng.push(h);
    else if (/^m-/.test(id)) groups.mark.push(h);
    else if (/^q-/.test(id)) groups.qc.push(h);
    else groups.dim.push(h);
  }
  return { groups, total: seen.size };
}
