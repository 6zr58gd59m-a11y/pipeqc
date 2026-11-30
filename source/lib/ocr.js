// 图纸文字识别（OCR）：用 tesseract.js，在本地 WebAssembly 里跑，图片不出手机
const BASES = [
  'https://unpkg.com/tesseract.js@5.1.1',
  'https://fastly.jsdelivr.net/npm/tesseract.js@5.1.1'
];
// 核心 wasm 必须显式指定：默认地址在部分网络下连不上
const CORES = [
  'https://fastly.jsdelivr.net/npm/tesseract.js-core@5.1.0',
  'https://unpkg.com/tesseract.js-core@5.1.0',
  'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0'
];
const LANG_PATH = {
  eng: 'https://fastly.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int',
  chi_sim: 'https://fastly.jsdelivr.net/npm/@tesseract.js-data/chi_sim@1.0.0/4.0.0_best_int'
};
const LANG_NAME = { eng: '英文模型（约 3MB）', chi_sim: '中文模型（约 2MB）' };

let loadedBase = null;
let loadPromise = null;
let worker = null;
let workerLang = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve(src);
    s.onerror = () => reject(new Error('脚本加载失败'));
    document.head.appendChild(s);
  });
}

async function ensureLib(onProgress) {
  if (window.Tesseract) return loadedBase || BASES[0];
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    for (const base of BASES) {
      try {
        if (onProgress) onProgress('正在加载识别引擎…');
        await loadScript(base + '/dist/tesseract.min.js');
        if (window.Tesseract) { loadedBase = base; return base; }
      } catch (e) { /* try next */ }
    }
    loadPromise = null;
    throw new Error('识别引擎加载失败，请检查网络后重试');
  })();
  return loadPromise;
}

export function ocrAvailable() { return true; }

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片读取失败'));
    img.src = src;
  });
}

// 预处理：放大 + 灰度 + 对比度拉伸，必要时反色（白线上黑底图纸）
export async function preprocess(dataUrl, opts = {}) {
  const img = await loadImage(dataUrl);
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;
  const maxSide = opts.maxSide || 3600;
  let w = origW;
  let h = origH;
  const longest = Math.max(w, h);
  let scale = 1;
  if (longest < 1200) scale = 2;
  if (longest * scale > maxSide) scale = maxSide / longest;
  w = Math.max(1, Math.round(w * scale));
  h = Math.max(1, Math.round(h * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) {
    const g = (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) | 0;
    px[i] = px[i + 1] = px[i + 2] = g;
    hist[g]++;
  }
  const total = (px.length / 4) | 0;
  let lo = 0, hi = 255, acc = 0;
  const lowWant = total * 0.04, highWant = total * 0.96;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= lowWant) { lo = i; break; } }
  acc = 0;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= highWant) { hi = i; break; } }
  const span = Math.max(1, hi - lo);

  // 判断是否为黑底白线（图纸暗底），平均亮度低则反色
  let sum = 0;
  for (let i = 0; i < px.length; i += 4 * 37) sum += px[i];
  const mean = sum / (px.length / (4 * 37));
  const invert = opts.invert != null ? opts.invert : mean < 90;

  for (let i = 0; i < px.length; i += 4) {
    let v = ((px[i] - lo) * 255) / span;
    v = v < 0 ? 0 : v > 255 ? 255 : v;
    if (invert) v = 255 - v;
    px[i] = px[i + 1] = px[i + 2] = v;
    px[i + 3] = 255;
  }

  // 锐化（3x3 拉普拉斯），让笔画边界更清楚，对照片模糊有效
  if (opts.sharpen !== false) {
    const src = new Uint8ClampedArray(px);
    const w4 = w * 4;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4;
        const c = src[i] * 5 - src[i - 4] - src[i + 4] - src[i - w4] - src[i + w4];
        const v = c < 0 ? 0 : c > 255 ? 255 : c;
        px[i] = px[i + 1] = px[i + 2] = v;
      }
    }
  }

  // Otsu 二值化（可选）：照片阴影/低对比时效果明显
  if (opts.binarize) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < px.length; i += 4) hist[px[i]]++;
    const total = px.length / 4;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0, wB = 0, maxVar = -1, thr = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > maxVar) { maxVar = between; thr = t; }
    }
    for (let i = 0; i < px.length; i += 4) {
      const v = px[i] > thr ? 255 : 0;
      px[i] = px[i + 1] = px[i + 2] = v;
    }
  }

  ctx.putImageData(data, 0, 0);
  return { url: c.toDataURL('image/png'), width: w, height: h, origW, origH, inverted: invert };
}

