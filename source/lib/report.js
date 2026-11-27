// 解析引擎：把图纸上的文字特征 → 质检重点清单
import { RULES, LEVELS, BASELINE, matchDrawingType } from '../data/knowledge.js';
import { CATS, CAT_ORDER } from './dwgparse.js';

function uniq(a) { return Array.from(new Set(a)); }

// 找出触发规则的具体原文，便于人工核对
function evidence(items, patterns) {
  const out = [];
  for (const it of items || []) {
    for (const re of patterns) {
      if (re.test(it.text)) { out.push(it.text); break; }
    }
  }
  return uniq(out).slice(0, 6);
}

// 从图纸文字里抽结构信息
export function extractStructure(items) {
  const texts = (items || []).map(i => i.text);
  const all = texts.join('\n');
  const upper = all.toUpperCase();

  // 真空环编号（兼容 VR-1 / VACUUM RING - 1 - / 真空环1 等写法）
  const rings = new Set();
  let m;
  const patterns = [
    /VR\s*[-–—]?\s*(\d+)/gi,
    /VACUUM\s*RING\s*[-–—]?\s*(\d+)/gi,
    /真空环\s*[-–—:：]?\s*VR?\s*[-–—]?\s*(\d+)/g,
    /真空环[^0-9]{0,10}(\d+)/g
  ];
  for (const re of patterns) {
    re.lastIndex = 0;
    while ((m = re.exec(all))) rings.add(m[1]);
  }
  const ringList = Array.from(rings)
    .map(n => ({ n: parseInt(n, 10), label: 'VR-' + n }))
    .filter(x => !isNaN(x.n))
    .sort((a, b) => a.n - b.n)
    .map(x => x.label);

  // 总段
  const blocks = new Set();
  const reBlk = /([ABC])\s*总段/gi;
  while ((m = reBlk.exec(all))) blocks.add(m[1].toUpperCase());
  const reBlockEN = /BLOCK\s*([ABC])\b/gi;
  while ((m = reBlockEN.exec(upper))) blocks.add(m[1].toUpperCase());

  // 筒节
  const courses = uniq(texts.filter(t => /筒节|SHELL\s*COURSE/i.test(t)).slice(0, 20));

  // 特殊结构
  const feats = [];
  if (/固定支撑环|FIXED\s*SUPPORT\s*RING/i.test(all)) feats.push('固定支撑环');
  if (/滑动支撑环|SLIDING\s*SUPPORT\s*RING/i.test(all)) feats.push('滑动支撑环');
  if (/真空环|VACUUM\s*RING/i.test(all)) feats.push('真空环 / 真空夹层');
  if (/封头|HEAD\b/i.test(all)) feats.push('封头');
  if (/重心|C\.?G\.?/i.test(all)) feats.push('重心标注');
  if (/合拢|现场焊/i.test(all)) feats.push('合拢口 / 现场焊口');
  if (/水压|HYDRO|气密|沉降/i.test(all)) feats.push('水压 / 气密 / 沉降试验');

  // 图签字段
  const dwgNo = (texts.join(' ').match(/[A-Z]{2,4}\d{4,}P\d{3,}/i) || [])[0] || null;
  const rev = (texts.join(' ').match(/\bREV[.:\s]*([A-Z0-9]{1,3})\b/i) || [])[1] || null;

  return {
    rings: ringList,
    blocks: Array.from(blocks).sort(),
    courses,
    feats,
    dwgNo,
    rev,
    hasCG: /重心/.test(all)
  };
}

export function analyze(items) {
  const list = items || [];
  const hits = [];
  for (const rule of RULES) {
    const ev = evidence(list, rule.match);
    if (ev.length) hits.push({ rule, evidence: ev });
  }
  hits.sort((a, b) => {
    const oa = LEVELS[a.rule.level] ? LEVELS[a.rule.level].order : 9;
    const ob = LEVELS[b.rule.level] ? LEVELS[b.rule.level].order : 9;
    return oa - ob;
  });
  return {
    hits,
    guide: matchDrawingType(list),
    structure: extractStructure(list),
    counts: {
      key: hits.filter(h => h.rule.level === 'key').length,
      warn: hits.filter(h => h.rule.level === 'warn').length,
      info: hits.filter(h => h.rule.level === 'info').length
    }
  };
}

export function buildReportText(report, meta) {
  const L = [];
  const st = report.structure || {};
  L.push('图纸解析报告');
  L.push('════════════════════');
  if (meta && meta.dwgNo) L.push('图号：' + meta.dwgNo);
  if (meta && meta.rev) L.push('版次：' + meta.rev);
  L.push('识别文字块：' + ((meta && meta.units) || 0) + ' 个');
  L.push('');
  if (report.guide) {
    L.push('【这张图怎么读】' + report.guide.label);
    L.push(report.guide.what);
    L.push('读图顺序：');
    report.guide.steps.forEach((st, i) => L.push('  ' + (i + 1) + ') ' + st));
    if (report.guide.qc && report.guide.qc.length) {
      L.push('与质检相关的点：');
      report.guide.qc.forEach(q => L.push('  · ' + q));
    }
    L.push('');
  }

  L.push('【识别到的结构】');
  L.push('总段：' + (st.blocks && st.blocks.length ? st.blocks.join(' / ') : '未识别'));
  if (st.rings && st.rings.length) L.push('真空环：' + st.rings.join('、'));
  if (st.feats && st.feats.length) L.push('关键结构：' + st.feats.join('、'));
  L.push('');

  const groups = [
    ['key', '【重点】'],
    ['warn', '【注意事项】'],
    ['info', '【其他】']
  ];
  for (const [lv, title] of groups) {
    const list = report.hits.filter(h => h.rule.level === lv);
    if (!list.length) continue;
    L.push(title);
    list.forEach((h, i) => {
      L.push((i + 1) + '. ' + h.rule.title + (h.evidence.length ? '（依据：' + h.evidence.join('、') + '）' : ''));
      h.rule.points.forEach(p => L.push('   · ' + p));
      if (h.rule.risks && h.rule.risks.length) h.rule.risks.forEach(r => L.push('   ⚠ ' + r));
      if (h.rule.ask && h.rule.ask.length) h.rule.ask.forEach(q => L.push('   ? ' + q));
    });
    L.push('');
  }
  // 图上文字：按类别全列
  if (meta && meta.byCat) {
    L.push('【图上写了什么】');
    for (const k of CAT_ORDER) {
      const rows = meta.byCat[k] || [];
      if (!rows.length) continue;
      L.push('· ' + (CATS[k] ? CATS[k].label : k) + '（' + rows.length + '）');
      rows.forEach(r => L.push('    ' + r.text + (r.count > 1 ? '  ×' + r.count : '') + (r.conf < 60 ? '  [存疑]' : '')));
    }
    L.push('');
  }

  L.push('【通用提醒】');
  BASELINE.forEach(b => L.push('· ' + b));
  L.push('');
  L.push('——————————');
  L.push('以上为基于图纸文字特征的规则化提示，需由工程师结合图纸、规格书与 ITP 确认，不能直接作为验收依据。');
  return L.join('\n');
}
