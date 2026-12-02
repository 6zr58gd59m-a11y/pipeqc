// PP-OCR（PaddleOCR 的 ONNX 版本）：深度学习 OCR，识别率远高于 tesseract
// 模型来自 ModelScope 的 RapidAI/RapidOCR（en 检测 + en 识别），全程本地运行。
const ORT_CDN = [
  'https://fastly.jsdelivr.net/npm/onnxruntime-web@1.19.2/dist/ort.min.js',
  'https://unpkg.com/onnxruntime-web@1.19.2/dist/ort.min.js'
];
const BASE = 'https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/master/';
const DET = 'onnx/PP-OCRv4/det/en_PP-OCRv3_det_mobile.onnx';
const REC = 'onnx/PP-OCRv4/rec/en_PP-OCRv4_rec_mobile.onnx';
const DICT = 'paddle/PP-OCRv4/rec/en_PP-OCRv4_rec_mobile/en_dict.txt';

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

async function fetchBuf(path) {
  const r = await fetch(BASE + path.split('/').map(encodeURIComponent).join('/'));
  if (!r.ok) throw new Error('模型下载失败 ' + r.status);
  return new Uint8Array(await r.arrayBuffer());
}

export async function ensureModels(onProgress) {
  if (sessions) return sessions;
  const ort = await ensureOrt();
  if (onProgress) onProgress('下载检测模型（2.3MB）…');
  const detBuf = await fetchBuf(DET);
  if (onProgress) onProgress('下载识别模型（7.3MB）…');
  const recBuf = await fetchBuf(REC);
  if (onProgress) onProgress('下载字库…');
  let d = '';
  try { d = await (await fetch(BASE + DICT.split('/').map(encodeURIComponent).join('/'))).text(); } catch (e) { d = ''; }
  {
    const raw = d.split(/\r?\n/);
    // 去掉文件末尾的空行（会整体错位一格）
    while (raw.length && raw[raw.length - 1] === '') raw.pop();
    // 纯空白项一律当空格
    dict = raw.map(x => (x === '' || /^\s+$/.test(x)) ? ' ' : x.replace(/^"|"$/g, ''));
  }
  if (onProgress) onProgress('初始化模型…');
  const det = await ort.InferenceSession.create(detBuf, { executionProviders: ['wasm'] });
  const rec = await ort.InferenceSession.create(recBuf, { executionProviders: ['wasm'] });
  sessions = { ort, det, rec };
  return sessions;
}


// ── 释疑后处理：PP-OCR 的 en 模型常丢空格、混淆 I/L/T ──
// 用「术语库 + 图纸常用词」把去空格串还原成带空格的正确写法
import { TERMS } from '../data/glossary.js';

