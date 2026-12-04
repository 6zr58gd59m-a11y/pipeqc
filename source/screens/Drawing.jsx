import { useEffect, useRef, useState } from 'react';
import { translateLines } from '../lib/translate.js';
import { CATS, CAT_ORDER, annotate, summarize, toTSV } from '../lib/dwgparse.js';
import { digest } from '../lib/dwgkb.js';
import { checkDimensions } from '../lib/dimchain.js';
import { segmentViews, describeLayout } from '../lib/layout.js';
import { lookup, coverage, explainWithFallback } from '../lib/dwgkb.js';
import { narrate } from '../lib/narrate.js';
import { addGaps, readGaps, clearGaps, gapsToText } from '../lib/gapstore.js';
import { findTerms, glossaryTranslate } from '../data/glossary.js';
import { analyze, buildReportText } from '../lib/report.js';
import { LEVELS } from '../data/knowledge.js';
import { copyText } from '../lib/store.js';
import { readPdf } from '../lib/pdfin.js';
import { runPpOcr } from '../lib/ppocr.js';
import { dlog } from '../lib/diag.js';

const VIEWS = [
  { id: 'img', label: '看图' },
  { id: 'mark', label: '标注' },
  { id: 'report', label: '解析' },
  { id: 'trans', label: '翻译' }
];

const TOOLS = [
  { id: 'view', label: '平移' },
  { id: 'region', label: '取字区' },
  { id: 'box', label: '框选' },
  { id: 'arrow', label: '箭头' },
  { id: 'text', label: '文字' },
  { id: 'measure', label: '测距' }
];

const MARK_COLOR = '#E11D48';

