// PP-OCR 中文版 + 切块检测：让「一张拍全图」也能读出小字
// 关键改动（对比旧版）：
//  1) 换中文模型 ch_PP-OCRv4（旧版是 en，零汉字能力）
//  2) 检测不再把整图压到 960，而是切成 n×n 块、每块单独吃满 960
//  3) 识别时从**原图**裁框放大到 48px 高，不再用缩过的整图
//  4) 全程不创建整图 canvas（48MP 会撑爆 iOS 内存），按需裁切
const ORT_CDN = [
  'https://fastly.jsdelivr.net/npm/onnxruntime-web@1.19.2/dist/ort.min.js',
  'https://unpkg.com/onnxruntime-web@1.19.2/dist/ort.min.js'
];
const BASE = 'https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/master/';
const DET = 'onnx/PP-OCRv4/det/ch_PP-OCRv4_det_mobile.onnx';
const REC = 'onnx/PP-OCRv4/rec/ch_PP-OCRv4_rec_mobile.onnx';
const DICT = 'paddle/PP-OCRv4/rec/ch_PP-OCRv4_rec_mobile/ppocr_keys_v1.txt';

// 检测输入边长 & 每块在原图覆盖的最大边长
const DET_INPUT = 960;      // 检测模型输入（32 的倍数）
const TILE_SRC_MAX = 1920;  // 每块从原图裁多大（越小字越大，但块数越多）

let ortReady = null;
let sessions = null;
let dict = null;

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = () => res(); s.onerror = () => rej(new Error('ORT 加载失败'));
    document.head.appendChild(s);
  });
}

async function ensureOrt() {
  if (ortReady) return ortReady;
  ortReady = (async () => {
    for (const url of ORT_CDN) {
      try {
        await loadScript(url);
        if (window.ort) break;
      } catch (e) { /* next */ }
    }
    if (!window.ort) throw new Error('ONNX Runtime 加载失败，检查网络');
    const ort = window.ort;
    ort.env.wasm.wasmPaths = 'https://fastly.jsdelivr.net/npm/onnxruntime-web@1.19.2/dist/';
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.simd = true;
    return ort;
  })();
  return ortReady;
}

// 模型只下一次：进 Cache Storage，之后离线直接用
const CACHE = 'ppocr-models-v1';

async function cachedFetch(url, kind) {
  try {
    if (typeof caches !== 'undefined') {
      const c = await caches.open(CACHE);
      const hit = await c.match(url);
      if (hit) return kind === 'text' ? hit.text() : new Uint8Array(await hit.arrayBuffer());
      const r = await fetch(url);
      if (!r.ok) throw new Error('模型下载失败 ' + r.status);
      try { await c.put(url, r.clone()); } catch (e) { /* 配额满就算了 */ }
      return kind === 'text' ? r.text() : new Uint8Array(await r.arrayBuffer());
    }
  } catch (e) { /* 缓存不可用，退回直连 */ }
  const r = await fetch(url);
  if (!r.ok) throw new Error('模型下载失败 ' + r.status);
  return kind === 'text' ? r.text() : new Uint8Array(await r.arrayBuffer());
}

async function fetchBuf(path) {
  return cachedFetch(BASE + path.split('/').map(encodeURIComponent).join('/'), 'buf');
}

export async function ensureModels(onProgress) {
  if (sessions) return sessions;
  const ort = await ensureOrt();
  if (onProgress) onProgress('下载检测模型（4.7MB）…');
  const detBuf = await fetchBuf(DET);
  if (onProgress) onProgress('下载识别模型（约 11MB）…');
  const recBuf = await fetchBuf(REC);
  if (onProgress) onProgress('下载中文词库…');
  let d = '';
  try { d = await cachedFetch(BASE + DICT.split('/').map(encodeURIComponent).join('/'), 'text'); } catch (e) { d = ''; }
  {
    const raw = d.split(/\r?\n/);
    while (raw.length && raw[raw.length - 1] === '') raw.pop();
    dict = raw.map(x => (x === '' || /^\s+$/.test(x)) ? ' ' : x.replace(/^"|"$/g, ''));
  }
  if (onProgress) onProgress('初始化模型…');
  const det = await ort.InferenceSession.create(detBuf, { executionProviders: ['wasm'] });
  const rec = await ort.InferenceSession.create(recBuf, { executionProviders: ['wasm'] });
  sessions = { ort, det, rec };
  return sessions;
}

// ── 英文去空格还原（中文不用，靠 CJK 判断跳过）──
import { TERMS } from '../data/glossary.js';