const DRAWING_WORDS = [
  'FIXED SUPPORT RING','SLIDING SUPPORT RING','VACUUM RING','DOUBLING PLATE','SHELL','DETAIL',
  'SECTION','LOOKING FORE','TOTAL','PAGE','FLANGE','ELBOW','TEE','REDUCER','GASKET','BOLT','NUT',
  'WELD','PIPE','PLATE','BRACKET','STOPPER','ACC','NOTE','SCALE','REV','PROJECT','TITLE','DRAWING',
  'MATERIAL','THICKNESS','RADIUS','ANGLE','LENGTH','WIDTH','HEIGHT','SURFACE','FINISH','TOLERANCE'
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

// 编辑距离（只算替换/插入/删除，长度差 ≤2 时足够）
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

// 把粘连的整行拆回带空格的形式
export function respace(text) {
  const raw = String(text || '').trim();
  if (!raw) return raw;
  if (/\s/.test(raw)) return raw.replace(/\s{2,}/g, ' ').trim();
  const key = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (key.length < 4) return raw;
  const V = vocab();
  if (V.has(key)) return V.get(key);
  // 贪心拆词：从长到短匹配词库里的词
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
      // 落单字符累积成一段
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

// ── 图像 → NCHW Float32（PP-OCR 归一化）──
function toTensor(ort, canvas, mean, std, scale) {
  const w = canvas.width, h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const d = ctx.getImageData(0, 0, w, h).data;
  const f = new Float32Array(3 * w * h);
  const m = mean || [0.485, 0.456, 0.406];
  const s = std || [0.229, 0.224, 0.225];
  const k = scale == null ? 1 / 255 : scale;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    f[p] = (d[i] * k - m[0]) / s[0];
    f[w * h + p] = (d[i + 1] * k - m[1]) / s[1];
    f[2 * w * h + p] = (d[i + 2] * k - m[2]) / s[2];
  }
  return new ort.Tensor('float32', f, [1, 3, h, w]);
}

// ── 连通域找文本框（DB 概率图 → 框）──
function boxesFromProb(prob, w, h, thr) {
  const bin = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) bin[i] = prob[i] > thr ? 1 : 0;
  const seen = new Uint8Array(w * h);
  const boxes = [];
  const stack = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!bin[i] || seen[i]) continue;
    let sp = 0; stack[sp++] = i; seen[i] = 1;
    let x0 = w, y0 = h, x1 = -1, y1 = -1, cnt = 0;
    while (sp) {
      const p = stack[--sp];
      const x = p % w, y = (p / w) | 0;
      cnt++;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && bin[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < w - 1 && bin[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
      if (y > 0 && bin[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[sp++] = p - w; }
      if (y < h - 1 && bin[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[sp++] = p + w; }
    }
    if (cnt < 12) continue;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw < 4 || bh < 6) continue;
    if (bw > w * 0.95 && bh > h * 0.95) continue;
    boxes.push({ x0, y0, x1, y1 });
  }
  return boxes;
}

// ── 检测 ──
export async function detect(canvas, onProgress) {
  const { ort, det } = await ensureModels(onProgress);
  const MAXS = 960;
  const ratio = Math.min(1, MAXS / Math.max(canvas.width, canvas.height));
  const w = Math.max(32, Math.round(canvas.width * ratio / 32) * 32);
  const h = Math.max(32, Math.round(canvas.height * ratio / 32) * 32);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(canvas, 0, 0, w, h);
  const t = toTensor(ort, c);
  const feeds = {};
  const name = det.inputNames ? det.inputNames[0] : 'x';
  feeds[name] = t;
  const out = await det.run(feeds);
  const key = det.outputNames ? det.outputNames[0] : Object.keys(out)[0];
  const o = out[key];
  const dims = o.dims;                    // [1,1,H,W]
  const pw = dims[dims.length - 1], ph = dims[dims.length - 2];
  const prob = o.data;
  const boxes = boxesFromProb(prob, pw, ph, 0.3);
  // 映射回原图坐标并外扩
  const sx = canvas.width / pw, sy = canvas.height / ph;
  return boxes.map(b => {
    const mx = (b.x1 - b.x0) * 0.06 * sx, my = (b.y1 - b.y0) * 0.10 * sy;
    return {
      x0: Math.max(0, b.x0 * sx - mx), y0: Math.max(0, b.y0 * sy - my),
      x1: Math.min(canvas.width, (b.x1 + 1) * sx + mx), y1: Math.min(canvas.height, (b.y1 + 1) * sy + my)
    };
  });
}

// ── 识别单行 ──
async function recognizeBox(canvas, box) {
  const { ort, rec } = sessions;
  const w0 = box.x1 - box.x0, h0 = box.y1 - box.y0;
  const H = 48, W = Math.max(16, Math.min(320, Math.round(H * (w0 / Math.max(1, h0)))));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.drawImage(canvas, box.x0, box.y0, w0, h0, 0, 0, W, H);
  const t = toTensor(ort, c, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
  const feeds = {}; feeds[rec.inputNames ? rec.inputNames[0] : 'x'] = t;
  const out = await rec.run(feeds);
  const key = rec.outputNames ? rec.outputNames[0] : Object.keys(out)[0];
  const o = out[key];
  const dims = o.dims;                  // [1, T, C]
  const T = dims[1], C = dims[2];
  const data = o.data;
  let prev = -1, text = '', score = 0, n = 0;
  for (let t = 0; t < T; t++) {
    let best = 0, bestI = 0;
    for (let ci = 0; ci < C; ci++) {
      const v = data[t * C + ci];
      if (v > best) { best = v; bestI = ci; }
    }
    if (bestI !== 0 && bestI !== prev) {
      const ch = dict && dict[bestI - 1] != null ? dict[bestI - 1] : '';
      if (ch) { text += ch; score += best; n++; }
    }
    prev = bestI;
  }
  const clean = respace(text);
  return { text: clean, conf: n ? score / n : 0 };
}

export async function recognize(canvas, boxes, onProgress) {
  const res = [];
  for (let i = 0; i < boxes.length; i++) {
    if (onProgress) onProgress(i, boxes.length);
    try {
      const r = await recognizeBox(canvas, boxes[i]);
      if (r.text) res.push({ text: r.text, conf: Math.round(r.conf * 100), box: boxes[i] });
    } catch (e) { /* 跳过 */ }
  }
  return res;
}

export async function runPpOcr(canvas, hooks = {}) {
  await ensureModels(hooks.onStatus);
  if (hooks.onStatus) hooks.onStatus('检测文字区域…');
  const boxes = await detect(canvas, hooks.onStatus);
  if (!boxes.length) return { boxes: [], items: [] };
  if (hooks.onStatus) hooks.onStatus('识别 ' + boxes.length + ' 个文字块…');
  const items = await recognize(canvas, boxes, (i, n) => {
    if (hooks.onProgress) hooks.onProgress(i / Math.max(1, n));
  });
  return { boxes, items };
}
