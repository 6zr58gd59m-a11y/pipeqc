// 文档扫描式前处理：找纸四角 → 透视矫正 → 去阴影
// 这是扫描类 app（CamScanner/Adobe Scan/备忘录扫描）的标准流程

function toCanvas(im, maxW) {
  const W0 = im.naturalWidth || im.width, H0 = im.naturalHeight || im.height;
  const r = Math.min(1, maxW / W0);
  const c = document.createElement('canvas');
  c.width = Math.round(W0 * r); c.height = Math.round(H0 * r);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(im, 0, 0, c.width, c.height);
  return c;
}

// 找纸张四角：纸亮、背景暗，取亮像素的四个极值点
export function detectQuad(im) {
  const c = toCanvas(im, 420);
  const w = c.width, h = c.height;
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;

  // 灰度直方图 → Otsu
  const hist = new Uint32Array(256);
  const gray = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const g = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0;
    gray[p] = g; hist[g]++;
  }
  const total = w * h;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = -1, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const bt = wB * wF * (mB - mF) * (mB - mF);
    if (bt > best) { best = bt; thr = t; }
  }

  let tl = null, br = null, tr = null, bl = null;
  let sMin = Infinity, sMax = -Infinity, dMin = Infinity, dMax = -Infinity;
  let count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (gray[y * w + x] <= thr) continue;
      count++;
      const s = x + y, df = x - y;
      if (s < sMin) { sMin = s; tl = { x, y }; }
      if (s > sMax) { sMax = s; br = { x, y }; }
      if (df > dMax) { dMax = df; tr = { x, y }; }
      if (df < dMin) { dMin = df; bl = { x, y }; }
    }
  }
  if (!tl || !br || !tr || !bl) return null;
  if (count < total * 0.2) return null;   // 亮区太小，不像整张纸

  const k = (im.naturalWidth || im.width) / w;
  const q = [tl, tr, br, bl].map(p => ({ x: p.x * k, y: p.y * k }));

  // 合理性：四边形面积要够大，边要够长
  const area = Math.abs(
    (q[1].x - q[0].x) * (q[3].y - q[0].y) - (q[3].x - q[0].x) * (q[1].y - q[0].y)
  );
  const imgArea = (im.naturalWidth || im.width) * (im.naturalHeight || im.height);
  if (area < imgArea * 0.25) return null;
  return q;
}

// 解 8 元一次方程（高斯消元）
function solve8(A, b) {
  const n = 8;
  for (let i = 0; i < n; i++) {
    let piv = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r;
    if (Math.abs(A[piv][i]) < 1e-9) return null;
    [A[i], A[piv]] = [A[piv], A[i]];
    [b[i], b[piv]] = [b[piv], b[i]];
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c];
    x[i] = s / A[i][i];
  }
  return x;
}

// 透视矫正：把四角映射成矩形
export function rectify(im, quad, outW) {
  const W = Math.round(outW || 2200);
  const wTop = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y);
  const wBot = Math.hypot(quad[2].x - quad[3].x, quad[2].y - quad[3].y);
  const hL = Math.hypot(quad[3].x - quad[0].x, quad[3].y - quad[0].y);
  const hR = Math.hypot(quad[2].x - quad[1].x, quad[2].y - quad[1].y);
  const H = Math.max(1, Math.round(W * ((hL + hR) / 2) / Math.max(1, (wTop + wBot) / 2)));

  // 目标矩形四角 → 源四边形四角，求 dest→src 的 8 参数
  const dst = [[0, 0], [W, 0], [W, H], [0, H]];
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = dst[i], { x, y } = quad[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
  }
  const h = solve8(A, b);
  if (!h) return null;

  const srcCanvas = toCanvas(im, 4000);
  const sw = srcCanvas.width, sh = srcCanvas.height;
  const sc = (im.naturalWidth || sw) / sw;
  const sd = srcCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;

  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const octx = out.getContext('2d');
  const imgData = octx.createImageData(W, H);
  const od = imgData.data;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const den = h[6] * x + h[7] * y + 1;
      const sx = ((h[0] * x + h[1] * y + h[2]) / den) / sc;
      const sy = ((h[3] * x + h[4] * y + h[5]) / den) / sc;
      const o = (y * W + x) * 4;
      if (sx < 0 || sy < 0 || sx >= sw - 1 || sy >= sh - 1) {
        od[o] = od[o + 1] = od[o + 2] = 255; od[o + 3] = 255;
        continue;
      }
      const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4;
      const i01 = ((y0 + 1) * sw + x0) * 4, i11 = i01 + 4;
      for (let ch = 0; ch < 3; ch++) {
        const a1 = sd[i00 + ch] * (1 - fx) + sd[i10 + ch] * fx;
        const a2 = sd[i01 + ch] * (1 - fx) + sd[i11 + ch] * fx;
        od[o + ch] = a1 * (1 - fy) + a2 * fy;
      }
      od[o + 3] = 255;
    }
  }
  octx.putImageData(imgData, 0, 0);
  return out;
}

