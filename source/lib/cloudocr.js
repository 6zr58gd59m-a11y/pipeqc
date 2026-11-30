// 云端 OCR（OCR.space）：识别率远高于浏览器本地 tesseract
// 注意：图片会上传到 api.ocr.space，涉密图纸请勿使用。

const ENDPOINT = 'https://api.ocr.space/parse/image';

function loadImage(src) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('图片读取失败'));
    im.src = src;
  });
}

// 压到 1MB 以内（免费额度限制），同时尽量保留细节
async function toUploadDataUrl(dataUrl, maxW) {
  const im = await loadImage(dataUrl);
  let W = im.naturalWidth, H = im.naturalHeight;
  const cap = maxW || 2000;
  if (W > cap) { H = Math.round(H * (cap / W)); W = cap; }
  let quality = 0.9;
  let out = null;
  for (let i = 0; i < 4; i++) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    x.imageSmoothingQuality = 'high';
    x.drawImage(im, 0, 0, W, H);
    out = c.toDataURL('image/jpeg', quality);
    const bytes = Math.round(out.length * 0.75);
    if (bytes < 950 * 1024) break;
    quality -= 0.15;
    if (quality < 0.5) { W = Math.round(W * 0.8); H = Math.round(H * 0.8); quality = 0.8; }
  }
  return { dataUrl: out, width: W, height: H, origW: im.naturalWidth, origH: im.naturalHeight };
}

export async function cloudOcr(dataUrl, opts = {}) {
  const apiKey = (opts.apiKey || '').trim();
  if (!apiKey) throw new Error('还没填云端识别密钥');
  const up = await toUploadDataUrl(dataUrl, opts.maxW || 2000);

  const fd = new FormData();
  fd.append('apikey', apiKey);
  fd.append('language', opts.lang === 'chi_sim' ? 'chs' : 'eng');
  fd.append('isOverlayRequired', 'true');
  fd.append('scale', 'true');
  fd.append('OCREngine', '2');
  fd.append('detectOrientation', 'true');
  fd.append('base64Image', up.dataUrl);

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 45000);
  let json;
  try {
    const res = await fetch(ENDPOINT, { method: 'POST', body: fd, signal: ctl.signal });
    json = await res.json();
  } catch (e) {
    throw new Error('联网失败，检查网络后重试');
  } finally {
    clearTimeout(timer);
  }
  if (json.IsErroredOnProcessing) {
    const msg = Array.isArray(json.ErrorMessage) ? json.ErrorMessage.join('；') : (json.ErrorMessage || '识别失败');
    throw new Error(String(msg).slice(0, 160));
  }
  const r0 = (json.ParsedResults && json.ParsedResults[0]) || {};
  const overlay = r0.TextOverlay || {};
  const k = up.origW / up.width;   // 上传图 → 原图

  const units = [];
  for (const line of (overlay.Lines || [])) {
    const t = (line.LineText || '').replace(/\s+/g, ' ').trim();
    if (!t) continue;
    const words = line.Words || [];
    let box = null;
    if (words.length) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const w of words) {
        x0 = Math.min(x0, w.Left); y0 = Math.min(y0, w.Top);
        x1 = Math.max(x1, w.Left + w.Width); y1 = Math.max(y1, w.Top + w.Height);
      }
      if (isFinite(x0)) box = { x0: x0 * k, y0: y0 * k, x1: x1 * k, y1: y1 * k };
    }
    units.push({ text: t, conf: 90, box });
  }
  if (!units.length) throw new Error('云端没识别出文字');
  return {
    units,
    lines: units.map(u => u.text),
    image: { width: up.origW, height: up.origH, origW: up.origW, origH: up.origH },
    engine: 'cloud'
  };
}