export default function Drawing({ toast }) {
  if (typeof window !== 'undefined') window.__ppocr = runPpOcr;
  const [img, setImg] = useState(null);
  const [ocred, setOcred] = useState(null);
  const [items, setItems] = useState([]);
  const [view, setView] = useState('img');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [pct, setPct] = useState(0);
  const [rotate, setRotate] = useState(0);
  const [showFindings, setShowFindings] = useState(true);
  const [zoom, setZoom] = useState(1);
  // 默认只显示有意义的类别（备注/材料表行不画框，避免图面太乱）
  // 默认全部类别都画框（否则识别出的"其他文字"不显示，看起来像没起作用）
  const catOn = (() => {
    const o = {};
    CAT_ORDER.forEach(k => { o[k] = true; });
    return o;
  })();
  const [transLines, setTransLines] = useState([]);
  const [tool, setTool] = useState('view');
  const [shapes, setShapes] = useState([]);
  const [draft, setDraft] = useState(null);
  const [mmPerPx, setMmPerPx] = useState(null);
  const [entry, setEntry] = useState({
    dwgNo: '', rev: '',
    rows: [{ block: 'A', len: '', courses: '', rings: '', weight: '' }],
    feats: { fixed: false, sliding: false, head: false, cg: false, hydro: false, vacuum: false }
  });
  const [showEntry, setShowEntry] = useState(false);
  const [shots, setShots] = useState([]);      // 分区拍摄：每次一张
  const shotInputRef = useRef(null);

  const fileRef = useRef(null);
  const canvasRef = useRef(null);
  const imgElRef = useRef(null);
  const shapeId = useRef(0);
  const draftRef = useRef(null);

  useEffect(() => {
    if (!img) { imgElRef.current = null; return; }
    const im = new Image();
    im.onload = () => { imgElRef.current = im; draw(); };
    im.src = img;
  }, [img]);

  useEffect(() => { draw(); }, [items, view, shapes, draft, showFindings]);

  function setDraftBoth(d) { draftRef.current = d; setDraft(d); }

  function canvasSize() {
    const im = imgElRef.current;
    if (!im) return null;
    const maxW = 1700;
    const ratio = Math.min(1, maxW / im.naturalWidth);
    return { w: Math.max(1, Math.round(im.naturalWidth * ratio)), h: Math.max(1, Math.round(im.naturalHeight * ratio)) };
  }

  function drawShape(ctx, s) {
    const col = s.color || MARK_COLOR;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 3; ctx.setLineDash([]);
    if (s.type === 'region') {
      ctx.setLineDash([6, 4]);
      ctx.fillStyle = col + '18';
      ctx.fillRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
      ctx.strokeRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
    } else if (s.type === 'box') {
      ctx.strokeRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
    } else if (s.type === 'arrow') {
      const a = Math.atan2(s.y1 - s.y0, s.x1 - s.x0);
      ctx.beginPath(); ctx.moveTo(s.x0, s.y0); ctx.lineTo(s.x1, s.y1); ctx.stroke();
      const hl = 12;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x1 - hl * Math.cos(a - 0.4), s.y1 - hl * Math.sin(a - 0.4));
      ctx.lineTo(s.x1 - hl * Math.cos(a + 0.4), s.y1 - hl * Math.sin(a + 0.4));
      ctx.closePath(); ctx.fill();
    } else if (s.type === 'measure') {
      ctx.beginPath(); ctx.moveTo(s.x0, s.y0); ctx.lineTo(s.x1, s.y1); ctx.stroke();
      [[s.x0, s.y0], [s.x1, s.y1]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); });
      const dx = s.x1 - s.x0, dy = s.y1 - s.y0;
      const px = Math.sqrt(dx * dx + dy * dy);
      const label = mmPerPx ? (px * mmPerPx).toFixed(0) + ' mm' : px.toFixed(0) + ' px';
      ctx.font = 'bold 16px -apple-system, system-ui';
      const tw = ctx.measureText(label).width;
      const lx = (s.x0 + s.x1) / 2, ly = (s.y0 + s.y1) / 2;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(lx - tw / 2 - 4, ly - 20, tw + 8, 20);
      ctx.fillStyle = col; ctx.fillText(label, lx - tw / 2, ly - 5);
    } else if (s.type === 'text') {
      ctx.font = 'bold 17px -apple-system, system-ui';
      const tw = ctx.measureText(s.text).width;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(s.x0 - 3, s.y0 - 18, tw + 8, 24);
      ctx.fillStyle = col; ctx.fillText(s.text, s.x0, s.y0);
    }
  }

  function draw() {
    const cv = canvasRef.current;
    const im = imgElRef.current;
    const size = canvasSize();
    if (!cv || !im || !size) return;
    if (cv.width !== size.w || cv.height !== size.h) { cv.width = size.w; cv.height = size.h; }
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, size.w, size.h);
    ctx.drawImage(im, 0, 0, size.w, size.h);

    if (ocred && ocred.image && items.length) {
      const sx = size.w / ocred.image.width;
      const sy = size.h / ocred.image.height;
      const lw = Math.max(1.2, Math.round(size.w / 900));
      for (const it of items) {
        if (!it.box) continue;
        if (!catOn[it.cat]) continue;
          const b = it.box;
        const col = CATS[it.cat] ? CATS[it.cat].color : '#888';
        const x = b.x0 * sx, y = b.y0 * sy;
        const bw = (b.x1 - b.x0) * sx, bh = (b.y1 - b.y0) * sy;
        ctx.lineWidth = lw; ctx.strokeStyle = col;
        ctx.setLineDash(it.conf < 60 ? [4, 3] : []);
        ctx.fillStyle = col + '18';
        ctx.fillRect(x, y, bw, bh);
        ctx.strokeRect(x, y, bw, bh);
      }
      ctx.setLineDash([]);
    }
    // 自动标注：规则编号 + 引线 + 短标签
    if (showFindings && anchors.length) {
      const sxA = ocred && ocred.image ? size.w / ocred.image.width : 1;
      const syA = ocred && ocred.image ? size.h / ocred.image.height : 1;
      const R = Math.max(9, Math.round(size.w / 130));
      for (const a of anchors) {
        const col = a.level === 'key' ? '#D92D20' : a.level === 'warn' ? '#B25E09' : '#0B6BCB';
        const x = a.box.x0 * sxA, y = a.box.y0 * syA;
        const w = (a.box.x1 - a.box.x0) * sxA, hh = (a.box.y1 - a.box.y0) * syA;
        // 框
        ctx.lineWidth = Math.max(2, R / 5);
        ctx.strokeStyle = col;
        ctx.setLineDash([]);
        ctx.strokeRect(x - 2, y - 2, w + 4, hh + 4);
        // 编号圆
        const cx = x - R * 0.2, cy = y - R * 0.2;
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold ' + Math.round(R * 1.25) + 'px -apple-system, system-ui';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(a.n), cx, cy);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      }
    }

    for (const s of shapes) drawShape(ctx, s);
    if (draft) drawShape(ctx, draft);
  }

  function pt(e) {
    const cv = canvasRef.current;
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (cv.width / r.width), y: (e.clientY - r.top) * (cv.height / r.height) };
  }

  function onDown(e) {
    if (tool === 'view') return;
    e.preventDefault();
    const p = pt(e);
    if (tool === 'text') {
      const t = prompt('输入标注文字');
      if (t && t.trim()) setShapes(s => s.concat([{ id: ++shapeId.current, type: 'text', x0: p.x, y0: p.y, text: t.trim(), color: MARK_COLOR }]));
      return;
    }
    setDraftBoth({ type: tool, x0: p.x, y0: p.y, x1: p.x, y1: p.y, color: MARK_COLOR });
  }
  function onMove(e) {
    const d = draftRef.current;
    if (!d) return;
    e.preventDefault();
    const p = pt(e);
    setDraftBoth(Object.assign({}, d, { x1: p.x, y1: p.y }));
  }
  function onUp(e) {
    const d = draftRef.current;
    if (!d) return;
    e.preventDefault();
    const p = pt(e);
    const s = Object.assign({}, d, { x1: p.x, y1: p.y });
    setDraftBoth(null);
    const dx = s.x1 - s.x0, dy = s.y1 - s.y0;
    if (s.type === 'region') {
      if (Math.abs(dx) < 20 || Math.abs(dy) < 20) { toast('区域太小，重新框一下'); return; }
      ocrRegion(s);
      return;
    }
    if (Math.sqrt(dx * dx + dy * dy) < 8 && s.type !== 'box') return;
    if (s.type === 'box' && (Math.abs(dx) < 6 || Math.abs(dy) < 6)) return;
    setShapes(prev => prev.concat([Object.assign({}, s, { id: ++shapeId.current })]));
  }

  // 区域识别：只识别框里那块（PP-OCR，放大后精度更高）
  async function ocrRegion(rect) {
    const im = imgElRef.current;
    const cv = canvasRef.current;
    if (!im || !cv) return;
    const sc = im.naturalWidth / cv.width;
    const rx = Math.max(0, rect.x0 * sc), ry = Math.max(0, rect.y0 * sc);
    const rw = Math.min(im.naturalWidth - rx, (rect.x1 - rect.x0) * sc);
    const rh = Math.min(im.naturalHeight - ry, (rect.y1 - rect.y0) * sc);
    if (rw < 20 || rh < 20) { toast('区域太小'); return; }

    setBusy(true); setStatus('识别该区域…'); setPct(5);
    try {
      const target = 2000;
      const scale = Math.max(1, Math.min(3, target / Math.max(rw, rh)));
      const c = document.createElement('canvas');
      c.width = Math.round(rw * scale); c.height = Math.round(rh * scale);
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.imageSmoothingQuality = 'high';
      x.drawImage(im, rx, ry, rw, rh, 0, 0, c.width, c.height);

      const res = await runPpOcr(c, {
        onStatus: m => setStatus(m),
        onProgress: p => setPct(10 + Math.round(p * 85))
      });
      const k = rw / c.width;                 // 识别坐标 → 原图
      const units = res.items.map(it => ({
        text: it.text, conf: it.conf,
        box: {
          x0: rx + it.box.x0 * k, y0: ry + it.box.y0 * k,
          x1: rx + it.box.x1 * k, y1: ry + it.box.y1 * k
        }
      }));
      const ann = annotate(units);
      setItems(prev => prev.concat(ann));
      setShapes(prev => prev.concat([{ id: ++shapeId.current, type: 'box', x0: rect.x0, y0: rect.y0, x1: rect.x1, y1: rect.y1, color: '#0B6BCB' }]));
      if (!ocred || !ocred.image) {
        setOcred({ lines: [], words: [], lineBoxes: [], image: { width: im.naturalWidth, height: im.naturalHeight, origW: im.naturalWidth, origH: im.naturalHeight }, confidence: null });
      }
      setStatus(''); setPct(100);
      dlog('ppocr.region', { items: ann.length });
      toast(ann.length ? '该区域识别到 ' + ann.length + ' 条' : '这块没识别出文字，试着框得紧一点');
      if (ann.length) setView('report');
    } catch (e) {
      setStatus('');
      dlog('ppocr.region.fail', String(e && e.message || e));
      toast(e.message || '区域识别失败');
    } finally {
      setBusy(false); setPct(0);
    }
  }

  // 手工录入 → 生成结构化文字 → 走同一套知识库
  function buildFromEntry() {
    const lines = [];
    const e = entry;
    if (e.dwgNo.trim()) lines.push('DWG NO. ' + e.dwgNo.trim());
    if (e.rev.trim()) lines.push('REV. ' + e.rev.trim());
    for (const r of e.rows) {
      if (!r.block.trim()) continue;
      const b = r.block.trim().toUpperCase();
      lines.push('Block ' + b);
      const cs = (r.courses || '').split(/[,，\s]+/).filter(Boolean);
      for (const c of cs) {
        const name = /^[A-Za-z]\d/.test(c) ? c : b + c;
        lines.push(name + ' 筒节');
      }
      const rs = (r.rings || '').split(/[,，\s]+/).filter(Boolean);
      for (const n of rs) lines.push('VACUUM RING - ' + n + ' -');
      if (r.len.trim()) lines.push(r.len.trim());
      if (r.weight.trim()) lines.push(r.weight.trim() + 't');
    }
    const f = e.feats;
    if (f.fixed) lines.push('FIXED SUPPORT RING');
    if (f.sliding) lines.push('SLIDING SUPPORT RING');
    if (f.head) lines.push('HEAD 封头');
    if (f.cg) lines.push('重心');
    if (f.hydro) lines.push('HYDRO TEST 水压试验');
    if (f.vacuum) lines.push('VACUUM RING 真空检漏');
    if (!lines.length) { toast('先填几项再生成'); return; }
    const units = lines.map(t => ({ text: t, conf: 96, box: null }));
    setItems(annotate(units));
    setOcred({ lines: lines, words: units, lineBoxes: units, image: null, confidence: null });
    setTransLines(lines.map(src => ({ src, dst: '', terms: findTerms(src), state: 'entry' })));
    setView('report');
    toast('已按录入内容生成报告');
  }

  const summary = summarize(items);
  const report = analyze(items);

  // 自动标注锚点：每条命中的规则 → 图上对应的文字框
  const anchors = (() => {
    if (!report || !report.hits) return [];
    const out = [];
    const use = items.filter(it => it.box);
    for (const h of report.hits) {
      let hit = null;
      for (const it of use) {
        if (h.rule.match.some(re => re.test(it.text))) { hit = it; break; }
      }
      if (!hit) continue;
      out.push({
        n: out.length + 1,
        level: h.rule.level,
        title: h.rule.title,
        points: h.rule.points || [],
        asks: h.rule.ask || [],
        box: hit.box,
        evidence: hit.text
      });
      if (out.length >= 9) break;
    }
    return out;
  })();

  async function copyReport() {
    const txt = buildReportText(report, { byCat: summary.byCat });
    const ok = await copyText(txt);
    toast(ok ? '完整报告已复制' : '复制失败');
  }

  async function exportImage() {
    const cv = canvasRef.current;
    if (!cv) return;
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    if (!blob) { toast('导出失败'); return; }
    const file = new File([blob], '图纸标注.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: '图纸标注' }); return; } catch (e) {}
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = '图纸标注.png'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('已导出图片');
  }

  function calibrate() {
    const m = shapes.filter(s => s.type === 'measure').slice(-1)[0];
    if (!m) { toast('先量一段已知长度的距离'); return; }
    const px = Math.hypot(m.x1 - m.x0, m.y1 - m.y0);
    const mm = parseFloat(prompt('这一段的实际长度是多少毫米？'));
    if (!mm || mm <= 0) return;
    setMmPerPx(mm / px);
    toast('已标定，之后测距直接显示毫米');
  }

  async function copyTSVAll() {
    const ok = await copyText(toTSV(items));
    toast(ok ? '已复制（可粘进 Excel）' : '复制失败');
  }

  async function translateAll() {
    const src = (ocred && ocred.lines) || [];
    if (!src.length) return;
    setBusy(true); setPct(0); setStatus('逐行翻译…');
    try {
      const res = await translateLines(src, 'en', 'zh-CN', {
        limit: 60, gap: 110,
        onProgress: (p, i, total) => { setPct(Math.round((i / Math.max(1, total)) * 100)); setStatus('翻译中 ' + (i + 1) + '/' + total); }
      });
      setTransLines(res.map(r => ({ src: r.src, dst: r.dst, state: r.state, terms: findTerms(r.src) })));
      toast('翻译完成');
    } catch (e) {
      toast(e.message || '翻译失败');
    } finally { setBusy(false); setStatus(''); }
  }

  // ── 主识别：PP-OCR（深度学习）──
  async function doPpOcr(srcDataUrl) {
    const source = srcDataUrl || img;
    if (!source) { toast('先选一张图纸'); return; }
    setBusy(true); setItems([]); setOcred(null); setTransLines([]);
    setStatus('准备模型…'); setPct(5);
    try {
      const im = await new Promise((res, rej) => {
        const i2 = new Image();
        i2.onload = () => res(i2); i2.onerror = () => rej(new Error('图片读取失败'));
        i2.src = source;
      });
      const rot = ((rotate % 360) + 360) % 360;

      // 不缩放原图：小字靠原图像素活着，缩一次就没了。
      // 引擎内部会切块检测、再回原图裁框放大识别。
      let src = im, cv = null, cw = 0, ch = 0, k = 1;
      if (rot) {
        // 只有要旋转时才建 canvas（保内存，上限 4096）
        const MAXS = 4096;
        const rr = Math.min(1, MAXS / Math.max(im.naturalWidth, im.naturalHeight));
        cw = Math.round(im.naturalWidth * rr); ch = Math.round(im.naturalHeight * rr);
        const swap = rot === 90 || rot === 270;
        cv = document.createElement('canvas');
        cv.width = swap ? ch : cw;
        cv.height = swap ? cw : ch;
        const cx = cv.getContext('2d');
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
        cx.imageSmoothingQuality = 'high';
        cx.translate(cv.width / 2, cv.height / 2);
        cx.rotate(rot * Math.PI / 180);
        cx.drawImage(im, -cw / 2, -ch / 2, cw, ch);
        src = cv;
        k = im.naturalWidth / cw;
      }

      const res = await runPpOcr(src, {
        onStatus: m => setStatus(m),
        onProgress: p => setPct(10 + Math.round(p * 85))
      });

      // 识别坐标 → 原图坐标（考虑旋转）
      const mapPt = (bx, by) => {
        if (!rot) return { x: bx, y: by };
        const W = cv.width, H = cv.height;
        if (rot === 90) return { x: by * k, y: (W - bx) * k };
        if (rot === 180) return { x: (W - bx) * k, y: (H - by) * k };
        return { x: (H - by) * k, y: bx * k };
      };
      const units = res.items.map(it => {
        const p1 = mapPt(it.box.x0, it.box.y0);
        const p2 = mapPt(it.box.x1, it.box.y1);
        return {
          text: it.text, conf: it.conf,
          box: {
            x0: Math.min(p1.x, p2.x), y0: Math.min(p1.y, p2.y),
            x1: Math.max(p1.x, p2.x), y1: Math.max(p1.y, p2.y)
          }
        };
      });

      setOcred({
        lines: units.map(u => u.text), words: units, lineBoxes: units,
        image: { width: im.naturalWidth, height: im.naturalHeight, origW: im.naturalWidth, origH: im.naturalHeight },
        confidence: null
      });
      setItems(annotate(units));
      setStatus(''); setPct(100);
      // 自动累积缺词：不用每张图都反馈，攒着一次补
      try {
        const ann0 = annotate(units);
        const miss = ann0.filter(it => explainWithFallback(it.text).covered === 'none').map(it => it.text);
        if (miss.length) { const r = addGaps(miss); dlog('gaps.add', r); }
      } catch (e) { dlog('gaps.fail', String(e && e.message || e)); }
      dlog('ppocr.ok', { items: units.length, trusted: units.filter(u => u.conf >= 55).length });
      toast(units.length ? '识别到 ' + units.length + ' 条文字' : '没识别出文字');
      if (units.length) setView('report');
    } catch (e) {
      setStatus('');
      dlog('ppocr.fail', String(e && e.message || e));
      toast(e.message || '识别失败');
    } finally {
      setBusy(false); setPct(0);
    }
  }

  // ── 文件入口 ──
  function pickFile() { if (fileRef.current) fileRef.current.click(); }
  function pickShot() { if (shotInputRef.current) shotInputRef.current.click(); }

  async function onFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const isPdf = /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name || '');
    if (isPdf) { await handlePdf(f); return; }
    const url = await new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = () => rej(new Error('读取失败'));
      fr.readAsDataURL(f);
    }).catch(() => null);
    if (!url) { toast('图片读取失败'); return; }
    setImg(url);
    setOcred(null); setItems([]); setTransLines([]); setShots([]);
    setView('img');
  }

  // PDF：有文字层直接抽（准），扫描版渲染成图后自动识别
  async function handlePdf(file) {
    setBusy(true); setStatus('读取 PDF…'); setPct(20);
    try {
      const buf = await file.arrayBuffer();
      const res = await readPdf(buf, { targetW: 4096 });
      dlog('pdf.read', { mode: res.mode, pages: res.numPages });
      setPct(60);
      if (res.mode === 'text') {
        setImg(null);
        setOcred({ lines: res.lines, words: res.units, lineBoxes: res.units, image: res.image, confidence: 99, medH: 0 });
        setItems(annotate(res.units));
        setStatus(''); setPct(100);
        toast('PDF 文字层直接抽取：' + res.units.length + ' 行（无需识别，最准）');
        setView('report');
      } else {
        setImg(res.dataUrl);
        setOcred(null); setItems([]); setTransLines([]); setView('img');
        setStatus(''); setBusy(false);
        toast('扫描版 PDF，已按 ' + res.width + 'px 渲染，正在识别…');
        await doPpOcr(res.dataUrl);
        return;
      }
    } catch (err) {
      setStatus('');
      dlog('pdf.fail', String(err && err.message || err));
      toast(err.message || 'PDF 读取失败');
    } finally {
      setBusy(false); setPct(0);
    }
  }

  // 分区拍摄：一张只拍一块，原分辨率识别，累积成一份报告
  async function onShotFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const dataUrl = await new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = () => rej(new Error('读取失败'));
      fr.readAsDataURL(f);
    }).catch(() => null);
    if (!dataUrl) { toast('图片读取失败'); return; }

    setBusy(true); setStatus('识别这一块…'); setPct(10);
    try {
      const im = await new Promise((res, rej) => {
        const i2 = new Image();
        i2.onload = () => res(i2); i2.onerror = () => rej(new Error('图片读取失败'));
        i2.src = dataUrl;
      });
      const MAXS = 2000;
      const r = Math.min(1, MAXS / Math.max(im.naturalWidth, im.naturalHeight));
      const cw = Math.round(im.naturalWidth * r), ch = Math.round(im.naturalHeight * r);
      const cv = document.createElement('canvas');
      cv.width = cw; cv.height = ch;
      const cx = cv.getContext('2d');
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, cw, ch);
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(im, 0, 0, cw, ch);

      const res = await runPpOcr(cv, {
        onStatus: m => setStatus(m),
        onProgress: p => setPct(10 + Math.round(p * 85))
      });
      const k = im.naturalWidth / cw;
      const units = res.items.map(it => ({
        text: it.text, conf: it.conf,
        box: { x0: it.box.x0 * k, y0: it.box.y0 * k, x1: it.box.x1 * k, y1: it.box.y1 * k }
      }));
      const hs = units.map(u => u.box.y1 - u.box.y0).filter(h => h > 0).sort((a, b) => a - b);
      const medH = hs.length ? Math.round(hs[Math.floor(hs.length / 2)]) : 0;
      const needRetake = units.length === 0 || (medH > 0 && medH < 18);
      setShots(prev => prev.concat([{ id: Date.now(), count: units.length, thumb: dataUrl, units, medH, needRetake }]));
      setStatus(''); setPct(100);
      if (needRetake) toast(medH && medH < 18 ? '这块字偏小（行高 ' + medH + 'px），靠近重拍更准' : '这块没读出字，靠近一点重拍');
      else toast('识别到 ' + units.length + ' 条（行高 ' + medH + 'px）');
    } catch (err) {
      setStatus('');
      toast(err.message || '识别失败');
    } finally {
      setBusy(false); setPct(0);
    }
  }

  function buildFromShots() {
    const all = [];
    for (const sh of shots) for (const u of sh.units) all.push(u);
    if (!all.length) { toast('还没有识别到内容'); return; }
    setItems(annotate(all));
    setOcred({ lines: all.map(u => u.text), words: all, lineBoxes: all, image: null, confidence: null });
    setTransLines(all.map(u => ({ src: u.text, dst: '', terms: findTerms(u.text), state: 'shot' })));
    setView('report');
    toast('已合并 ' + shots.length + ' 张，共 ' + all.length + ' 条');
  }

  const cats = CAT_ORDER.filter(k => summary.byCat[k] && summary.byCat[k].length > 0);

  return (
    <div>
      <div style={{ marginTop: 4 }}>
        <div className="h1" style={{ fontSize: 22 }}>图纸</div>
        <div className="sub" style={{ marginBottom: 0 }}>拍照 → 识别 → 知识库解析</div>
      </div>

      <input ref={fileRef} type="file" accept="image/*,application/pdf" style={{ display: 'none' }} onChange={onFile} />
      <input ref={shotInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onShotFile} />

      <div className="card" style={{ marginTop: 12 }}>
        {!img
          ? <button className="btn primary block" onClick={pickFile}>📷 拍照 / 选图纸 / 导入 PDF</button>
          : <div className="row wrap">
              <button className="btn sm" onClick={pickFile}>换一张</button>
              <button className="btn sm plain" onClick={() => { setImg(null); setOcred(null); setItems([]); setShapes([]); setTransLines([]); }}>移除</button>
              {ocred && ocred.image && <span className="small muted">{ocred.image.origW}×{ocred.image.origH}</span>}
            </div>}

        <div className="grid2" style={{ marginTop: 12 }}>
        </div>

        <div className="row between" style={{ marginTop: 12 }}>
          <span className="label" style={{ margin: 0 }}>倾斜校正 {rotate}°</span>
          <div className="row">
            <button className="btn sm plain" onClick={() => setRotate((rotate + 270) % 360)}>↺ 90°</button>
            <button className="btn sm plain" onClick={() => setRotate(0)}>复位</button>
            <button className="btn sm plain" onClick={() => setRotate((rotate + 90) % 360)}>↻ 90°</button>
          </div>
        </div>


        <div className="row wrap" style={{ marginTop: 12 }}>
          <button className="btn primary grow" onClick={() => doPpOcr()} disabled={busy || !img}>
            {busy ? <><span className="spin" /> {status || '处理中'}</> : '🧠 深度学习识别（推荐）'}
          </button>
        </div>
        {busy && pct > 0 && <div className="progress" style={{ marginTop: 10 }}><i style={{ width: pct + '%' }} /></div>}
        <div className="hint" style={{ marginTop: 10 }}>
          一张拍全图现在也能读（自动切块识别，小字按原图像素走）。<b>想更准就凑近拍</b>：一块一块拍、让字占满画面，识别率还会再高一截。
        </div>
      </div>

      <div className="card" style={{ marginTop: 12, borderColor: 'var(--accent)' }}>
        <div className="row between">
          <div>
            <strong style={{ fontSize: 15 }}>📐 分区拍摄（本地识别主力）</strong>
            <div className="small muted" style={{ marginTop: 2 }}>一张只拍一块，逐块识别后合并成一份报告</div>
          </div>
          <span className="tag ok">不出手机</span>
        </div>

        <div className="hint" style={{ marginTop: 10 }}>
          拍的时候让<b>要读的文字占满画面</b>：标题栏一张、每个总段一张、重量表一张。字够大，本地引擎才读得准。
        </div>

        <div className="row wrap" style={{ marginTop: 12 }}>
          <button className="btn primary grow" onClick={pickShot} disabled={busy}>
            {busy ? <><span className="spin" /> {status || '识别中'}</> : (shots.length ? '＋ 再拍/导入一块' : '📷 拍一块 / 从相册导入')}
          </button>
        </div>
        {busy && pct > 0 && <div className="progress" style={{ marginTop: 10 }}><i style={{ width: pct + '%' }} /></div>}

        {shots.length > 0 && (
          <>
            <div className="divider" />
            <div className="small muted" style={{ marginBottom: 8 }}>
              已拍 {shots.length} 块，累计 {shots.reduce((a, b) => a + b.count, 0)} 条文字
              {shots.some(x => x.needRetake) && <span style={{ color: 'var(--warn)' }}>　⚠ 打标的块字太小或质量低，删掉重拍会更准</span>}
            </div>
            <div className="chips" style={{ marginBottom: 10 }}>
              {shots.map((s, i) => (
                <span key={s.id} className="chip" style={{ paddingLeft: 6 }}>
                  <img src={s.thumb} alt="" style={{ width: 30, height: 22, objectFit: 'cover', borderRadius: 4, marginRight: 6 }} />
                  {i + 1}. {s.count}条{s.needRetake ? ' ⚠' : ''}
                  <span style={{ marginLeft: 6, color: 'var(--danger)' }}
                    onClick={() => setShots(prev => prev.filter(x => x.id !== s.id))}>✕</span>
                </span>
              ))}
            </div>
            <div className="row wrap">
              <button className="btn primary grow" onClick={buildFromShots}>合并生成报告</button>
              <button className="btn sm plain" onClick={() => setShots([])}>清空</button>
            </div>
          </>
        )}
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="row between" onClick={() => setShowEntry(!showEntry)}>
          <div>
            <strong style={{ fontSize: 15 }}>✍️ 手工录入关键项</strong>
            <div className="small muted" style={{ marginTop: 2 }}>最准、图不出手机；填几项就能出完整报告</div>
          </div>
          <span className="btn sm plain" style={{ minWidth: 44 }}>{showEntry ? '收起' : '展开'}</span>
        </div>

        {showEntry && (
          <div style={{ marginTop: 12 }}>
            <div className="grid2">
              <div>
                <span className="label">图号</span>
                <input className="input" value={entry.dwgNo} placeholder="TP9000P0003"
                  onChange={e => setEntry(Object.assign({}, entry, { dwgNo: e.target.value }))} />
              </div>
              <div>
                <span className="label">版次</span>
                <input className="input" value={entry.rev} placeholder="A"
                  onChange={e => setEntry(Object.assign({}, entry, { rev: e.target.value }))} />
              </div>
            </div>

            <div className="divider" />
            <div className="small muted" style={{ marginBottom: 6 }}>分段（每段一行）</div>
            {entry.rows.map((r, i) => (
              <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 10, marginBottom: 8 }}>
                <div className="row between" style={{ marginBottom: 8 }}>
                  <span className="small" style={{ fontWeight: 600 }}>第 {i + 1} 段</span>
                  {entry.rows.length > 1 && (
                    <button className="btn sm plain" onClick={() => {
                      const rows = entry.rows.filter((_, j) => j !== i);
                      setEntry(Object.assign({}, entry, { rows }));
                    }}>删除</button>
                  )}
                </div>
                <div className="grid2">
                  <div>
                    <span className="label">段号</span>
                    <input className="input" value={r.block} placeholder="A"
                      onChange={e => {
                        const rows = entry.rows.slice();
                        rows[i] = Object.assign({}, rows[i], { block: e.target.value });
                        setEntry(Object.assign({}, entry, { rows }));
                      }} />
                  </div>
                  <div>
                    <span className="label">段长 mm</span>
                    <input className="input" inputMode="numeric" value={r.len} placeholder="13890"
                      onChange={e => {
                        const rows = entry.rows.slice();
                        rows[i] = Object.assign({}, rows[i], { len: e.target.value });
                        setEntry(Object.assign({}, entry, { rows }));
                      }} />
                  </div>
                </div>
                <div style={{ marginTop: 8 }}>
                  <span className="label">筒节（逗号分隔，如 A1,A2,A3）</span>
                  <input className="input" value={r.courses} placeholder="A1,A2,A3"
                    onChange={e => {
                      const rows = entry.rows.slice();
                      rows[i] = Object.assign({}, rows[i], { courses: e.target.value });
                      setEntry(Object.assign({}, entry, { rows }));
                    }} />
                </div>
                <div className="grid2" style={{ marginTop: 8 }}>
                  <div>
                    <span className="label">真空环号</span>
                    <input className="input" value={r.rings} placeholder="1 或 2,3,4,5"
                      onChange={e => {
                        const rows = entry.rows.slice();
                        rows[i] = Object.assign({}, rows[i], { rings: e.target.value });
                        setEntry(Object.assign({}, entry, { rows }));
                      }} />
                  </div>
                  <div>
                    <span className="label">重量 t</span>
                    <input className="input" inputMode="decimal" value={r.weight} placeholder="117.4"
                      onChange={e => {
                        const rows = entry.rows.slice();
                        rows[i] = Object.assign({}, rows[i], { weight: e.target.value });
                        setEntry(Object.assign({}, entry, { rows }));
                      }} />
                  </div>
                </div>
              </div>
            ))}
            <button className="btn sm ghost block" onClick={() => setEntry(Object.assign({}, entry, {
              rows: entry.rows.concat([{ block: '', len: '', courses: '', rings: '', weight: '' }])
            }))}>＋ 加一段</button>

            <div className="divider" />
            <div className="small muted" style={{ marginBottom: 6 }}>图上还有哪些结构（勾选）</div>
            <div className="chips wrap">
              {[['fixed', '固定支撑环'], ['sliding', '滑动支撑环'], ['head', '封头'], ['cg', '重心'], ['hydro', '水压试验'], ['vacuum', '真空检漏']].map(([k, label]) => (
                <button key={k} className={'chip' + (entry.feats[k] ? ' on' : '')}
                  onClick={() => setEntry(Object.assign({}, entry, { feats: Object.assign({}, entry.feats, { [k]: !entry.feats[k] }) }))}>
                  {label}
                </button>
              ))}
            </div>

            <button className="btn primary block" style={{ marginTop: 12 }} onClick={buildFromEntry}>生成解析报告</button>
            <div className="hint" style={{ marginTop: 8 }}>
              填得越全，报告越准。留空的项会显示"未识别"，不影响其它结论。
            </div>
          </div>
        )}
      </div>

      {(img || items.length > 0) && (
        <>
          <div className="seg" style={{ width: '100%', marginBottom: 10 }}>
            {VIEWS.filter(v => (v.id === 'img' || v.id === 'mark') ? !!img : true).map(v => (
              <button key={v.id} className={'seg-item' + (view === v.id ? ' on' : '')} style={{ flex: 1 }}
                onClick={() => setView(v.id)}>{v.label}</button>
            ))}
          </div>

          {view === 'img' && img && (
            <div className="card">
            <div className="row wrap" style={{ marginBottom: 10 }}>
                {[1, 1.5, 2, 3].map(z => (
                  <button key={z} className={'chip' + (zoom === z ? ' on' : '')} onClick={() => setZoom(z)}>{z}×</button>
                ))}
              </div>
              <div style={{ overflow: 'auto', maxHeight: '62vh', WebkitOverflowScrolling: 'touch', border: '1px solid var(--line)', borderRadius: 8 }}>
                <img src={img} alt="图纸" style={{ width: (zoom * 100) + '%', maxWidth: 'none', display: 'block', background: '#fff' }} />
              </div>
            </div>
          )}

          {view === 'mark' && img && (
            <div className="card">
              <div className="chips" style={{ marginBottom: 8 }}>
                {TOOLS.map(t => (
                  <button key={t.id} className={'chip' + (tool === t.id ? ' on' : '')} onClick={() => setTool(t.id)}>{t.label}</button>
                ))}
              </div>
              {tool === 'region' && <div className="hint" style={{ marginBottom: 8 }}>在图上框住要识别的区域（如标题栏、重量表），松手即开始识别。</div>}
              <canvas ref={canvasRef} className="draw-canvas"
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
                onPointerCancel={() => setDraftBoth(null)}
                style={{ width: '100%', borderRadius: 8, background: '#fff', display: 'block', touchAction: tool === 'view' ? 'auto' : 'none' }} />
              {anchors.length > 0 && (
                <>
                  <label className="row between" style={{ marginTop: 10, alignItems: 'center' }}>
                    <span className="small">自动标注解析结果（{anchors.length} 处）</span>
                    <input type="checkbox" checked={showFindings} style={{ width: 22, height: 22 }} onChange={e => setShowFindings(e.target.checked)} />
                  </label>
                  {showFindings && (
                    <div style={{ marginTop: 8 }}>
                      {anchors.map(a => (
                        <div key={a.n} className="row" style={{ alignItems: 'flex-start', padding: '5px 0' }}>
                          <span style={{
                            flex: 'none', width: 20, height: 20, borderRadius: 10, textAlign: 'center', lineHeight: '20px',
                            fontSize: 12, fontWeight: 700, color: '#fff',
                            background: a.level === 'key' ? '#D92D20' : a.level === 'warn' ? '#B25E09' : '#0B6BCB'
                          }}>{a.n}</span>
                          <div className="grow" style={{ marginLeft: 8 }}>
                            <div className="small" style={{ fontWeight: 600 }}>{a.title}</div>
                            <div className="small" style={{ color: 'var(--muted)', lineHeight: 1.6 }}>
                              {a.points[0]}{a.points.length > 1 ? ' …' : ''}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
              <div className="row wrap" style={{ marginTop: 10 }}>
                <button className="btn sm plain" onClick={() => setShapes(s => s.slice(0, -1))} disabled={!shapes.length}>撤销</button>
                <button className="btn sm plain" onClick={() => setShapes([])} disabled={!shapes.length}>清空标注</button>
                <button className="btn sm primary" onClick={exportImage}>导出图片</button>
              </div>
              <div className="row wrap" style={{ marginTop: 8 }}>
                <button className="btn sm ghost" onClick={calibrate}>标定比例</button>
                {mmPerPx && <span className="tag ok">1px = {mmPerPx.toFixed(3)}mm</span>}
              </div>
            </div>
          )}

          {view === 'report' && (
            <>
            <div className="row wrap" style={{ marginBottom: 10 }}>
                <button className="btn sm primary" onClick={copyReport}>复制完整报告</button>
                <button className="btn sm ghost" onClick={() => setView('mark')}>去框选下一块</button>
              </div>

              {report.stats.unusable && (
                <div className="card" style={{ borderColor: 'var(--danger)' }}>
                  <div style={{ fontWeight: 700, color: 'var(--danger)', marginBottom: 6 }}>⚠ 识别到的可用文字太少</div>
                  <div className="small" style={{ lineHeight: 1.75 }}>
                    共 {report.stats.units} 条，其中 {report.stats.trusted} 条可信。
                    {ocred && ocred.medH ? '实测字高约 ' + ocred.medH + 'px（低于 18px 基本读不准）。' : ''}
                    <br />解法：① 用「分区拍摄」贴近拍局部，让文字占满画面；② 或让图纸出 300dpi 扫描件再导入；③ 或手工录入。
                  </div>
                </div>
              )}

              {(() => {
                const nar = narrate(items || [], report.guide);
                if (!nar || !nar.text) return null;
                return (
                  <div className="card" style={{ background: '#F3F7FC', border: '1px solid #D6E2F0' }}>
                    <div className="section-title" style={{ margin: '0 0 8px' }}>这张图说的是什么</div>
                    <div style={{ fontSize: 15, lineHeight: 1.85, whiteSpace: 'pre-wrap' }}>
                      {nar.text.split('\n').map((line, i) => (
                        <div key={i} style={{ marginBottom: 6 }}>
                          {line.split('**').map((seg, j) => (j % 2 ? <strong key={j}>{seg}</strong> : <span key={j}>{seg}</span>))}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              <div className="card">
                <div className="section-title" style={{ margin: '0 0 8px' }}>图纸信息</div>
                <div className="small">图号：{report.dwgNo || '未识别'}　版次：{report.rev || '未识别'}</div>
                <div className="row wrap" style={{ marginTop: 8 }}>
                  <span className="tag">文字 {report.stats.units}</span>
                  <span className={'tag ' + (report.stats.trusted < 8 ? 'bad' : 'ok')}>可信 {report.stats.trusted}</span>
                  <span className="tag ok">校验通过 {report.stats.ok}</span>
                  {report.stats.warn > 0 && <span className="tag warn">待核 {report.stats.warn}</span>}
                </div>
              </div>

              {(() => {
                const all = items || [];
                if (!all.length) return null;
                const conf = all.map(i => i.conf || 0);
                const hi = all.filter(i => (i.conf || 0) >= 85).length;
                const mid = all.filter(i => (i.conf || 0) >= 60 && (i.conf || 0) < 85).length;
                const lo = all.filter(i => (i.conf || 0) < 60).length;
                const known = all.filter(i => explainWithFallback(i.text).hits.length > 0).length;
                const unknown = all.filter(i => lookup(i.text).length === 0).map(i => i.text);
                const few = all.length < 60;
                return (
                  <div className="card">
                    <div className="section-title" style={{ margin: '0 0 4px' }}>识别质量</div>
                    <div className="row wrap" style={{ marginBottom: 8 }}>
                      <span className="tag">文字 {all.length}</span>
                      <span className={'tag ' + (hi < 10 ? 'bad' : 'ok')}>高置信 {hi}</span>
                      <span className="tag">中 {mid}</span>
                      <span className={'tag ' + (lo > all.length * 0.5 ? 'warn' : '')}>低 {lo}</span>
                      <span className={'tag ' + (known < 5 ? 'bad' : 'ok')}>可解释 {known}</span>
                    </div>
                    {few && (
                      <div className="small" style={{ color: '#B25E09', lineHeight: 1.7, marginBottom: 8 }}>
                        只认到 {all.length} 条，偏少。两种原因：图太大（A1/A0 整张拍，字只有几像素）或太糊。
                        先试着只拍一块（标题栏、某一段）再识别，数量会明显上来。
                      </div>
                    )}
                    {(() => {
                      const cov = coverage(all);
                      return (
                        <div style={{ marginTop: 4 }}>
                          <div className="row wrap" style={{ marginBottom: 6 }}>
                            <span className={'tag ' + (cov.pct < 80 ? 'warn' : 'ok')}>能解释 {cov.pct}%</span>
                            <span className="tag">查库 {cov.kb}</span>
                            <span className="tag">按词形 {cov.form}</span>
                            {cov.none > 0 && <span className="tag bad">没认类 {cov.none}</span>}
                          </div>
                          {cov.missing.length > 0 && (
                            <div>
                              <div className="small" style={{ color: '#4a5058', marginBottom: 4 }}>
                                本图没认出的（{cov.missing.length} 种）：
                              </div>
                              <div className="small" style={{ color: '#9aa0a8', lineHeight: 1.7 }}>
                                {cov.missing.slice(0, 12).map(m => m.t + (m.n > 1 ? '×' + m.n : '')).join('　')}
                              </div>
                            </div>
                          )}
                          {(() => {
                            const acc = readGaps();
                            if (!acc.length) return null;
                            return (
                              <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed #E3E8EF' }}>
                                <div className="small" style={{ color: '#4a5058', marginBottom: 6 }}>
                                  累积缺词：<strong>{acc.length}</strong> 种（跨图纸自动累计，攒够一次性补库）
                                </div>
                                <div className="row wrap">
                                  <button className="btn small" onClick={() => {
                                    const txt = gapsToText();
                                    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => toast('缺词清单已复制，发我即可'));
                                    else toast('复制失败，请长按选择');
                                  }}>复制缺词清单</button>
                                  <button className="btn small" onClick={() => { clearGaps(); toast('已清空'); }}>清空</button>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })()}
                  </div>
                );
              })()}

              {(() => {
                const lay = segmentViews(items || []);
                if (!lay.views || !lay.views.length) return null;
                return (
                  <div className="card">
                    <div className="section-title" style={{ margin: '0 0 4px' }}>这张图的版面</div>
                    <div className="small" style={{ color: '#8a8f98', marginBottom: 10 }}>{describeLayout(lay)}</div>
                    {lay.views.map((v, i) => (
                      <div key={i} style={{ marginBottom: 12, paddingLeft: 10, borderLeft: '3px solid #0B6BCB' }}>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>
                          {i + 1}. {({ title: '标题栏', bom: '材料表', main: '主视图', view: '视图', section: '剖面/详图', detail: '详图', dims: '尺寸标注区', other: '其它' })[v.type] || v.type}
                          <span className="small" style={{ color: '#9aa0a8', marginLeft: 8 }}>{v.count} 条文字</span>
                        </div>
                        <div className="small" style={{ lineHeight: 1.7 }}>{v.hint}</div>
                        <div className="small" style={{ color: '#9aa0a8' }}>
                          内容：{v.texts.slice(0, 8).join('　')}{v.texts.length > 8 ? ' …' : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {(() => {
                // 尺寸链必须按视图分开算：不同视图的尺寸混在一起必然误报
                const lay0 = segmentViews(items || []);
                const groups = (lay0.views && lay0.views.length)
                  ? lay0.views.map(v => (items || []).filter(it => it.box && it.box.x0 >= v.bbox.x0 - 2 && it.box.x1 <= v.bbox.x1 + 2 && it.box.y0 >= v.bbox.y0 - 2 && it.box.y1 <= v.bbox.y1 + 2))
                  : [items || []];
                const results = groups.map(g => ({ g, r: checkDimensions(g) }))
                  .filter(x => x.r.chains.length > 0);
                const flat = results.flatMap(x => x.r.chains.map(c => ({ ...c, size: x.g.length })))
                  // 只留像样的链：至少 4 段、总尺寸≥1000、且要么闭合要么差额能对上一个真实数字
                  .filter(c => c.parts.length >= 4 && c.total >= 1000 && (c.closed || c.missing))
                  .sort((a, b) => b.total - a.total).slice(0, 4);
                if (!flat.length) return null;
                return (
                  <div className="card">
                    <div className="section-title" style={{ margin: '0 0 4px' }}>尺寸链校验</div>
                    <div className="small" style={{ color: '#8a8f98', marginBottom: 10 }}>
                      按视图分块、再按行/列分组，检查各段之和是否等于总尺寸。
                    </div>
                    {flat.map((c, i) => (
                      <div key={i} style={{ marginBottom: 10, paddingLeft: 10, borderLeft: '3px solid ' + (c.closed ? '#12805C' : '#D92D20') }}>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>
                          {c.axis === 'h' ? '水平' : '垂直'}链 · {c.closed ? '闭合' : '不一致'}
                        </div>
                        <div className="small" style={{ lineHeight: 1.7 }}>
                          {c.parts.length > 10 ? c.parts.slice(0, 10).join(' + ') + ' …' : c.parts.join(' + ')}
                          {' = '}{c.sum}{'　总尺寸 '}{c.total}
                        </div>
                        {!c.closed && (
                          <div className="small" style={{ color: '#D92D20' }}>
                            差 {c.diff > 0 ? '+' : ''}{c.diff}
                            {c.missing ? `，图上正好有 ${c.missing}，可能漏读一段` : '，数字读错或缺标注，需复核'}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })()}

              {(() => {
                const lay = segmentViews(items || []);
                if (!lay.views || !lay.views.length) return null;
                return (
                  <div className="card">
                    <div className="section-title" style={{ margin: '0 0 4px' }}>这张图的版面</div>
                    <div className="small" style={{ color: '#8a8f98', marginBottom: 10 }}>{describeLayout(lay)}</div>
                    {lay.views.map((v, i) => (
                      <div key={i} style={{ marginBottom: 12, paddingLeft: 10, borderLeft: '3px solid #0B6BCB' }}>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>
                          {i + 1}. {({ title: '标题栏', bom: '材料表', main: '主视图', view: '视图', section: '剖面/详图', detail: '详图', dims: '尺寸标注区', other: '其它' })[v.type] || v.type}
                          <span className="small" style={{ color: '#9aa0a8', marginLeft: 8 }}>{v.count} 条文字</span>
                        </div>
                        <div className="small" style={{ lineHeight: 1.7 }}>{v.hint}</div>
                        <div className="small" style={{ color: '#9aa0a8' }}>
                          内容：{v.texts.slice(0, 8).join('　')}{v.texts.length > 8 ? ' …' : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {(() => {
                const dc = checkDimensions(items || []);
                if (!dc.chains.length) return null;
                return (
                  <div className="card">
                    <div className="section-title" style={{ margin: '0 0 4px' }}>尺寸链校验</div>
                    <div className="small" style={{ color: '#8a8f98', marginBottom: 10 }}>
                      把图上尺寸按行/列分组，检查各段之和是否等于总尺寸。数字读错会在这里暴露。
                    </div>
                    {dc.chains.slice(0, 8).map((c, i) => (
                      <div key={i} style={{ marginBottom: 10, paddingLeft: 10, borderLeft: '3px solid ' + (c.closed ? '#12805C' : '#D92D20') }}>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>
                          {c.axis === 'h' ? '水平' : '垂直'}链 · {c.closed ? '闭合' : '不一致'}
                        </div>
                        <div className="small" style={{ lineHeight: 1.7 }}>
                          {c.parts.length > 12 ? c.parts.slice(0, 12).join(' + ') + ' …' : c.parts.join(' + ')}
                          {' = '}{c.sum}{'　总尺寸 '}{c.total}
                        </div>
                        {!c.closed && (
                          <div className="small" style={{ color: '#D92D20' }}>
                            差 {c.diff > 0 ? '+' : ''}{c.diff}
                            {c.missing ? `，图上正好有 ${c.missing}，可能漏读一段` : '，数字读错或缺标注，需复核'}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })()}

              {(() => {
                const dg = digest(items || []);
                const G = dg.groups;
                const titles = { lng: '罐体/液货舱', struct: '结构（梁柱/节点/公差）', hull: '船体结构', weld: '焊接', section: '型材', steel: '材料',
                                 piping: '管系/阀门仪表', mark: '图面标记', dim: '尺寸与坡口', qc: '质量与检验' };
                const order = ['struct', 'lng', 'hull', 'weld', 'section', 'steel', 'piping', 'dim', 'mark', 'qc'];
                const any = order.some(k => G[k] && G[k].length);
                if (!any) return null;
                return (
                  <div className="card">
                    <div className="section-title" style={{ margin: '0 0 4px' }}>图上标注说明</div>
                    <div className="small" style={{ color: '#8a8f98', marginBottom: 10 }}>
                      从图里认出 {dg.total} 种标注，逐条给含义。资料库本地，不出手机。
                      {dg.dropped > 0 && <>（{dg.dropped} 条置信度低，已排除不列）</>}
                    </div>
                    {dg.generic > 0 && (
                      <div className="small" style={{ color: '#6b7280', marginBottom: 10, paddingLeft: 10, borderLeft: '3px solid #E3E8EF' }}>
                        另有 {dg.generic} 处纯数字（尺寸/板厚/间距，如 {dg.genericSample.slice(0, 4).join('、')}），
                        已并入尺寸链校验，不逐条列。
                      </div>
                    )}
                    {order.filter(k => G[k] && G[k].length).map(k => (
                      <div key={k} style={{ marginBottom: 14 }}>
                        <div className="small" style={{ fontWeight: 600, marginBottom: 6, color: '#4a5058' }}>{titles[k]}</div>
                        {G[k].map(h => (
                          <div key={h.id} style={{ marginBottom: 10, paddingLeft: 10, borderLeft: '3px solid #DCE3EC' }}>
                            <div style={{ fontWeight: 600, fontSize: 14 }}>{h.zh}</div>
                            <div className="small" style={{ lineHeight: 1.7 }}>{h.explain}</div>
                            {h.qc && <div className="small" style={{ color: '#12805C', lineHeight: 1.7 }}>质检：{h.qc}</div>}
                            {h.sample && <div className="small" style={{ color: '#9aa0a8' }}>图上写作：{h.sample}</div>}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                );
              })()}

              <div className="card">
                <div className="section-title" style={{ margin: '0 0 8px' }}>这张图怎么读</div>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>{report.guide.label}</div>
                <div className="small" style={{ lineHeight: 1.75 }}>{report.guide.what}</div>
                <div className="divider" />
                <div className="small muted" style={{ marginBottom: 6 }}>读图顺序</div>
                {report.guide.steps.map((st, i) => (
                  <div className="small" key={i} style={{ lineHeight: 1.75, paddingLeft: 14, textIndent: -14 }}>{i + 1}) {st}</div>
                ))}
                {report.guide.qc && report.guide.qc.length > 0 && (
                  <>
                    <div className="divider" />
                    <div className="small muted" style={{ marginBottom: 6 }}>与质检相关</div>
                    {report.guide.qc.map((q, i) => (
                      <div className="small" key={i} style={{ lineHeight: 1.75, paddingLeft: 12, textIndent: -12, color: 'var(--ok)' }}>· {q}</div>
                    ))}
                  </>
                )}
              </div>

              {report.wps && (
                <div className="card">
                  <div className="section-title" style={{ margin: '0 0 8px' }}>WPS 工艺参数</div>
                  {Object.values(report.wps).map((f, i) => (
                    <div key={i} style={{ padding: '7px 0', borderBottom: '0.5px solid var(--line)' }}>
                      <div className="small" style={{ color: 'var(--muted)' }}>{f.label}</div>
                      <div style={{ fontWeight: 600, marginTop: 2 }}>{f.value}</div>
                    </div>
                  ))}
                  <div className="hint" style={{ marginTop: 8 }}>
                    参数由标签位置配对提取，请与原件核对；尤其确认母材组别、厚度范围、预热/层间温度是否覆盖实际焊缝。
                  </div>
                </div>
              )}

              {report.blocks.length > 0 && (
                <div className="card">
                  <div className="section-title" style={{ margin: '0 0 8px' }}>结构清单</div>
                  {report.blocks.map(b => (
                    <div key={b.block} style={{ padding: '8px 0', borderBottom: '0.5px solid var(--line)' }}>
                      <div style={{ fontWeight: 600 }}>{b.block} 段
                        {b.weightSum != null && <span className="tag ok" style={{ marginLeft: 8 }}>{b.weightSum}t</span>}
                      </div>
                      <div className="small" style={{ color: 'var(--muted)', marginTop: 3 }}>
                        {b.courses.length ? '筒节 ' + b.courses.join(' / ') : '筒节未识别'}
                        {b.rings.length ? '　·　真空环 VR-' + b.rings.join('、VR-') : ''}
                      </div>
                    </div>
                  ))}
                  {report.rings.length > 0 && (
                    <div className="small" style={{ marginTop: 8, color: 'var(--muted)' }}>
                      {report.rings.map(r => 'VR-' + r.ring + (r.course ? '→' + r.course : '→?')).join('　')}
                    </div>
                  )}
                </div>
              )}

              {report.derived && report.derived.perBlock.length > 0 && (
                <div className="card">
                  <div className="section-title" style={{ margin: '0 0 8px' }}>技术参数（推算）</div>
                  {report.derived.perBlock.map(b => (
                    <div key={b.block} style={{ padding: '7px 0', borderBottom: '0.5px solid var(--line)' }}>
                      <div className="row between">
                        <strong style={{ fontSize: 14 }}>{b.block} 段</strong>
                        <span className="small muted">
                          {b.length ? b.length + 'mm' : ''}{b.courses ? '　' + b.courses + '节' : ''}{b.rings ? '　' + b.rings + '环' : ''}{b.weight ? '　' + b.weight + 't' : ''}
                        </span>
                      </div>
                      {b.unitWeight != null && <div className="small" style={{ color: 'var(--muted)', marginTop: 2 }}>单位长度重量 {b.unitWeight} t/m</div>}
                    </div>
                  ))}
                </div>
              )}

              {report.derived && report.derived.findings.length > 0 && (
                <div className="card">
                  <div className="section-title" style={{ margin: '0 0 8px' }}>由数值推导的判断</div>
                  {report.derived.findings.map((f, i) => (
                    <div key={i} style={{ padding: '7px 0', borderBottom: i < report.derived.findings.length - 1 ? '0.5px solid var(--line)' : 'none' }}>
                      <div className="small" style={{ fontWeight: 600, color: f.level === 'warn' ? 'var(--warn)' : 'var(--text)' }}>{f.title}</div>
                      <div className="small" style={{ color: 'var(--muted)', lineHeight: 1.7, marginTop: 2 }}>{f.detail}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="card">
                <div className="section-title" style={{ margin: '0 0 8px' }}>自动校验</div>
                {report.checks.length === 0 && <div className="small muted">没有可校验的项目</div>}
                {report.checks.map((c, i) => (
                  <div key={i} style={{ padding: '8px 0', borderBottom: i < report.checks.length - 1 ? '0.5px solid var(--line)' : 'none' }}>
                    <div className="row" style={{ alignItems: 'flex-start' }}>
                      <span style={{ flex: 'none', width: 18, textAlign: 'center', fontWeight: 700, color: c.level === 'ok' ? 'var(--ok)' : c.level === 'warn' ? 'var(--danger)' : 'var(--muted)' }}>
                        {c.level === 'ok' ? '✓' : c.level === 'warn' ? '!' : '·'}
                      </span>
                      <div className="grow">
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{c.title}</div>
                        <div className="small" style={{ color: 'var(--muted)', marginTop: 2, lineHeight: 1.65 }}>{c.detail}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {['key', 'warn', 'info'].map(lv => {
                const list = report.hits.filter(h => h.rule.level === lv);
                if (!list.length) return null;
                const meta2 = LEVELS[lv] || { label: lv };
                return (
                  <div key={lv} style={{ marginBottom: 4 }}>
                    <div className="section-title">{meta2.label}（{list.length}）</div>
                    {list.map(h => (
                      <div className="card" key={h.rule.id}>
                        <div style={{ fontWeight: 700, fontSize: 15.5, marginBottom: 4 }}>{h.rule.title}</div>
                        <div className="small muted" style={{ marginBottom: 10 }}>依据：{h.evidence.join('、')}</div>
                        {h.rule.what && <div className="small" style={{ lineHeight: 1.8, marginBottom: 10 }}>{h.rule.what}</div>}
                        {[['controls', '制作 / 装配控制点', 'var(--text)'], ['inspections', '检验项目与方法', 'var(--ok)'], ['defects', '常见问题', 'var(--danger)'], ['standards', '标准 / 文件方向', 'var(--muted)']].map(([key, label, color]) => (
                          h.rule[key] && h.rule[key].length > 0 && (
                            <div key={key} style={{ marginBottom: 10 }}>
                              <div className="small" style={{ fontWeight: 600, color: 'var(--muted)', marginBottom: 4 }}>{label}</div>
                              {h.rule[key].map((x, i) => (
                                <div key={i} className="small" style={{ lineHeight: 1.75, paddingLeft: 12, textIndent: -12, color }}>{key === 'defects' ? '！' : '·'} {x}</div>
                              ))}
                            </div>
                          )
                        ))}
                        {h.rule.ask && h.rule.ask.length > 0 && (
                          <div>
                            <div className="small" style={{ fontWeight: 600, color: 'var(--muted)', marginBottom: 4 }}>该问的问题</div>
                            {h.rule.ask.map((q, i) => (
                              <div key={i} className="small" style={{ color: 'var(--accent)', lineHeight: 1.75 }}>？ {q}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}

              <div className="section-title">图上写了什么</div>
            <div className="row wrap" style={{ marginBottom: 10 }}>
                <button className="btn sm ghost" onClick={copyTSVAll}>复制全部（Excel）</button>
              </div>
              {cats.length === 0 && <div className="hint">还没识别出文字。</div>}
              {cats.map(k => (
                <div className="card" key={k}>
                  <div className="row" style={{ marginBottom: 8 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: CATS[k].color, display: 'inline-block' }} />
                    <strong className="small" style={{ marginLeft: 6 }}>{CATS[k].label}</strong>
                    <span className="pill-count" style={{ marginLeft: 6 }}>{summary.byCat[k].length}</span>
                  </div>
                  {summary.byCat[k].map((row, i) => (
                    <div className="ocr-line" key={i} onClick={() => copyText(row.text).then(ok => toast(ok ? '已复制' : '复制失败'))}>
                      <div className="src" style={{ flex: 2 }}>{row.text}</div>
                      <div className="dst" style={{ flex: 0, minWidth: 54, textAlign: 'right' }}>
                        <span className={'tag ' + (row.conf < 60 ? 'warn' : 'gray')}>{row.conf}%</span>
                        {row.count > 1 && <span className="tag gray">×{row.count}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              ))}

              <div className="hint" style={{ marginTop: 4 }}>
                结论来自规则知识库 + 数值核算，需你结合原图与规格书确认。
              </div>
            </>
          )}

          {view === 'trans' && (
            <div className="card">
            <div className="row wrap" style={{ marginBottom: 10 }}>
                <button className="btn sm primary" onClick={translateAll} disabled={busy || !items.length}>{busy ? '翻译中…' : '逐行翻译'}</button>
              </div>
              {!items.length && <div className="hint">先识别文字再翻译。</div>}
              {(transLines.length ? transLines : (ocred ? (ocred.lines || []).map(s => ({ src: s, dst: '', terms: findTerms(s) })) : [])).map((l, i) => (
                <div className="ocr-line" key={i}>
                  <div className="src">{l.src}
                    {l.terms && l.terms.length > 0 && (
                      <div style={{ marginTop: 4 }}>{l.terms.slice(0, 3).map(t => <span className="tag gray" key={t.e}>{t.z}</span>)}</div>
                    )}
                  </div>
                  <div className="dst">{l.dst || <span className="muted">—</span>}</div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