const DRAWING_WORDS = [
  'FIXED SUPPORT RING', 'SLIDING SUPPORT RING', 'VACUUM RING', 'DOUBLING PLATE', 'SHELL', 'DETAIL',
  'SECTION', 'LOOKING FORE', 'TOTAL', 'PAGE', 'FLANGE', 'ELBOW', 'TEE', 'REDUCER', 'GASKET', 'BOLT', 'NUT',
  'WELD', 'PIPE', 'PLATE', 'BRACKET', 'STOPPER', 'ACC', 'NOTE', 'SCALE', 'REV', 'PROJECT', 'TITLE', 'DRAWING',
  'MATERIAL', 'THICKNESS', 'RADIUS', 'ANGLE', 'LENGTH', 'WIDTH', 'HEIGHT', 'SURFACE', 'FINISH', 'TOLERANCE'
];

let _vocab = null;
function vocab() {
  if (_vocab) return _vocab;
  const m = new Map();
  const add = (t) => {
    const clean = String(t || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();
    if (clean.length >= 3) {
      const key = clean.replace(/\s+/g, '');
      if (key.length >= 3 && !m.has(key)) m.set(key, clean);
    }
  };
  for (const t of TERMS) { add(t.e); add(t.a); }
  for (const w of DRAWING_WORDS) add(w);
  _vocab = m;
  return m;
}

function editDist(a, b) {
  const n = a.length, m = b.length;
  if (Math.abs(n - m) > 2) return 99;
  const dp = new Array(m + 1);
  for (let j = 0; j <= m; j++) dp[j] = j;
  for (let i = 1; i <= n; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= m; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[m];
}

const HAS_CJK = /[\u4e00-\u9fff]/;

// 中英混排：只修复 ASCII 片段，中文片段原样保留
export function respace(text) {
  const raw = String(text || '').trim();
  if (!raw) return raw;
  if (HAS_CJK.test(raw)) {
    // 按「汉字段 / 非汉字段」切，保留原空白（含空格的分隔符要留着）
    const parts = raw.match(/[\u4e00-\u9fff]+|[^\u4e00-\u9fff]+/g) || [];
    return parts
      .map(seg => (HAS_CJK.test(seg) ? seg : respaceAsciiKeepSpace(seg)))
      .join('')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }
  return respaceAscii(raw);
}

// 中英混排时用：保留段首段尾的空格，只修中间那段 ASCII
function respaceAsciiKeepSpace(seg) {
  const m = seg.match(/^(\s*)([\s\S]*?)(\s*)$/);
  const [, lead, core, tail] = m;
  if (!core) return seg;
  return lead + respaceAscii(core) + tail;
}

function respaceAscii(raw0) {
  const raw = String(raw0 || '').replace(/\s{2,}/g, ' ').trim();
  if (!raw) return '';
  if (/\s/.test(raw)) return raw;
  // 带结构符的串（编号 2-225-08、规格 FB200X20、角度 34°15'）一律原样，
  // 一旦进词典拆词就会被吃掉连字符，变成错数据
  if (/[-–—/.·°'"×]/.test(raw)) return raw;
  const key = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (key.length < 4) return raw;
  const V = vocab();
  if (V.has(key)) return V.get(key);
  const byLen = Array.from(V.keys()).sort((a, b) => b.length - a.length);
  let i = 0; const out = [];
  while (i < key.length) {
    let hit = null, hitScore = 1e9;
    for (const w of byLen) {
      if (w.length > key.length - i) continue;
      const seg = key.substr(i, w.length);
      const d = w.length >= 5 ? editDist(seg, w) : (seg === w ? 0 : 99);
      const tol = w.length >= 9 ? 2 : (w.length >= 6 ? 1 : 0);
      if (d <= tol && d < hitScore) { hit = w; hitScore = d; }
    }
    if (hit) { out.push(V.get(hit)); i += hit.length; }
    else {
      let j = i;
      while (j < key.length) {
        let ok = false;
        for (const w of byLen) { if (w.length >= 3 && w.length <= key.length - j && key.startsWith(w, j)) { ok = true; break; } }
        if (ok) break;
        j++;
      }
      out.push(key.slice(i, j));
      i = j;
    }
  }
  return out.join(' ').replace(/\s{2,}/g, ' ').trim();
}

// 图纸常用符号修复：字体里没有 Ø 时会被认成 O / 0
function fixSymbols(t) {
  return String(t || '')
    .replace(/^[O0oQ]\s?(?=\d{3}\b)/, 'Ø')
    .replace(/\bDIA\s?(?=\d{3}\b)/i, 'Ø');
}

// ── 图像 → NCHW Float32 ──
function toTensor(ort, canvas, mean, std) {
  const w = canvas.width, h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const d = ctx.getImageData(0, 0, w, h).data;
  const f = new Float32Array(3 * w * h);
  const m = mean || [0.485, 0.456, 0.406];
  const s = std || [0.229, 0.224, 0.225];
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    f[p] = (d[i] / 255 - m[0]) / s[0];
    f[w * h + p] = (d[i + 1] / 255 - m[1]) / s[1];
    f[2 * w * h + p] = (d[i + 2] / 255 - m[2]) / s[2];
  }
  return new ort.Tensor('float32', f, [1, 3, h, w]);
}

// ── 概率图 → 文本框（3×3 膨胀 + 连通域）──
function boxesFromProb(prob, w, h, thr) {
  const bin = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) bin[i] = prob[i] > thr ? 1 : 0;
  // 膨胀：把相邻笔画连成一个词块（旧版没有这步，字会碎成单字母）
  const dil = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!bin[y * w + x]) continue;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; if (xx < 0 || xx >= w) continue;
          dil[yy * w + xx] = 1;
        }
      }
    }
  }
  const seen = new Uint8Array(w * h);
  const boxes = [];
  const stack = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!dil[i] || seen[i]) continue;
    let sp = 0; stack[sp++] = i; seen[i] = 1;
    let x0 = w, y0 = h, x1 = -1, y1 = -1, cnt = 0;
    while (sp) {
      const p = stack[--sp];
      const x = p % w, y = (p / w) | 0;
      cnt++;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && dil[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < w - 1 && dil[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
      if (y > 0 && dil[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[sp++] = p - w; }
      if (y < h - 1 && dil[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[sp++] = p + w; }
    }
    if (cnt < 12) continue;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw < 3 || bh < 3) continue;
    if (bw > w * 0.97 && bh > h * 0.97) continue;
    if (bh > 4 * bw) continue; // 竖排/噪声
    boxes.push({ x0: x0 - 1, y0: y0 - 1, x1: x1 + 1, y1: y1 + 1 });
  }
  return boxes;
}

// 源对象尺寸（Image / canvas / bitmap 都支持）
function srcSize(src) {
  return {
    w: src.naturalWidth || src.width,
    h: src.naturalHeight || src.height
  };
}

function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = 'high';
  return c;
}

