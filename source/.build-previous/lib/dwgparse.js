// 图纸文字解析：把 OCR 出来的每个文字块归类成图纸语义字段
import { TERMS } from '../data/glossary.js';

export const CATS = {
  line:  { label: '管线号',       color: '#0B6BCB', short: '管线' },
  size:  { label: '尺寸/等级',    color: '#12805C', short: '尺寸' },
  mat:   { label: '材料',         color: '#B25E09', short: '材料' },
  weld:  { label: '焊口号',       color: '#D92D20', short: '焊口' },
  tag:   { label: '阀门/仪表位号', color: '#7C3AED', short: '位号' },
  bom:   { label: '材料表行',     color: '#0891B2', short: '材料表' },
  title: { label: '图签/图号',    color: '#4B5563', short: '图签' },
  elev:  { label: '标高/坐标',    color: '#0E7490', short: '标高' },
  note:  { label: '其他文字',     color: '#BE185D', short: '其他' }
};

export const CAT_ORDER = ['line', 'size', 'mat', 'weld', 'tag', 'bom', 'title', 'elev', 'note'];

// 用术语库拼出「管件/法兰/阀门/管道」关键词，用于识别材料表行
const FITTING_WORDS = TERMS
  .filter(t => ['fit', 'flg', 'vlv', 'mat'].includes(t.c))
  .map(t => t.e.toLowerCase())
  .filter(w => w.length > 3);

const MAT_WORDS = TERMS
  .filter(t => t.c === 'mat')
  .map(t => t.e.toLowerCase())
  .filter(w => w.length > 4);

const RE = {
  weld: /\b(?:FW|SW|WLP|W)\s?[-–—]?\s?\d{1,4}\b|\bWELD\s*(?:NO|NUM|#)?\s?[-–—]?\s?\d{1,4}\b|焊口\s*\d+|焊缝\s*\d+/i,
  elev: /\bEL[.\s:]*[+-]?\d{1,6}(?:\.\d+)?|[+-]\d{1,3}\.\d{2,4}\b|\bN\s?\d{2,6}\.?\d*\s*[,/]?\s*E\s?\d{2,6}/i,
  mat: /\bA\d{3}\b|\bA\d{3}\s?(?:GR|Gr)\.?\s?[A-Z0-9]{1,3}\b|\bAPI\s?5L\b|\bX\d{2}\b|\bTP\s?3\d{2}[A-Z]?\b|\bSS\s?3\d{2}[A-Z]?\b|\b3\d{2}L?\b|\bGR\.?\s?[A-Z0-9]{1,2}\b|\bCuNi\b|\bMONEL\b|\bINCONEL\b|\bGRE\b|\bHDG\b/i,
  title: /\b(?:DWG|DRG|DRAWING|REV|REVISION|SCALE|PROJECT|SHEET|TITLE|DATE|CLIENT|CONTRACT|ISO\s?NO)\b|图号|版次|比例|项目|日期/i,
  lineNo: /\b\d{1,5}\s?[-–—]\s?[A-Z]{1,3}\s?[-–—]\s?\d{1,5}(?:\s?[-–—]\s?[A-Z0-9]{1,8})*|\b[A-Z]{1,3}\s?[-–—]\s?\d{2,5}\s?[-–—]\s?\d{2,5}\b|\b[0-9]{1,2}"\s?[-–—]\s?[A-Z]{1,3}\s?[-–—]\s?\d/i,
  size: /\b(?:DN|NPS)\s?\d{1,4}\b|\b\d{1,2}(?:\.\d)?\s?["″]\b|\bSCH\s?\d{1,3}\b|\bCL\s?\d{1,4}\b|\bPN\s?\d{1,3}\b|\bSTD\b|\bXS\b|\bXXS\b|\b\d{1,4}\s?(?:mm|MM)\b/i,
  tagNo: /\b(?:V|GV|BV|BFV|CKV|PSV|PRV|CV|HV|MOV|PI|TI|FT|PT|LT|LG|FI|PG|TG|AI)\s?[-–—]?\s?\d{2,6}[A-Z]?\b/i
};

const lower = s => (s || '').toLowerCase();

function hasWord(text, words) {
  const t = ' ' + lower(text) + ' ';
  for (const w of words) {
    if (t.includes(' ' + w)) return w;
  }
  return null;
}

// 单个文字块 → 类别
export function classify(text) {
  const t = (text || '').trim();
  if (!t) return 'note';
  if (RE.weld.test(t)) return 'weld';
  // OCR 噪声容错：形如 Ww-21 / W-21 / FW21
  if (/^[A-Za-z]{1,3}\s?[-–—]?\s?\d{1,4}$/.test(t) && /w/i.test(t)) return 'weld';
  if (RE.elev.test(t)) return 'elev';
  if (RE.title.test(t)) return 'title';
  if (RE.lineNo.test(t)) return 'line';
  // 材料表行：含管件/法兰/阀门名称（比尺寸更能说明这一行是什么）
  const fitHit = hasWord(t, FITTING_WORDS);
  if (fitHit) return 'bom';
  if (RE.mat.test(t)) return 'mat';
  if (MAT_WORDS.some(w => lower(t).includes(w))) return 'mat';
  if (RE.tagNo.test(t)) return 'tag';
  if (RE.size.test(t)) return 'size';
  return 'note';
}

// 面板数据：给 words 打上类别
export function annotate(words) {
  return (words || []).map(w => {
    const cat = classify(w.text);
    return Object.assign({}, w, { cat, lowConf: w.conf < 60 });
  });
}

// 按类别归集，去重，统计
export function summarize(items) {
  const byCat = {};
  for (const k of CAT_ORDER) byCat[k] = [];
  const seen = {};
  for (const it of items) {
    const key = it.cat + '|' + lower(it.text).replace(/\s+/g, ' ');
    if (seen[key]) { seen[key].count++; continue; }
    seen[key] = { text: it.text, cat: it.cat, conf: it.conf, count: 1 };
    byCat[it.cat].push(seen[key]);
  }
  // 全图扫一遍，材料牌号和尺寸即使混在别的行里也汇总出来
  const allText = items.map(i => i.text).join(' \n ');
  const matSet = new Set();
  const matRe = new RegExp(RE.mat.source, 'gi');
  let mm;
  while ((mm = matRe.exec(allText))) {
    const v = mm[0].trim();
    if (v.length > 2) matSet.add(v);
  }
  const sizeSet = new Set();
  const sizeRe = new RegExp(RE.size.source, 'gi');
  while ((mm = sizeRe.exec(allText))) {
    const v = mm[0].trim().toUpperCase();
    if (v.length > 2) sizeSet.add(v);
  }
  const stats = {
    foundMaterials: Array.from(matSet).slice(0, 12),
    foundSizes: Array.from(sizeSet).slice(0, 12),
    total: items.length,
    uniqueLines: byCat.line.length,
    welds: byCat.weld.length,
    specs: byCat.size.length,
    materials: byCat.mat.length,
    tags: byCat.tag.length,
    bomRows: byCat.bom.length,
    lowConf: items.filter(i => i.conf < 60).length
  };
  return { byCat, stats };
}

// 导出为可粘进 Excel 的文本
export function toTSV(items, onlyCat) {
  const rows = [['类别', '内容', '置信度']];
  for (const it of items) {
    if (onlyCat && it.cat !== onlyCat) continue;
    rows.push([CATS[it.cat] ? CATS[it.cat].label : it.cat, it.text, String(it.conf)]);
  }
  return rows.map(r => r.join('\t')).join('\n');
}