function cleanLines(text) {
  const seen = new Set();
  const out = [];
  for (let raw of String(text || '').split('\n')) {
    let s = raw.replace(/\s+/g, ' ').trim();
    if (!s) continue;
    s = s.replace(/^[^A-Za-z0-9\u4e00-\u9fff]+/, '').replace(/[|_~`^]+$/g, '').trim();
    const alnum = (s.match(/[A-Za-z0-9\u4e00-\u9fff]/g) || []).length;
    if (alnum < 2 || s.length < 2) continue;
    if (s.length > 160) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

export async function runOcr(dataUrl, opts = {}) {
  const lang = opts.lang === 'chi_sim' ? 'chi_sim' : 'eng';
  const psm = String(opts.psm || 11);
  const onProgress = opts.onProgress || (() => {});
  const base = await ensureLib(onProgress);

  onProgress('正在处理图片…');
  const prepared = await preprocess(dataUrl, {
    invert: opts.invert,
    binarize: opts.binarize,
    maxSide: opts.maxSide,
    sharpen: opts.sharpen
  });

  if (!worker || workerLang !== lang) {
    if (worker) {
      try { await worker.terminate(); } catch (e) {}
      worker = null;
    }
    onProgress('正在准备 ' + (LANG_NAME[lang] || lang) + '，首次需下载引擎…');
    let created = null;
    for (const corePath of CORES) {
      try {
        created = await window.Tesseract.createWorker(lang, 1, {
          workerPath: base + '/dist/worker.min.js',
          corePath,
          langPath: LANG_PATH[lang],
          logger: m => {
            if (!m || !m.status) return;
            if (m.status === 'loading language traineddata') {
              onProgress('正在下载' + (LANG_NAME[lang] || '语言') + ' ' + Math.round((m.progress || 0) * 100) + '%（仅首次）');
            } else if (m.status === 'recognizing text') {
              onProgress('正在识别文字 ' + Math.round((m.progress || 0) * 100) + '%', m.progress || 0);
            } else if (m.status === 'initializing api') {
              onProgress('正在初始化识别引擎…');
            } else if (m.status === 'loading tesseract core') {
              onProgress('正在下载识别引擎 ' + Math.round((m.progress || 0) * 100) + '%（仅首次）');
            }
          },
          errorHandler: () => {}
        });
        break;
      } catch (e) {
        created = null;
      }
    }
    if (!created) throw new Error('识别引擎下载失败，请换一个网络（或连 Wi-Fi）后重试');
    worker = created;
    workerLang = lang;
  }
  try {
    await worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: '1' });
  } catch (e) { /* 老版本可能不支持 */ }

  onProgress('正在识别文字…');
  let res;
  try {
    res = await worker.recognize(prepared.url, {}, { blocks: true, text: true });
  } catch (e) {
    res = await worker.recognize(prepared.url);
  }
  const data = (res && res.data) || {};

  // 逐词 + 坐标框（后续画标注用）
  const words = [];
  const lineBoxes = [];
  const hasAlnum = t => /[A-Za-z0-9\u4e00-\u9fff]/.test(t);
  for (const b of data.blocks || []) {
    for (const para of b.paragraphs || []) {
      for (const ln of para.lines || []) {
        const ws = [];
        for (const w of ln.words || []) {
          const t = (w.text || '').replace(/\s+/g, ' ').trim();
          if (!t || !w.bbox || !hasAlnum(t)) continue;
          const item = { text: t, conf: Math.round(w.confidence || 0), box: w.bbox, line: lineBoxes.length };
          words.push(item);
          ws.push(item);
        }
        if (ws.length && ln.bbox) {
          lineBoxes.push({
            text: ws.map(w => w.text).join(' '),
            conf: Math.round(ln.confidence || 0),
            box: ln.bbox
          });
        }
      }
    }
  }
  const lines = cleanLines(data.text);
  return {
    lines,
    words,
    lineBoxes,
    text: (data.text || '').trim(),
    confidence: typeof data.confidence === 'number' ? Math.round(data.confidence) : null,
    image: prepared
  };
}

export async function terminateOcr() {
  if (worker) {
    try { await worker.terminate(); } catch (e) {}
    worker = null;
    workerLang = null;
  }
}