// ── 切块检测：整图分成 n×n，每块单独缩放到 960 ──
export async function detect(src, onProgress) {
  const { ort, det } = await ensureModels();
  const { w: SW, h: SH } = srcSize(src);
  const n = Math.max(1, Math.ceil(Math.max(SW, SH) / TILE_SRC_MAX));
  const cols = Math.ceil(SW / (SW / n));           // 保持方形切块
  const tileW = Math.ceil(SW / n), tileH = Math.ceil(SH / n);
  const overlap = 0.12;
  const padW = Math.round(tileW * overlap), padH = Math.round(tileH * overlap);
  const all = [];
  const total = n * n;
  let done = 0;

  for (let ty = 0; ty < n; ty++) {
    for (let tx = 0; tx < n; tx++) {
      const sx = Math.max(0, Math.round(tx * tileW - padW));
      const sy = Math.max(0, Math.round(ty * tileH - padH));
      const sw = Math.min(SW - sx, Math.round(tileW + padW * 2));
      const sh = Math.min(SH - sy, Math.round(tileH + padH * 2));
      if (sw < 8 || sh < 8) continue;

      // 缩放到不超过 960，并对齐 32
      const ratio = Math.min(1, DET_INPUT / Math.max(sw, sh));
      const dw = Math.max(32, Math.round(sw * ratio / 32) * 32);
      const dh = Math.max(32, Math.round(sh * ratio / 32) * 32);
      const c = mkCanvas(dw, dh);
      c.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, dw, dh);

      const t = toTensor(ort, c);
      const feeds = {}; feeds[det.inputNames ? det.inputNames[0] : 'x'] = t;
      let out;
      try { out = await det.run(feeds); } catch (e) { continue; }
      const key = det.outputNames ? det.outputNames[0] : Object.keys(out)[0];
      const o = out[key];
      const dims = o.dims;
      const pw = dims[dims.length - 1], ph = dims[dims.length - 2];
      const boxes = boxesFromProb(o.data, pw, ph, 0.3);

      // 概率图坐标 → 原图坐标
      const kx = sw / pw, ky = sh / ph;
      for (const b of boxes) {
        const x0 = sx + b.x0 * kx, y0 = sy + b.y0 * ky;
        const x1 = sx + (b.x1 + 1) * kx, y1 = sy + (b.y1 + 1) * ky;
        const mw = (x1 - x0) * 0.04, mh = (y1 - y0) * 0.06;
        all.push({
          x0: Math.max(0, x0 - mw), y0: Math.max(0, y0 - mh),
          x1: Math.min(SW, x1 + mw), y1: Math.min(SH, y1 + mh)
        });
      }
      done++;
      if (onProgress) onProgress(done / total);
      // 让出主线程，避免手机卡死
      await new Promise(r => setTimeout(r, 0));
    }
  }
  return dedupe(all);
}

