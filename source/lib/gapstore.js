// 缺词累积库：每次识别后把「资料库没覆盖」的词记下来，去重计数、跨图纸累积
// 目的：不用每张图都反馈，攒够一批一次性补库

const KEY = 'pipeqc.gaps.v1';
const MAX = 800;

function load() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}');
    return (o && typeof o === 'object') ? o : {};
  } catch (e) { return {}; }
}

function save(o) {
  try {
    localStorage.setItem(KEY, JSON.stringify(o));
  } catch (e) { /* 配额满 */ }
}

/**
 * 记一批未覆盖的词
 * @param {string[]} terms
 * @returns {{added:number, total:number}}
 */
export function addGaps(terms) {
  const o = load();
  const now = Date.now();
  let added = 0;
  for (const t of terms) {
    const k = String(t || '').trim();
    if (!k || k.length > 40) continue;
    // 太短且无信息量的不记
    if (k.length <= 1 && !/[0-9A-Za-z\u4e00-\u9fff]/.test(k)) continue;
    if (!o[k]) { o[k] = { n: 1, first: now, last: now }; added++; }
    else { o[k].n++; o[k].last = now; }
  }
  // 超量时丢最久没出现的
  const keys = Object.keys(o);
  if (keys.length > MAX) {
    keys.sort((a, b) => (o[a].last || 0) - (o[b].last || 0));
    for (const k of keys.slice(0, keys.length - MAX)) delete o[k];
  }
  save(o);
  return { added, total: Object.keys(o).length };
}

/** 按出现次数排序取全部 */
export function readGaps() {
  const o = load();
  return Object.entries(o)
    .map(([t, v]) => ({ t, n: v.n || 1, last: v.last || 0 }))
    .sort((a, b) => b.n - a.n || b.last - a.last);
}

export function clearGaps() { save({}); }

/** 导出成一段可粘贴的文本 */
export function gapsToText() {
  const list = readGaps();
  if (!list.length) return '';
  const head = `图纸缺词清单（共 ${list.length} 种，按出现次数排序）\n`;
  const body = list.map(g => `${g.t}${g.n > 1 ? ' ×' + g.n : ''}`).join('\n');
  return head + body + '\n';
}

export function gapCount() { return readGaps().length; }
