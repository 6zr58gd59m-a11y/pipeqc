// 图片翻译：图 → PP-OCR 识别 → 术语库优先 + 在线翻译 → 返回双语行 + 叠图
import { runPpOcr } from './ppocr.js';
import { glossaryTranslate } from '../data/glossary.js';
import { translateLines } from './translate.js';
import { readPdf } from './pdfin.js';

// 图纸/焊接常见整句术语（机器翻译会翻错，必须优先本地替换）
const PHRASES = [
  ['FIXED SUPPORT RING', '固定支撑环'],
  ['SLIDING SUPPORT RING', '滑动支撑环'],
  ['SUPPORT RING', '支撑环'],
  ['DOUBLING PLATE', '覆板'],
  ['DOUBLING', '覆板'],
  ['VACUUM RING', '真空环'],
  ['SHELL', '壳体'],
  ['LOOKING FORE', '视向'],
  ['LOOKING FORE', '视向'],
  ['DETAIL', '详图'],
  ['SECTION', '剖面'],
  ['TOTAL', '合计'],
  ['PAGE', '页码'],
  ['BRACKET', '筋板'],
  ['STOPPER', '挡板'],
  ['FLANGE', '法兰'],
  ['WELD', '焊缝'],
  ['SHELL COURSE', '筒节'],
  ['NO SCALLOPS', '不得有凹口'],
  ['FULL PENETRATION', '全熔透'],
  ['BACKING', '背面衬垫'],
  ['PREHEATING', '预热'],
  ['INTERPASS', '层间'],
  ['SHIELDING GAS', '保护气体'],
  ['BASE MATERIAL', '母材'],
  ['THICKNESS', '厚度'],
  ['JOINT TYPE', '接头型式'],
  ['REVISION', '版次'],
  ['MANUFACTURER', '制造商'],
  ['WELDING PROCEDURE SPECIFICATION', '焊接工艺规程'],
  ['WELDING PROCEDURE', '焊接工艺'],
  ['SPECIFICATION', '规范'],
  ['QUALIFICATION', '评定'],
  ['POSITION', '位置'],
  ['LAYER', '层道']
].sort((a, b) => b[0].length - a[0].length);

function phraseFirst(text) {
  let out = String(text || '');
  let hit = false;
  for (const [en, zh] of PHRASES) {
    const re = new RegExp('(^|[^A-Za-z])' + en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[^A-Za-z]|$)', 'gi');
    if (re.test(out)) { out = out.replace(re, (m, p1) => p1 + zh); hit = true; }
  }
  return hit ? out.replace(/\s{2,}/g, ' ').trim() : null;
}

function glossaryFirst(text) {
  try {
    const r = glossaryTranslate(text, 'en2zh');
    if (r && r.text && r.text.trim() && r.text.trim() !== String(text).trim() && (r.hits || []).length) {
      return r.text.trim();
    }
  } catch (e) {}
  return null;
}

// 把译文画到图上，返回 dataURL
export function drawOverlay(img, items, trMap, maxW = 1600) {
  const ratio = Math.min(1, maxW / img.naturalWidth);
  const w = Math.round(img.naturalWidth * ratio);
  const h = Math.round(img.naturalHeight * ratio);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, w, h);
  for (const it of items) {
    if (!it.box) continue;
    const tr = trMap.get((it.text || '').trim());
    if (!tr) continue;
    const bx = it.box.x0 * ratio, by = it.box.y0 * ratio;
    const bw = Math.max(8, (it.box.x1 - it.box.x0) * ratio);
    const bh = Math.max(8, (it.box.y1 - it.box.y0) * ratio);
    x.fillStyle = 'rgba(255,255,255,0.95)';
    x.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    let fs = Math.max(8, Math.round(bh * 0.8));
    x.font = fs + 'px -apple-system, "PingFang SC", system-ui';
    while (fs > 7 && x.measureText(tr).width > bw) {
      fs -= 1;
      x.font = fs + 'px -apple-system, "PingFang SC", system-ui';
    }
    x.fillStyle = '#0B4FA8';
    x.fillText(tr, bx, by + bh * 0.78);
  }
  return c.toDataURL('image/jpeg', 0.9);
}

export async function translateFile(file, hooks = {}) {
  const isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name || '');
  let source;
  if (isPdf) {
    if (hooks.onStatus) hooks.onStatus('读取 PDF…');
    const buf = await file.arrayBuffer();
    const res = await readPdf(buf, { targetW: 2400 });
    if (res.mode === 'text') {
      // 矢量 PDF：直接有文字层，跳过识别
      const units = res.units;
      const { rows, trMap } = await translateUnits(units, hooks);
      return { mode: 'text', items: units, rows, trMap, overlay: null, lines: res.lines };
    }
    source = res.dataUrl;
  } else {
    source = await new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = () => rej(new Error('读取图片失败'));
      fr.readAsDataURL(file);
    });
  }

  const img = await new Promise((res, rej) => {
    const i2 = new Image();
    i2.onload = () => res(i2); i2.onerror = () => rej(new Error('图片读取失败'));
    i2.src = source;
  });

  const MAXS = 2400;
  const r = Math.min(1, MAXS / Math.max(img.naturalWidth, img.naturalHeight));
  const cw = Math.round(img.naturalWidth * r), ch = Math.round(img.naturalHeight * r);
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, cw, ch);
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(img, 0, 0, cw, ch);

  const res = await runPpOcr(cv, {
    onStatus: hooks.onStatus,
    onProgress: p => hooks.onProgress && hooks.onProgress(0.1 + p * 0.6)
  });
  const k = img.naturalWidth / cw;
  const items = res.items.map(it => ({
    text: it.text, conf: it.conf,
    box: { x0: it.box.x0 * k, y0: it.box.y0 * k, x1: it.box.x1 * k, y1: it.box.y1 * k }
  }));

  const { rows, trMap } = await translateUnits(items, hooks);
  if (hooks.onStatus) hooks.onStatus('正在生成译文图…');
  const overlay = drawOverlay(img, items, trMap);
  return { mode: 'image', items, rows, trMap, overlay, image: source };
}

async function translateUnits(items, hooks) {
  const seen = new Set();
  const list = [];
  for (const it of items) {
    const t = (it.text || '').trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    list.push(t);
    if (list.length >= 60) break;
  }
  const trMap = new Map();
  const pending = [];
  for (const t of list) {
    const ph = phraseFirst(t);
    if (ph) { trMap.set(t, ph); continue; }
    const g = glossaryFirst(t);
    if (g) trMap.set(t, g);
    else pending.push(t);
  }
  let apiRows = [];
  if (pending.length) {
    if (hooks.onStatus) hooks.onStatus('翻译 ' + pending.length + ' 行…');
    apiRows = await translateLines(pending, 'en', 'zh-CN', {
      limit: 60, gap: 110,
      onProgress: (p, i, total) => hooks.onProgress && hooks.onProgress(0.7 + (i / Math.max(1, total)) * 0.28)
    });
    for (const r of apiRows) {
      if (r.dst && r.dst.trim() && r.dst.trim() !== r.src.trim()) trMap.set(r.src.trim(), r.dst.trim());
    }
  }
  const rows = list.map(t => ({
    src: t,
    dst: trMap.get(t) || '',
    state: trMap.get(t) ? 'ok' : (apiRows.find(r => r.src === t) || {}).state || 'skip'
  }));
  return { rows, trMap };
}
