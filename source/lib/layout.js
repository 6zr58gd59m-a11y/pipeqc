// 版面解析：把一张图切成「视图 / 详图 / 剖面 / 标题栏 / 材料表」几块
// 只用 OCR 的文本框坐标，不依赖模型。真图纸上视图之间一定有空白，靠这个分块。

const TYPES = {
  title: { zh: '标题栏', order: 0 },
  bom:   { zh: '材料表 / 重量表', order: 1 },
  main:  { zh: '主视图', order: 2 },
  view:  { zh: '视图', order: 3 },
  section: { zh: '剖面图', order: 4 },
  detail: { zh: '详图', order: 5 },
  dims:  { zh: '尺寸标注区', order: 6 },
  other: { zh: '其它', order: 9 }
};

const RE = {
  title: /PROJECT|工程名称|DRAWING\s?TITLE|图名|DWG\.?\s?NO|图号|REV\.?|版次|SCALE|比例|PAGE|共\s?\d+\s?页|第\s?\d+\s?页|TOTAL|SHEET|日期|工程号|DESIGNED|CHECKED|APPROVED/i,
  bom: /ITEM|QTY|QUANTITY|DESCRIPTION|材料|数量|规格|重量|WEIGHT|MATERIAL|BOM|件号|名称|单重|总重/i,
  section: /SECTION|剖面/i,
  detail: /DETAIL|详图|ACC\.?\s*DETAIL/i,
  view: /VIEW|视图|LOOKING\s?(FORE|AFT|UP|DOWN|PORT|STBD)|向[船首尾上下]视/i
};

function area(b) { return Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0)); }

function grow(boxes, keep, k) {
  // 单链聚类：把每个框向外扩 k×字高，相交即视为同一块
  // 图纸上视图之间有明显空白，这个半径既能跨过字间空隙，又不会跨过视图间距
  const n = boxes.length;
  const parent = new Array(n).fill(0).map((_, i) => i);
  const find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const uni = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; };

  const ex = boxes.map(b => {
    const h = b.box.y1 - b.box.y0;
    const rx = k * h * 1.5; // 横向只跨字间空隙，不跨视图
    const ry = k * h;       // 纵向少给（行距紧）
    return { x0: b.box.x0 - rx, y0: b.box.y0 - ry, x1: b.box.x1 + rx, y1: b.box.y1 + ry };
  });

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = ex[i], b = ex[j];
      if (a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1) uni(i, j);
    }
  }
  const map = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!map.has(r)) map.set(r, []);
    map.get(r).push(boxes[i]);
  }
  return [...map.values()].filter(g => g.length >= keep);
}

/**
 * @param items [{text, box}]
 * @returns {views: Array, order: string[]}
 */
