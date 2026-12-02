// 解析引擎 v2：基于坐标做关联 + 一致性校验，而不只是贴标签
import { RULES, LEVELS, BASELINE, matchDrawingType } from '../data/knowledge.js';
import { CATS, CAT_ORDER } from './dwgparse.js';
import { deriveAll } from './derive.js';
import { extractWps } from './wps.js';

function uniq(a) { return Array.from(new Set(a)); }

// 每个文字块补上中心点，便于算"最近邻"
function prep(items) {
  const out = [];
  for (const it of items || []) {
    const b = it.box;
    out.push({
      text: (it.text || '').trim(),
      conf: typeof it.conf === 'number' ? it.conf : 90,
      cat: it.cat,
      box: b || null,
      cx: b ? (b.x0 + b.x1) / 2 : null,
      cy: b ? (b.y0 + b.y1) / 2 : null
    });
  }
  // 归一化尺度（宽高分开，避免长条图纸把距离算歪）
  let maxX = 1, maxY = 1;
  for (const o of out) {
    if (o.cx != null) { maxX = Math.max(maxX, o.cx); maxY = Math.max(maxY, o.cy); }
  }
  for (const o of out) {
    if (o.cx != null) { o.nx = o.cx / maxX; o.ny = o.cy / maxY; }
  }
  return out;
}

const RE_COURSE = /^([ABC])\s?(\d{1,2})\b/;
// 这些词出现时，A1/A2 之类是图号/详图号，不是筒节
const NOT_COURSE = /DETAIL|SECTION|VIEW|FIG|详图|剖面|视图|\bA-A\b|SHEET|PAGE/i;
const RE_BLOCK = /([ABC])\s*总段|BLOCK\s*([ABC])/i;
const RE_RING = /(?:VR|VACUUM\s*RING|真空环)\s*[-–—:：]?\s*(\d{1,2})/i;
const RE_WEIGHT = /(\d+(?:\.\d+)?)\s*(?:t|T|吨)\b/;
const RE_TOTAL = /\b(\d{4,6})\b/;

function classifyItem(o) {
  const t = o.text;
  const course = NOT_COURSE.test(t) ? null : t.match(RE_COURSE);
  const block = t.match(RE_BLOCK);
  const ring = t.match(RE_RING);
  const weight = t.match(RE_WEIGHT);
  return {
    course: course ? course[1].toUpperCase() + course[2] : null,
    block: block ? (block[1] || block[2]).toUpperCase() : null,
    ring: ring ? parseInt(ring[1], 10) : null,
    weight: weight ? parseFloat(weight[1]) : null
  };
}