// 去阴影：背景估计（大块均值）+ 相除
export function flattenShadows(canvas) {
  const w = canvas.width, h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, w, h);
  const p = img.data;
  const bs = Math.max(24, Math.round(Math.min(w, h) / 16));
  const nx = Math.ceil(w / bs), ny = Math.ceil(h / bs);
  const bg = new Float32Array(nx * ny);
  for (let by = 0; by < ny; by++) {
    for (let bx = 0; bx < nx; bx++) {
      let s = 0, n = 0;
      const x1 = Math.min(w, (bx + 1) * bs), y1 = Math.min(h, (by + 1) * bs);
      for (let y = by * bs; y < y1; y += 2) {
        for (let x = bx * bs; x < x1; x += 2) {
          const i = (y * w + x) * 4;
          s += (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114);
          n++;
        }
      }
      bg[by * nx + bx] = n ? s / n : 255;
    }
  }
  for (let y = 0; y < h; y++) {
    const by = Math.min(ny - 1, (y / bs) | 0);
    for (let x = 0; x < w; x++) {
      const bx = Math.min(nx - 1, (x / bs) | 0);
      const b = Math.max(40, bg[by * nx + bx]);
      const i = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const v = p[i + ch] * 235 / b;
        p[i + ch] = v > 255 ? 255 : v;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// 去线条：工程图纸里大量长直线会干扰识别，先把「长横线/长竖线」抹掉，只留文字
// 思路：二值化 → 逐行找连续黑像素长串（超过阈值视为线）→ 抹白；竖列同理
export function removeLines(canvas, opts = {}) {
  const w = canvas.width, h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, w, h);
  const p = img.data;

  // 局部自适应二值化已有，这里直接按亮度取二值
  const bin = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < p.length; i += 4, j++) {
    bin[j] = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) < 128 ? 1 : 0;
  }

  const minH = opts.minH || Math.max(30, Math.round(w * 0.02));   // 横线最短长度
  const minV = opts.minV || Math.max(30, Math.round(h * 0.02));   // 竖线最短长度
  const removed = { h: 0, v: 0 };

  // 抹长横线
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      if (!bin[y * w + x]) { x++; continue; }
      let e = x;
      while (e < w && bin[y * w + e]) e++;
      if (e - x >= minH) { for (let k = x; k < e; k++) bin[y * w + k] = 0; removed.h++; }
      x = e;
    }
  }
  // 抹长竖线
  for (let x = 0; x < w; x++) {
    let y = 0;
    while (y < h) {
      if (!bin[y * w + x]) { y++; continue; }
      let e = y;
      while (e < h && bin[e * w + x]) e++;
      if (e - y >= minV) { for (let k = y; k < e; k++) bin[k * w + x] = 0; removed.v++; }
      y = e;
    }
  }

  // 写回：黑=文字
  for (let i = 0, j = 0; i < p.length; i += 4, j++) {
    const v = bin[j] ? 0 : 255;
    p[i] = p[i + 1] = p[i + 2] = v;
    p[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return removed;
}