// 切块有重叠 → 同一文字会被检出多次，按框中心去重
function dedupe(boxes) {
  const out = [];
  for (const b of boxes) {
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const h = b.y1 - b.y0;
    let dup = false;
    for (const o of out) {
      const ocx = (o.x0 + o.x1) / 2, ocy = (o.y0 + o.y1) / 2;
      if (Math.abs(cx - ocx) < h * 0.6 && Math.abs(cy - ocy) < h * 0.6) { dup = true; break; }
    }
    if (!dup) out.push(b);
  }
  return out;
}

// ── 识别单行：从原图裁框，放大到 48px 高 ──
async function recognizeBox(src, box) {
  const { ort, rec } = sessions;
  const w0 = Math.max(1, box.x1 - box.x0), h0 = Math.max(1, box.y1 - box.y0);
  const H = 48;
  const ratio = w0 / h0;
  const W = Math.max(24, Math.min(1280, Math.round(H * ratio)));
  const c = mkCanvas(W, H);
  c.getContext('2d').drawImage(src, box.x0, box.y0, w0, h0, 0, 0, W, H);
  const t = toTensor(ort, c, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
  const feeds = {}; feeds[rec.inputNames ? rec.inputNames[0] : 'x'] = t;
  const out = await rec.run(feeds);
  const key = rec.outputNames ? rec.outputNames[0] : Object.keys(out)[0];
  const o = out[key];
  const dims = o.dims;                 // [1, T, C]
  const T = dims[1], C = dims[2];
  const data = o.data;
  let prev = -1, text = '', score = 0, n = 0;
  for (let ti = 0; ti < T; ti++) {
    let best = -1, bestI = 0;
    for (let ci = 0; ci < C; ci++) {
      const v = data[ti * C + ci];
      if (v > best) { best = v; bestI = ci; }
    }
    if (bestI !== 0 && bestI !== prev) {
      const ch = dict && dict[bestI - 1] != null ? dict[bestI - 1] : '';
      if (ch) { text += ch; score += best; n++; }
    }
    prev = bestI;
  }
  return { text: fixSymbols(respace(text)), conf: n ? score / n : 0 };
}

export async function recognize(src, boxes, onProgress) {
  const res = [];
  for (let i = 0; i < boxes.length; i++) {
    if (onProgress) onProgress(i / Math.max(1, boxes.length));
    try {
      const r = await recognizeBox(src, boxes[i]);
      if (r.text) {
        const conf = Math.round((r.conf <= 1 ? r.conf * 100 : r.conf));
        const t = r.text;
        // 噪声：低置信 + 很短 + 既无数字也无汉字（图纸上的短串必须带信息才留）
        const noise = conf < 55 && t.length <= 3 && !/[0-9\u4e00-\u9fff]/.test(t);
        if (!noise) res.push({ text: t, conf, box: boxes[i] });
      }
    } catch (e) { /* 跳过单块失败 */ }
    if (i % 8 === 7) await new Promise(r => setTimeout(r, 0));
  }
  return res;
}

/**
 * 主入口
 * @param src HTMLImageElement / HTMLCanvasElement / ImageBitmap
 * @param hooks { onStatus, onProgress }
 */
export async function runPpOcr(src, hooks = {}) {
  await ensureModels(hooks.onStatus);
  if (hooks.onStatus) hooks.onStatus('切块检测文字区域…');
  const boxes = await detect(src, p => {
    if (hooks.onProgress) hooks.onProgress(p * 0.35);
  });
  if (!boxes.length) return { boxes: [], items: [] };
  if (hooks.onStatus) hooks.onStatus(`识别 ${boxes.length} 个文字块…`);
  const items = await recognize(src, boxes, i => {
    if (hooks.onProgress) hooks.onProgress(0.35 + i * 0.65);
  });
  return { boxes, items };
}

// 给测试/调试用
export const _internals = { boxesFromProb, dedupe, srcSize };