// 用坐标找最近的目标文字（只认已标注为"筒节/总段"的块，避免乱配）
function nearest(o, pool) {
  if (o.nx == null || !pool.length) return null;
  let best = null, bestD = Infinity;
  for (const p of pool) {
    if (p.nx == null) continue;
    const dx = p.nx - o.nx, dy = p.ny - o.ny;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best ? { item: best, d: bestD } : null;
}

export function analyze(items) {
  const list = prep(items);
  const all = list.map(o => Object.assign({}, o, classifyItem(o)));
  // 只让「可信文字」参与结构与规则判断，避免 30% 置信度的垃圾触发一堆规则
  const units = all.filter(u => u.conf >= 55 && /[A-Za-z0-9\u4e00-\u9fff]{2}/.test(u.text));
  const rejected = all.length - units.length;

  // 无坐标时按文字先后顺序推断归属：Block A → A1 筒节 → ... 后面的重量/尺寸归到当前段
  let ctxBlock = null, ctxCourse = null;
  for (const u of units) {
    if (u.course) { ctxCourse = u.course; ctxBlock = u.course[0]; }
    else if (u.block) { ctxBlock = u.block; }
    u.ctxBlock = ctxBlock;
    u.ctxCourse = ctxCourse;
  }

  // 锚点：筒节标签（用来判定"这个环/这个尺寸属于哪一节"）
  const anchors = units.filter(u => u.course);
  const blocks = {};
  for (const u of units) {
    if (u.container) continue;
    if (u.block) {
      blocks[u.block] = blocks[u.block] || { block: u.block, courses: new Set(), totals: [], weights: [], rings: [] };
    }
    if (u.course) {
      const b = u.course[0];
      blocks[b] = blocks[b] || { block: b, courses: new Set(), totals: [], weights: [], rings: [] };
      blocks[b].courses.add(u.course);
    }
  }

  // 环 → 最近筒节 → 所属段
  const rings = [];
  for (const u of units) {
    if (u.ring == null) continue;
    const n = nearest(u, anchors);
    let course = n && n.d < 0.35 ? n.item.course : null;
    if (!course && u.nx == null && u.ctxCourse) course = u.ctxCourse;
    rings.push({ ring: u.ring, course, block: course ? course[0] : null, near: n ? Math.round(n.d * 100) : null });
  }
  // 同号环去重（同一标签可能被识别多次），保留有归属的那条
  const ringMap = new Map();
  for (const r of rings) {
    const prev = ringMap.get(r.ring);
    if (!prev || (!prev.course && r.course)) ringMap.set(r.ring, r);
  }
  const ringList = Array.from(ringMap.values()).sort((a, b) => a.ring - b.ring);
  for (const r of ringList) {
    if (r.block && blocks[r.block]) blocks[r.block].rings.push(r.ring);
  }

  // 尺寸 / 重量 → 最近筒节 → 所属段
  for (const u of units) {
    if (u.course || u.ring != null) continue;
    if (u.weight != null) {
      const n = nearest(u, anchors);
      let b = n && n.d < 0.4 && n.item.course ? n.item.course[0] : null;
      if (!b && u.nx == null && u.ctxBlock) b = u.ctxBlock;
      if (b && blocks[b]) blocks[b].weights.push(u.weight);
      continue;
    }
    const m = u.text.match(RE_TOTAL);
    if (m) {
      const n = nearest(u, anchors);
      let b = n && n.d < 0.4 && n.item.course ? n.item.course[0] : null;
      if (!b && u.nx == null && u.ctxBlock) b = u.ctxBlock;
      if (b && blocks[b]) blocks[b].totals.push(parseInt(m[1], 10));
    }
  }

  const blockList = Object.values(blocks)
    .map(b => ({
      block: b.block,
      courses: Array.from(b.courses).sort(),
      rings: uniq(b.rings).sort((x, y) => x - y),
      weightSum: b.weights.length ? Math.round(b.weights.reduce((s, w) => s + w, 0) * 10) / 10 : null,
      weightCount: b.weights.length,
      totals: b.totals
    }))
    .sort((a, b) => a.block.localeCompare(b.block));

  // ── 一致性校验 ──
  const checks = [];
  const push = (level, title, detail) => checks.push({ level, title, detail });

  // 1) 环编号连续性
  if (ringList.length) {
    const nums = ringList.map(r => r.ring);
    const max = Math.max.apply(null, nums);
    const missing = [];
    for (let i = 1; i <= max; i++) if (!nums.includes(i)) missing.push(i);
    if (missing.length) push('warn', '真空环编号不连续', '已识别 ' + nums.join('、') + '，缺少 ' + missing.map(n => 'VR-' + n).join('、') + '（可能漏识别，也可能图面确实没有）');
    else push('ok', '真空环编号连续', 'VR-1 ~ VR-' + max + ' 全部识别到');
  }

  // 2) 环归属是否都判得出
  const noCourse = ringList.filter(r => !r.course);
  if (ringList.length && noCourse.length) {
    push('warn', '有真空环未定位到筒节', noCourse.map(r => 'VR-' + r.ring).join('、') + '：周围没找到筒节标签，需人工核对它装在哪一节');
  } else if (ringList.length) {
    push('ok', '真空环归属清晰', ringList.map(r => 'VR-' + r.ring + '→' + r.course).join('  '));
  }

  // 3) 筒节编号连续性
  for (const b of blockList) {
    if (!b.courses.length) continue;
    const nums = b.courses.map(c => parseInt(c.slice(1), 10)).filter(n => !isNaN(n)).sort((x, y) => x - y);
    const max = Math.max.apply(null, nums);
    const missing = [];
    for (let i = 1; i <= max; i++) if (!nums.includes(i)) missing.push(i);
    const label = b.block + ' 段筒节';
    if (missing.length) push('warn', label + '编号不连续', b.courses.join('、') + '，缺 ' + missing.map(n => b.block + n).join('、'));
    else push('ok', label + '完整', b.courses.join('、') + '（共 ' + nums.length + ' 节）');
  }

  // 4) 重量合计
  for (const b of blockList) {
    if (b.weightSum == null) continue;
    push('info', b.block + ' 段重量合计', '图上读到 ' + b.weightCount + ' 个重量，合计 ' + b.weightSum + ' t（表格若被裁切，这个数会偏小）');
  }

  // 5) 标题栏要素
  const allText = units.map(o => o.text).join('\n');
  let dwgNo = (allText.match(/[A-Z]{2,4}\d{3,}P\d{2,}/i) || [])[0] || null;
  const revM = allText.match(/\b(?:REV|REVISION|版本|版次)[.:\s]*([A-Z0-9]{1,3})\b/i);
  let rev = revM ? revM[1] : null;
  const hasPage = /共\s*\d+\s*页|PAGE/i.test(allText);
  const hasScale = /\bSCALE\b|比例/i.test(allText);
  const tbMissing = [];
  if (!dwgNo) tbMissing.push('图号');
  if (!rev) tbMissing.push('版次');
  if (!hasPage) tbMissing.push('页码');
  if (!hasScale) tbMissing.push('比例');
  if (tbMissing.length) push('warn', '标题栏信息不全', '没识别到：' + tbMissing.join('、') + '。多为没拍全标题栏或字太小，建议单独拍标题栏再解析一次');
  else push('ok', '标题栏信息齐全', '图号 / 版次 / 页码 / 比例 均已识别');

  // 6) 关键结构成对性（这类双壁罐的常识）
  const hasFixed = /FIXED\s*SUPPORT\s*RING|固定支撑环/i.test(allText);
  const hasSliding = /SLIDING\s*SUPPORT\s*RING|滑动支撑环/i.test(allText);
  if (hasFixed && !hasSliding) push('warn', '只找到固定支撑环', '没找到滑动支撑环——双壁罐通常一固一滑成对出现，确认是否在其它页');
  if (hasSliding && !hasFixed) push('warn', '只找到滑动支撑环', '没找到固定支撑环，确认是否在其它页');
  if (hasFixed && hasSliding) push('ok', '支撑环成对', '固定环 + 滑动环都在图上');

  if (/重心/.test(allText) && !blockList.some(b => b.weightSum != null)) {
    push('warn', '有重心无重量', '图上标了重心但没读到重量表——吊装核算需要重量，确认是否被裁切');
  }

  // 7) 存疑文字
  const low = list.filter(o => o.conf < 60);
  if (low.length) {
    push('warn', '存疑文字 ' + low.length + ' 处', low.slice(0, 6).map(o => '「' + o.text + '」' + o.conf + '%').join('、'));
  }

  // 8) 重复出现的条目（可能重复标注，也可能漏改）
  const seen = new Map();
  for (const u of units) {
    const k = u.text.replace(/\s+/g, ' ').toLowerCase();
    seen.set(k, (seen.get(k) || 0) + 1);
  }
  const dups = Array.from(seen.entries()).filter(([k, v]) => v > 1 && k.length > 3).slice(0, 5);
  if (dups.length) push('info', '重复出现的文字', dups.map(([k, v]) => k + ' ×' + v).join('、'));

  // ── 知识库规则 ──
  const hits = [];
  for (const rule of RULES) {
    const ev = uniq(units.filter(u => rule.match.some(re => re.test(u.text))).map(u => u.text)).slice(0, 6);
    if (ev.length) hits.push({ rule, evidence: ev });
  }
  hits.sort((a, b) => {
    const oa = LEVELS[a.rule.level] ? LEVELS[a.rule.level].order : 9;
    const ob = LEVELS[b.rule.level] ? LEVELS[b.rule.level].order : 9;
    return oa - ob;
  });

  const derived = deriveAll(blockList, ringList);
  const guide = matchDrawingType(items);
  const wps = guide && guide.id === 'wps' ? extractWps(items.filter(it => it.box && it.text)) : null;

  // WPS 文档：图号/版次直接取 WPS 字段（OCR 会把标签和值分成两个框，正则抓不到整串）
  if (wps && wps.wpsNo) dwgNo = wps.wpsNo.value;
  if (wps && wps.rev) rev = wps.rev.value;

  return {
    guide,
    wps,
    derived,
    blocks: blockList,
    rings: ringList,
    checks,
    hits,
    dwgNo, rev,
    stats: {
      units: list.length,
      trusted: units.length,
      rejected,
      ok: checks.filter(c => c.level === 'ok').length,
      warn: checks.filter(c => c.level === 'warn').length,
      low: low.length,
      // 可信文字太少 → 报告不可用
      unusable: units.length < 8
    }
  };
}

export function buildReportText(report, meta) {
  const L = [];
  L.push('图纸解析报告');
  L.push('════════════════════');
  L.push('图号：' + (report.dwgNo || '未识别') + '　版次：' + (report.rev || '未识别'));
  L.push('文字块：' + (report.stats.units || 0) + '　校验：' + report.stats.ok + ' 项通过 / ' + report.stats.warn + ' 项待核');
  L.push('');

  if (report.guide) {
    L.push('【这张图是什么】' + report.guide.label);
    L.push(report.guide.what);
    L.push('读图顺序：');
    report.guide.steps.forEach((s, i) => L.push('  ' + (i + 1) + ') ' + s));
    if (report.guide.qc && report.guide.qc.length) {
      L.push('与质检相关：');
      report.guide.qc.forEach(q => L.push('  · ' + q));
    }
    L.push('');
  }

  L.push('【结构清单】');
  if (report.blocks.length) {
    for (const b of report.blocks) {
      const parts = [];
      parts.push(b.block + ' 段');
      if (b.courses.length) parts.push('筒节 ' + b.courses.join('/'));
      if (b.rings.length) parts.push('真空环 VR-' + b.rings.join('、VR-'));
      if (b.weightSum != null) parts.push('重量合计 ' + b.weightSum + 't');
      L.push('  · ' + parts.join('　|　'));
    }
  } else {
    L.push('  · 未识别到分段结构');
  }
  L.push('');

  if (report.derived) {
    const d = report.derived;
    L.push('【技术参数（由图上数字推算）】');
    for (const b of d.perBlock) {
      const bits = [];
      if (b.length) bits.push('长 ' + b.length + 'mm');
      if (b.courses) bits.push(b.courses + ' 节');
      if (b.rings) bits.push(b.rings + ' 环');
      if (b.weight) bits.push('重 ' + b.weight + 't');
      if (b.unitWeight) bits.push('单位重 ' + b.unitWeight + 't/m');
      if (bits.length) L.push('  · ' + b.block + ' 段：' + bits.join('　'));
    }
    if (d.totalWeight) L.push('  · 三段合计重量 ' + d.totalWeight + 't' + (d.totalLength ? '，合计长度 ' + d.totalLength + 'mm' : ''));
    L.push('');
    if (d.findings && d.findings.length) {
      L.push('【由数值推导的判断】');
      d.findings.forEach(f => L.push((f.level === 'warn' ? '! ' : '· ') + f.title + '：' + f.detail));
      L.push('');
    }
  }

  L.push('【自动校验】');
  for (const c of report.checks) {
    const mark = c.level === 'ok' ? '✓' : c.level === 'warn' ? '!' : '·';
    L.push(mark + ' ' + c.title + '：' + c.detail);
  }
  L.push('');

  const groups = [['key', '【重点】'], ['warn', '【注意事项】'], ['info', '【其他】']];
  for (const [lv, title] of groups) {
    const list = report.hits.filter(h => h.rule.level === lv);
    if (!list.length) continue;
    L.push(title);
    list.forEach((h, i) => {
      const r = h.rule;
      L.push((i + 1) + '. ' + r.title + '（依据：' + h.evidence.join('、') + '）');
      if (r.what) L.push('   【是什么】' + r.what);
      if (r.controls) { L.push('   【制作/装配控制点】'); r.controls.forEach(x => L.push('     - ' + x)); }
      if (r.inspections) { L.push('   【检验项目与方法】'); r.inspections.forEach(x => L.push('     - ' + x)); }
      if (r.defects) { L.push('   【常见问题】'); r.defects.forEach(x => L.push('     ! ' + x)); }
      if (r.standards) { L.push('   【标准/文件方向】'); r.standards.forEach(x => L.push('     * ' + x)); }
      if (r.ask) { L.push('   【该问的问题】'); r.ask.forEach(q => L.push('     ? ' + q)); }
    });
    L.push('');
  }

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
  L.push('说明：结构归属由文字位置推断，校验项为自动比对结果；以上均需工程师结合图纸原图、规格书与 ITP 确认，不能直接作为验收依据。');
  return L.join('\n');
}
