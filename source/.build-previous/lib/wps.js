// WPS（焊接工艺规程）字段提取：用「标签框 → 右边最近的框」做几何配对
const FIELDS = [
  { key: 'wpsNo', label: 'WPS No.', patterns: [/WPS\s*(?:No\.?|NUMBER)/i] },
  { key: 'rev', label: 'Revision', patterns: [/Revision\s*(?:No\.?|NUMBER)?/i, /^REV[.:\s]/i, /版本|版次/] },
  { key: 'manufacturer', label: '制造商', patterns: [/^Manufacturer$/i] },
  { key: 'pqr', label: 'PQR 记录', patterns: [/qualification\s*test\s*records?/i] },
  { key: 'process', label: '焊接方法', patterns: [/Welding\s*process/i] },
  { key: 'position', label: '焊接位置', patterns: [/Welding\s*position/i] },
  { key: 'jointType', label: '接头型式', patterns: [/Joint\s*type/i] },
  { key: 'layer', label: '层道', patterns: [/Welding\s*layer/i] },
  { key: 'backing', label: '背面', patterns: [/^Backing$/i] },
  { key: 'preheat', label: '预热温度', patterns: [/preheating\s*temp/i, /preheat/i, /预热/] },
  { key: 'interpass', label: '层间温度', patterns: [/interpass\s*temp/i, /层间温度/] },
  { key: 'pwht', label: '焊后热处理', patterns: [/PWHT/i, /heat\s*treatment/i, /热处理/] },
  { key: 'base1', label: '母材 1', patterns: [/Base\s*material\s*1/i] },
  { key: 'base2', label: '母材 2', patterns: [/Base\s*material\s*2/i] },
  { key: 'thickness', label: '厚度范围', patterns: [/Thickness\s*range/i] },
  { key: 'diameter', label: '管径范围', patterns: [/Outside\s*diameter/i] },
  { key: 'filler', label: '焊材', patterns: [/Filler\s*metal/i] },
  { key: 'gas', label: '保护气体', patterns: [/Shielding\s*gas/i] }
];

function overlapY(a, b) {
  const t = Math.max(a.y0, b.y0), btm = Math.min(a.y1, b.y1);
  return btm - t;
}

export function extractWps(items) {
  const withBox = (items || []).filter(it => it.box);
  if (!withBox.length) return null;
  const out = {};
  const used = new Set();

  for (const f of FIELDS) {
    for (const it of withBox) {
      if (used.has(it)) continue;
      if (!f.patterns.some(re => re.test(it.text))) continue;
      const lb = it.box;
      const h = lb.y1 - lb.y0;
      // 同行、在标签右侧最近的框
      let best = null, bestD = Infinity;
      for (const c of withBox) {
        if (c === it || used.has(c)) continue;
        const cb = c.box;
        if (cb.x0 < lb.x1 - 4) continue;                 // 必须在右侧
        if (overlapY(lb, cb) < h * 0.45) continue;        // 必须同一行
        const d = cb.x0 - lb.x1;
        if (d < bestD && d < 520) { bestD = d; best = c; }
      }
      if (best) {
        out[f.key] = { label: f.label, value: best.text.trim() };
        used.add(it); used.add(best);
      } else {
        // 有些表是「标签 值」同一框
        const m = it.text.match(/[:：]\s*(.+)$/);
        if (m && m[1].trim()) out[f.key] = { label: f.label, value: m[1].trim() };
      }
      break;
    }
  }
  return Object.keys(out).length ? out : null;
}

export function wpsSummary(w) {
  if (!w) return [];
  return Object.values(w).map(v => v.label + '：' + v.value);
}
