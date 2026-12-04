// 把「图上认出来的事实」组织成一段人话
// 目的：不是念模板，而是说「你这张图总长 48400、罐体 23000、分 6 个环段、板厚 25.3~31.3」

import { segmentViews } from './layout.js';
import { checkDimensions } from './dimchain.js';

function nums(items) {
  const out = [];
  for (const it of items || []) {
    const t = String(it.text || '').replace(/[ØΦφRr□,]/g, '').trim();
    if (/^\d+(\.\d+)?$/.test(t)) out.push({ v: parseFloat(t), text: it.text, box: it.box });
  }
  return out;
}

// 从「环段编号」里数段数：SH01..SH96 这类
function ringCodes(items) {
  const set = new Set();
  for (const it of items || []) {
    const m = String(it.text || '').match(/\bSH\s?0?(\d{1,2})\b/i);
    if (m) set.add(parseInt(m[1], 10));
  }
  return [...set].sort((a, b) => a - b);
}

// 板厚候选：10~80 之间的带小数或整数
function plateThickness(items) {
  const v = nums(items).map(n => n.v).filter(x => x >= 8 && x <= 80 && (x % 1 !== 0 || x >= 10));
  const uniq = [...new Set(v)].sort((a, b) => a - b);
  return uniq;
}

export function narrate(items, guide) {
  const list = items || [];
  if (!list.length) return null;

  const lay = segmentViews(list);
  const dc = checkDimensions(list);
  const thk = plateThickness(list);
  const rings = ringCodes(list);
  const big = nums(list).map(n => n.v).filter(v => v >= 1000).sort((a, b) => b - a);
  const total = big[0] || null;
  const second = big[1] || null;

  // 视图构成
  const viewNames = [];
  if (lay.views) {
    for (const v of lay.views) {
      const n = ({ title: '标题栏', bom: '材料表', main: '主视图', view: '视图', section: '剖面图', detail: '详图', dims: '尺寸标注区', other: '其它' })[v.type] || v.type;
      if (!viewNames.includes(n)) viewNames.push(n);
    }
  }

  const lines = [];

  // ① 一句话定性
  if (guide && guide.id === 'tank-structure') {
    let s = '这是一张**液罐（储罐）结构图**';
    if (total) s += `，最大尺寸 ${total}mm`;
    if (second && second !== total) s += `、次大 ${second}mm`;
    if (rings.length) s += `，图上能数出 ${rings.length} 个环段（编号 SH${String(rings[0]).padStart(2, '0')}~SH${String(rings[rings.length - 1]).padStart(2, '0')}）`;
    lines.push(s + '。');
  } else if (guide) {
    lines.push(`这是一张**${guide.label}**。`);
  }

  // ② 视图构成
  if (viewNames.length) {
    lines.push(`版面分成 ${lay.views.length} 块：${viewNames.join('、')}。`);
  }

  // ③ 壁厚
  if (thk.length) {
    const lo = thk[0], hi = thk[thk.length - 1];
    lines.push(`图上出现的板厚有 ${thk.slice(0, 8).join(' / ')}${thk.length > 8 ? ' 等' : ''}（mm）`
      + (lo !== hi ? `，从 ${lo} 到 ${hi} 不等——厚度随位置变化是正常的，受力大的地方更厚。` : '。'));
  }

  // ④ 尺寸链结论
  const closed = dc.chains.filter(c => c.closed).length;
  if (dc.chains.length) {
    lines.push(closed === dc.chains.length
      ? `尺寸链 ${dc.chains.length} 条全部闭合，读数可信。`
      : `尺寸链 ${dc.chains.length} 条里有 ${dc.chains.length - closed} 条对不上，先看下面「尺寸链校验」那几条，多半是有数字读错了。`);
  }

  return { text: lines.join('\n'), facts: { total, second, rings: rings.length, thk, views: lay.views.length } };
}
