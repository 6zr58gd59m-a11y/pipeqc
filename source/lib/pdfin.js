// PDF 导入：优先抽取文字层（矢量 PDF，100% 准确）；扫描版 PDF 渲染成高清图再识别

let pdfjsPromise = null;
const BASES = [
  'https://fastly.jsdelivr.net/npm/pdfjs-dist@3.11.174',
  'https://unpkg.com/pdfjs-dist@3.11.174'
];

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = () => res(); s.onerror = () => rej(new Error('load fail'));
    document.head.appendChild(s);
  });
}

async function loadPdfJs() {
  if (pdfjsPromise) return pdfjsPromise;
  pdfjsPromise = (async () => {
    if (window.pdfjsLib && window.pdfjsLib.getDocument) return window.pdfjsLib;
    for (const base of BASES) {
      try {
        await loadScript(base + '/build/pdf.min.js');
        if (window.pdfjsLib && window.pdfjsLib.getDocument) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = base + '/build/pdf.worker.min.js';
          return window.pdfjsLib;
        }
      } catch (e) { /* 换下一个源 */ }
    }
    pdfjsPromise = null;
    throw new Error('PDF 组件加载失败，检查网络后重试');
  })();
  return pdfjsPromise;
}

export async function readPdf(arrayBuffer, opts = {}) {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: arrayBuffer, isEvalSupported: false }).promise;
  const pageNo = Math.min(Math.max(1, opts.page || 1), doc.numPages);
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({ scale: 1 });

  // ① 先抽文字层
  let textItems = [];
  try {
    const tc = await page.getTextContent();
    textItems = (tc.items || []).filter(it => (it.str || '').trim());
  } catch (e) { textItems = []; }

  if (textItems.length > 12) {
    // 有矢量文字：直接按坐标还原成行
    const rows = [];
    for (const it of textItems) {
      const tr = it.transform || [1, 0, 0, 1, 0, 0];
      const x = tr[4], y = tr[5];
      const h = Math.abs(tr[3]) || (it.height || 10);
      let best = null;
      for (const r of rows) {
        if (Math.abs(r.y - y) < Math.max(r.h, h) * 0.6) { best = r; break; }
      }
      if (!best) { best = { y, h, parts: [] }; rows.push(best); }
      best.parts.push({ x, w: it.width || 0, s: it.str, h });
      best.h = Math.max(best.h, h);
    }
    // PDF 坐标 y 向上 → 画布 y 向下
    const units = rows
      .sort((a, b) => b.y - a.y)
      .map(r => {
        r.parts.sort((a, b) => a.x - b.x);
        const text = r.parts.map(p => p.s).join(' ').replace(/\s+/g, ' ').trim();
        const x0 = Math.min(...r.parts.map(p => p.x));
        const x1 = Math.max(...r.parts.map(p => p.x + p.w));
        const top = vp.height - r.y - r.h;
        return {
          text, conf: 99,
          box: { x0, y0: top, x1, y1: top + r.h * 1.3 }
        };
      })
      .filter(u => u.text && /[A-Za-z0-9\u4e00-\u9fff]{2}/.test(u.text));

    return {
      mode: 'text',
      units,
      lines: units.map(u => u.text),
      image: { width: vp.width, height: vp.height, origW: vp.width, origH: vp.height },
      numPages: doc.numPages,
      pageNo
    };
  }

  // ② 扫描版 PDF：渲染成图
  // 关键：内嵌位图有多宽就渲多宽（上限 4096）。之前卡 2400，
  // 等于把 4032 宽的扫描件砍掉 40% 的细节，小字直接读不出。
  let imgsW = 0;
  try {
    const ops = await page.getOperatorList();
    const OPS = pdfjs.OPS;
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      if (fn === OPS.paintImageXObject || fn === OPS.paintJpegXObject) {
        const id = ops.argsArray[i][0];
        const ob = await new Promise(r => { try { page.objs.get(id, r); } catch (e) { r(null); } });
        if (ob && ob.width) { imgsW = ob.width; break; }
      }
    }
  } catch (e) { imgsW = 0; }
  const cap = opts.targetW || 4096;
  const targetW = imgsW ? Math.min(imgsW, cap) : cap;
  const scale = Math.min(6, Math.max(1, targetW / vp.width));
  const vp2 = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp2.width);
  canvas.height = Math.round(vp2.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp2 }).promise;
  return {
    mode: 'image',
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width, height: canvas.height,
    numPages: doc.numPages,
    pageNo
  };
}
