// 推导层：用图上读到的数值做工程核算（不是话术，是算出来的）
export function deriveAll(blocks, rings) {
  const perBlock = [];
  let totalWeight = 0;
  let totalLength = 0;

  for (const b of blocks || []) {
    // 段长：取该段识别到的最大 4~6 位数（总长通常是最大的那个）
    const len = b.totals && b.totals.length ? Math.max.apply(null, b.totals) : null;
    const w = b.weightSum;
    // len 单位是 mm，换算成 m 再算单位长度重量（t/m）
    const unitW = (len && w) ? Math.round((w / (len / 1000)) * 100) / 100 : null;
    if (w) totalWeight += w;
    if (len) totalLength += len;
    // 重量项数与筒节数明显不匹配 → 数据可能不全，推导要打折
    const courseCount = (b.courses && b.courses.length) || 0;
    const weightIncomplete = courseCount > 0 && b.weightCount != null && b.weightCount < Math.max(2, courseCount - 1);
    perBlock.push({
      weightIncomplete,
      block: b.block,
      length: len,
      weight: w,
      unitWeight: unitW,
      courses: b.courses.length,
      rings: b.rings.length,
      ringPerCourse: b.courses.length ? Math.round((b.rings.length / b.courses.length) * 10) / 10 : null
    });
  }

  const ringCount = (rings || []).length;
  const ringBlocks = new Set((rings || []).map(r => r.block).filter(Boolean));
  const blocksWithoutRing = perBlock.filter(b => b.rings === 0 && b.courses > 0).map(b => b.block);

  const findings = [];
  // 单位长度重量差异：反映吊装难度与是否需要分吊
  const incomplete = perBlock.filter(b => b.weightIncomplete).map(b => b.block);
  if (incomplete.length) {
    findings.push({
      level: 'warn',
      title: '重量数据不完整',
      detail: incomplete.join('、') + ' 段的重量项数少于筒节数，很可能是重量表被裁切或未识别全。下面的单位重量与合计会偏小，请补齐后再用于吊装核算。'
    });
  }
  const withU = perBlock.filter(b => b.unitWeight != null && !b.weightIncomplete);
  if (withU.length >= 2) {
    const max = withU.reduce((a, b) => (a.unitWeight > b.unitWeight ? a : b));
    const min = withU.reduce((a, b) => (a.unitWeight < b.unitWeight ? a : b));
    if (max.block !== min.block && min.unitWeight > 0) {
      const ratio = max.unitWeight / min.unitWeight;
      findings.push({
        level: ratio > 1.3 ? 'warn' : 'info',
        title: '各段单位长度重量差异',
        detail: max.block + ' 段最重（' + max.unitWeight + ' t/m），' + min.block + ' 段最轻（' + min.unitWeight + ' t/m），相差 ' + Math.round((ratio - 1) * 100) + '%。' +
          (ratio > 1.3 ? '差异较大，说明该段局部结构密集（环/支撑/接管多），吊装与翻身要单独评估。' : '分布较均匀。')
      });
    }
  }
  // 段长不均衡
  const withL = perBlock.filter(b => b.length);
  if (withL.length >= 2) {
    const lens = withL.map(b => b.length);
    const avg = lens.reduce((s, x) => s + x, 0) / lens.length;
    const dev = withL.map(b => ({ block: b.block, len: b.length, pct: Math.round(((b.length - avg) / avg) * 100) }));
    const big = dev.filter(d => Math.abs(d.pct) >= 15);
    if (big.length) {
      findings.push({
        level: 'info',
        title: '分段长度不均衡',
        detail: big.map(d => d.block + ' 段 ' + d.len + 'mm（偏离平均 ' + (d.pct > 0 ? '+' : '') + d.pct + '%）').join('，') +
          '。长度差异大通常是为了匹配运输/吊装能力或避开加强环，属于设计意图，但合拢余量要按最长段控制。'
      });
    }
  }
  // 环覆盖
  if (ringCount) {
    findings.push({
      level: 'info',
      title: '真空环覆盖情况',
      detail: '共 ' + ringCount + ' 个，分布在 ' + ringBlocks.size + ' 个段' +
        (blocksWithoutRing.length ? '；' + blocksWithoutRing.join('、') + ' 段未识别到环——确认是设计如此还是漏读' : '；各段均有环')
    });
  }
  // 重量与节数的关系
  const heavy = perBlock.filter(b => b.weight != null && !b.weightIncomplete).sort((a, b) => b.weight - a.weight)[0];
  if (heavy && perBlock.length > 1) {
    findings.push({
      level: 'info',
      title: '最重分段',
      detail: heavy.block + ' 段 ' + heavy.weight + 't（' + heavy.courses + ' 节）——吊车站位与索具选型按这一段校核。'
    });
  }

  return {
    perBlock,
    totalWeight: Math.round(totalWeight * 10) / 10,
    totalLength,
    ringCount,
    ringBlocks: Array.from(ringBlocks).sort(),
    blocksWithoutRing,
    findings
  };
}