export function segmentViews(items, opt = {}) {
  const minTexts = opt.minTexts || 3;
  const its = (items || []).filter(it => it && it.box && String(it.text || '').trim());
  if (its.length < minTexts) return { views: [], order: [] };

  const heights = its.map(it => it.box.y1 - it.box.y0).sort((a, b) => a - b);
  const medH = heights[Math.floor(heights.length / 2)] || 10;

  // 先把每个文字框稍微扩一点，避免字间空隙把同一块切开
  const grown = its.map(it => ({
    ...it,
    box: { x0: it.box.x0 - medH * 0.3, y0: it.box.y0 - medH * 0.3,
           x1: it.box.x1 + medH * 0.3, y1: it.box.y1 + medH * 0.3 }
  }));

  const K = opt.k || 1.6;
  const groups = grow(grown, 2, K);
  const views = groups.map(g => {
    const b = g.reduce((acc, it) => ({
      x0: Math.min(acc.x0, it.box.x0), y0: Math.min(acc.y0, it.box.y0),
      x1: Math.max(acc.x1, it.box.x1), y1: Math.max(acc.y1, it.box.y1)
    }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    const texts = g.map(it => it.text);
    const joined = texts.join(' ');
    return { bbox: b, texts, count: texts.length, area: area(b), joined };
  });

  // 分类
  // 主视图 = 面积最大、文字最多的那块（它里面什么都可能提到，包括 SECTION）
  const byArea = views.slice().sort((a, b) => (b.area * b.count) - (a.area * a.count));
  const main = byArea[0];
  const mainArea = main.area;

  for (const v of views) {
    if (v === main) { v.type = 'main'; continue; }
    const small = v.area < mainArea * 0.55;
    if (RE.title.test(v.joined) && small) v.type = 'title';
    else if (RE.bom.test(v.joined) && small) v.type = 'bom';
    else if (RE.section.test(v.joined)) v.type = 'section';
    else if (RE.detail.test(v.joined)) v.type = 'detail';
    else if (RE.view.test(v.joined)) v.type = 'view';
    else {
      const numRatio = v.texts.filter(t => /^\d+(?:\.\d+)?$/.test(String(t).replace(/[ØΦφRr]/g, ''))).length / Math.max(1, v.texts.length);
      v.type = numRatio >= 0.5 ? 'dims' : 'other';
    }
  }

  // 碎片合并：文字少、面积小的块，贴着哪个大块就并进去
  const isBigOf = v => (v === main || v.type === 'title' || v.type === 'bom'
                        || v.type === 'section' || v.type === 'detail' || v.area >= mainArea * 0.35);
  const ordered = views.slice().sort((a, b) => ((isBigOf(b) ? 1 : 0) - (isBigOf(a) ? 1 : 0)) || (b.area - a.area));
  const merged = [];
  for (const v of ordered) {
    if (isBigOf(v)) { merged.push(v); continue; }
    const b = v.bbox;
    let host = null, best = Infinity;
    for (const hm of merged) {
      const hb = hm.bbox;
      const dx = Math.max(hb.x0, b.x0) - Math.min(hb.x1, b.x1);
      const dy = Math.max(hb.y0, b.y0) - Math.min(hb.y1, b.y1);
      const d = Math.max(0, dx) + Math.max(0, dy);
      if (d < best && d < medH * 30) { best = d; host = hm; }
    }
    if (host) {
      host.texts = host.texts.concat(v.texts);
      host.count += v.count;
      host.joined = host.texts.join(' ');
      host.bbox = { x0: Math.min(host.bbox.x0, b.x0), y0: Math.min(host.bbox.y0, b.y0),
                    x1: Math.max(host.bbox.x1, b.x1), y1: Math.max(host.bbox.y1, b.y1) };
      host.area = area(host.bbox);
    } else merged.push(v);
  }
  views.length = 0;
  views.push(...merged);
  views.sort((a, b) => (TYPES[a.type].order - TYPES[b.type].order) || (b.area - a.area));

  // 给每一块一句「该看什么」
  const HINT = {
    title: '先看这里：图号、版次、比例、共几页。版次错＝用错图纸。',
    bom: '查零件号与数量对账：图上每个球标都该在这里有条目。',
    main: '主体形状与总尺寸看这里。先找对称轴和基准线，再读总长总高。',
    view: '辅助视图，补主视图看不到的方向。注意视向标注，别把左右弄反。',
    section: '厚度与焊缝形式在剖面里，主视图上读不出来。',
    detail: '节点做法只看详图：坡口、间隙、焊脚都在这里。',
    dims: '尺寸密集区。先找总尺寸，再看分段之和能不能对上总尺寸。',
    other: '未归类区域，可能是注释或表格。'
  };
  for (const v of views) v.hint = HINT[v.type] || '';

  return { views, medH };
}

// 一行结论
export function describeLayout(res) {
  if (!res.views || !res.views.length) return '';
  const cnt = {};
  for (const v of res.views) cnt[v.type] = (cnt[v.type] || 0) + 1;
  const parts = Object.entries(cnt).map(([k, n]) => `${TYPES[k].zh}${n > 1 ? ' ×' + n : ''}`);
  return `识别出 ${res.views.length} 块：${parts.join('、')}`;
}
