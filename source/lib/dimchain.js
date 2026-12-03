// 尺寸链校验：把图上的尺寸数字按行/列分组，检查「各段之和 = 总尺寸」
// 这是几何层第一个能力：不靠模型，纯算术交叉验证，能自己抓出读错的数字

const MIN_LEN = 100;      // 小于 100 的多是板厚/间距，不参与长向链
const TOL = 0.004;        // 允许 0.4% 误差（读数与几何微差）

function toVal(t) {
  const s = String(t || '').replace(/[ØΦφRr□]/g, '').replace(/,/g, '').trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = parseFloat(s);
  return isFinite(v) ? v : null;
}

// 按某一轴分组：同一行（y 接近）或同一列（x 接近）
function cluster(items, axis) {
  const key = axis === 'h' ? 'y' : 'x';
  const sorted = items.slice().sort((a, b) => (a[key] - b[key]));
  const groups = [];
  for (const it of sorted) {
    const h = it.box.y1 - it.box.y0;
    const tol = Math.max(8, h * 1.4);
    let g = groups.find(g => Math.abs(g.center - it[key]) <= tol);
    if (!g) { g = { center: it[key], items: [] }; groups.push(g); }
    g.items.push(it);
    g.center = g.items.reduce((s, x) => s + x[key], 0) / g.items.length;
  }
  return groups.filter(g => g.items.length >= 3);
}

function sumOf(arr) { return arr.reduce((s, x) => s + x, 0); }

// 判定一条链
// 两种情形都要认：
//  ① 组内有一个大数，其余各段之和 = 它（总尺寸与分段画在同一行/列）
//  ② 组内各段之和 = 图上另一个数字（总尺寸单独标在邻近行/列）
function checkChain(vals, allVals) {
  if (vals.length < 3) return null;
  const sum = sumOf(vals);
  const findMatch = (v, exclude) => {
    for (const t of allVals) {
      if (exclude && t === exclude) continue;
      if (t <= 0) continue;
      if (Math.abs(t - v) / t <= TOL) return t;
    }
    return null;
  };

  // ① 组内自含总尺寸
  for (const t of vals.slice().sort((a, b) => b - a)) {
    if (t < 50) continue;
    const others = vals.filter(v => v !== t);
    if (others.length < 2) continue;
    const s2 = sumOf(others);
    if (Math.abs(s2 - t) / t <= TOL) {
      return { total: t, parts: others, sum: s2, diff: s2 - t, closed: true, outliers: [] };
    }
  }

  // ② 组内求和，去外部找总尺寸
  let ext = findMatch(sum, null);
  if (ext != null) return { total: ext, parts: vals, sum, diff: sum - ext, closed: true, outliers: [] };

  // 不给「剔除离群值去凑闭合」的机会——那会把读错的数字藏起来。
  // 改成：差额本身是否是图上存在的数字？是则提示「可能漏了一段」，否则直接判矛盾。
  // 不闭合：用「全图最大的尺寸」作为总尺寸来报（组内最大往往是分段，不是总长）
  const t = Math.max(...allVals);
  const s3 = sum;
  const gap = Math.abs(t - s3);
  const gapIsReal = allVals.some(v => Math.abs(v - gap) / Math.max(gap, 1) <= TOL);
  return { total: t, parts: vals, sum: s3, diff: s3 - t, closed: false, outliers: [],
           missing: gapIsReal ? gap : null };
}

/**
 * @param items [{text, conf, box}]
 * @returns {{chains: Array, summary: object}}
 */
export function checkDimensions(items) {
  const nums = [];
  for (const it of items || []) {
    const v = toVal(it.text);
    if (v == null || v < MIN_LEN) continue;
    if (!it.box) continue;
    nums.push({ v, text: it.text, conf: it.conf, x: (it.box.x0 + it.box.x1) / 2, y: (it.box.y0 + it.box.y1) / 2, box: it.box });
  }
  if (nums.length < 3) return { chains: [], summary: { ok: true, checked: 0, note: '尺寸太少，跳过校验' } };

  const allVals = nums.map(n => n.v);
  const chains = [];
  for (const axis of ['h', 'v']) {
    for (const g of cluster(nums, axis)) {
      const vals = g.items.map(x => x.v);
      const r = checkChain(vals, allVals);
      if (r) chains.push({ axis, ...r, count: g.items.length });
    }
  }
  // 只保留「最大值为该组最大」且段数 ≥3 的链，按尺寸从大到小
  chains.sort((a, b) => b.total - a.total);

  const bad = chains.filter(c => !c.closed);
  return {
    chains,
    summary: {
      ok: bad.length === 0,
      checked: chains.length,
      closed: chains.length - bad.length,
      bad: bad.length
    }
  };
}

// 生成给人看的一行结论
export function describe(res) {
  if (!res.chains.length) return '没有找到可校验的尺寸链';
  const out = [];
  for (const c of res.chains) {
    const dir = c.axis === 'h' ? '水平' : '垂直';
    if (c.closed) {
      out.push(`${dir}链闭合：${c.parts.join(' + ')} = ${c.total}`);
    } else if (c.missing) {
      out.push(`${dir}链缺一段：各段合计 ${c.sum}，总尺寸 ${c.total}，差 ${Math.abs(c.diff)} —— 图上正好有这个数，可能漏读一段`);
    } else {
      out.push(`${dir}链矛盾：各段合计 ${c.sum}，总尺寸 ${c.total}，差 ${c.diff > 0 ? '+' : ''}${c.diff} —— 数字读错或缺标注，需复核`);
    }
  }
  return out.join('\n');
}
