import {jsxs as _jsxs, jsx as _jsx, Fragment as _Fragment} from "react/jsx-runtime";import { useEffect, useRef, useState } from 'react';
import { translateLines } from '../lib/translate.js';
import { CATS, CAT_ORDER, annotate, summarize, toTSV } from '../lib/dwgparse.js';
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
      const MAXS = 2400;
      const r = Math.min(1, MAXS / Math.max(im.naturalWidth, im.naturalHeight));
      const cw = Math.round(im.naturalWidth * r), ch = Math.round(im.naturalHeight * r);

      const rot = ((rotate % 360) + 360) % 360;
      const swap = rot === 90 || rot === 270;
      const cv = document.createElement('canvas');
      cv.width = swap ? ch : cw;
      cv.height = swap ? cw : ch;
      const cx = cv.getContext('2d');
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
      cx.imageSmoothingQuality = 'high';
      if (rot) {
        cx.translate(cv.width / 2, cv.height / 2);
        cx.rotate(rot * Math.PI / 180);
        cx.drawImage(im, -cw / 2, -ch / 2, cw, ch);
      } else {
        cx.drawImage(im, 0, 0, cw, ch);
      }

      const res = await runPpOcr(cv, {
        onStatus: m => setStatus(m),
        onProgress: p => setPct(10 + Math.round(p * 85))
      });

      // 识别坐标 → 原图坐标（考虑旋转）
      const k = im.naturalWidth / cw;
      const mapPt = (bx, by) => {
        if (!rot) return { x: bx * k, y: by * k };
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
      const res = await readPdf(buf, { targetW: 2400 });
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
    _jsxs('div', { children: [
      _jsxs('div', { style: { marginTop: 4 }, children: [
        _jsx('div', { className: "h1", style: { fontSize: 22 }, children: "图纸"})
        , _jsx('div', { className: "sub", style: { marginBottom: 0 }, children: "拍照 → 识别 → 知识库解析"    })
      ]})

      , _jsx('input', { ref: fileRef, type: "file", accept: "image/*,application/pdf", style: { display: 'none' }, onChange: onFile,} )
      , _jsx('input', { ref: shotInputRef, type: "file", accept: "image/*", style: { display: 'none' }, onChange: onShotFile,} )

      , _jsxs('div', { className: "card", style: { marginTop: 12 }, children: [
        !img
          ? _jsx('button', { className: "btn primary block"  , onClick: pickFile, children: "📷 拍照 / 选图纸 / 导入 PDF"      })
          : _jsxs('div', { className: "row wrap" , children: [
              _jsx('button', { className: "btn sm" , onClick: pickFile, children: "换一张"})
              , _jsx('button', { className: "btn sm plain"  , onClick: () => { setImg(null); setOcred(null); setItems([]); setShapes([]); setTransLines([]); }, children: "移除"})
              , ocred && ocred.image && _jsxs('span', { className: "small muted" , children: [ocred.image.origW, "×", ocred.image.origH]})
            ]})

        , _jsx('div', { className: "grid2", style: { marginTop: 12 },
        })

        , _jsxs('div', { className: "row between" , style: { marginTop: 12 }, children: [
          _jsxs('span', { className: "label", style: { margin: 0 }, children: ["倾斜校正 " , rotate, "°"]})
          , _jsxs('div', { className: "row", children: [
            _jsx('button', { className: "btn sm plain"  , onClick: () => setRotate((rotate + 270) % 360), children: "↺ 90°" })
            , _jsx('button', { className: "btn sm plain"  , onClick: () => setRotate(0), children: "复位"})
            , _jsx('button', { className: "btn sm plain"  , onClick: () => setRotate((rotate + 90) % 360), children: "↻ 90°" })
          ]})
        ]})


        , _jsx('div', { className: "row wrap" , style: { marginTop: 12 }, children: 
          _jsx('button', { className: "btn primary grow"  , onClick: () => doPpOcr(), disabled: busy || !img, children: 
            busy ? _jsxs(_Fragment, { children: [_jsx('span', { className: "spin",} ), " " , status || '处理中']}) : '🧠 深度学习识别（推荐）'
          })
        })
        , busy && pct > 0 && _jsx('div', { className: "progress", style: { marginTop: 10 }, children: _jsx('i', { style: { width: pct + '%' },} )})
        , _jsxs('div', { className: "hint", style: { marginTop: 10 }, children: ["纸质图纸一张拍全图 → 字只有几像素高，任何本地引擎都读不准。"
            , _jsx('b', { children: "正确做法：一张照片只拍一块"}), "（标题栏、某一段、重量表），用下面的「分区拍摄」逐块识别，最后合并成一份报告。"
        ]})
      ]})

      , _jsxs('div', { className: "card", style: { marginTop: 12, borderColor: 'var(--accent)' }, children: [
        _jsxs('div', { className: "row between" , children: [
          _jsxs('div', { children: [
            _jsx('strong', { style: { fontSize: 15 }, children: "📐 分区拍摄（本地识别主力）" })
            , _jsx('div', { className: "small muted" , style: { marginTop: 2 }, children: "一张只拍一块，逐块识别后合并成一份报告"})
          ]})
          , _jsx('span', { className: "tag ok" , children: "不出手机"})
        ]})

        , _jsxs('div', { className: "hint", style: { marginTop: 10 }, children: ["拍的时候让"
          , _jsx('b', { children: "要读的文字占满画面"}), "：标题栏一张、每个总段一张、重量表一张。字够大，本地引擎才读得准。"
        ]})

        , _jsx('div', { className: "row wrap" , style: { marginTop: 12 }, children: 
          _jsx('button', { className: "btn primary grow"  , onClick: pickShot, disabled: busy, children: 
            busy ? _jsxs(_Fragment, { children: [_jsx('span', { className: "spin",} ), " " , status || '识别中']}) : (shots.length ? '＋ 再拍/导入一块' : '📷 拍一块 / 从相册导入')
          })
        })
        , busy && pct > 0 && _jsx('div', { className: "progress", style: { marginTop: 10 }, children: _jsx('i', { style: { width: pct + '%' },} )})

        , shots.length > 0 && (
          _jsxs(_Fragment, { children: [
            _jsx('div', { className: "divider",} )
            , _jsxs('div', { className: "small muted" , style: { marginBottom: 8 }, children: ["已拍 "
               , shots.length, " 块，累计 "  , shots.reduce((a, b) => a + b.count, 0), " 条文字"
              , shots.some(x => x.needRetake) && _jsx('span', { style: { color: 'var(--warn)' }, children: "　⚠ 打标的块字太小或质量低，删掉重拍会更准" })
            ]})
            , _jsx('div', { className: "chips", style: { marginBottom: 10 }, children: 
              shots.map((s, i) => (
                _jsxs('span', { className: "chip", style: { paddingLeft: 6 }, children: [
                  _jsx('img', { src: s.thumb, alt: "", style: { width: 30, height: 22, objectFit: 'cover', borderRadius: 4, marginRight: 6 },} )
                  , i + 1, ". " , s.count, "条", s.needRetake ? ' ⚠' : ''
                  , _jsx('span', { style: { marginLeft: 6, color: 'var(--danger)' },
                    onClick: () => setShots(prev => prev.filter(x => x.id !== s.id)), children: "✕"})
                ]}, s.id)
              ))
            })
            , _jsxs('div', { className: "row wrap" , children: [
              _jsx('button', { className: "btn primary grow"  , onClick: buildFromShots, children: "合并生成报告"})
              , _jsx('button', { className: "btn sm plain"  , onClick: () => setShots([]), children: "清空"})
            ]})
          ]})
        )
      ]})

      , _jsxs('div', { className: "card", style: { marginTop: 12 }, children: [
        _jsxs('div', { className: "row between" , onClick: () => setShowEntry(!showEntry), children: [
          _jsxs('div', { children: [
            _jsx('strong', { style: { fontSize: 15 }, children: "✍️ 手工录入关键项" })
            , _jsx('div', { className: "small muted" , style: { marginTop: 2 }, children: "最准、图不出手机；填几项就能出完整报告"})
          ]})
          , _jsx('span', { className: "btn sm plain"  , style: { minWidth: 44 }, children: showEntry ? '收起' : '展开'})
        ]})

        , showEntry && (
          _jsxs('div', { style: { marginTop: 12 }, children: [
            _jsxs('div', { className: "grid2", children: [
              _jsxs('div', { children: [
                _jsx('span', { className: "label", children: "图号"})
                , _jsx('input', { className: "input", value: entry.dwgNo, placeholder: "TP9000P0003",
                  onChange: e => setEntry(Object.assign({}, entry, { dwgNo: e.target.value })),} )
              ]})
              , _jsxs('div', { children: [
                _jsx('span', { className: "label", children: "版次"})
                , _jsx('input', { className: "input", value: entry.rev, placeholder: "A",
                  onChange: e => setEntry(Object.assign({}, entry, { rev: e.target.value })),} )
              ]})
            ]})

            , _jsx('div', { className: "divider",} )
            , _jsx('div', { className: "small muted" , style: { marginBottom: 6 }, children: "分段（每段一行）"})
            , entry.rows.map((r, i) => (
              _jsxs('div', { style: { border: '1px solid var(--line)', borderRadius: 10, padding: 10, marginBottom: 8 }, children: [
                _jsxs('div', { className: "row between" , style: { marginBottom: 8 }, children: [
                  _jsxs('span', { className: "small", style: { fontWeight: 600 }, children: ["第 " , i + 1, " 段" ]})
                  , entry.rows.length > 1 && (
                    _jsx('button', { className: "btn sm plain"  , onClick: () => {
                      const rows = entry.rows.filter((_, j) => j !== i);
                      setEntry(Object.assign({}, entry, { rows }));
                    }, children: "删除"})
                  )
                ]})
                , _jsxs('div', { className: "grid2", children: [
                  _jsxs('div', { children: [
                    _jsx('span', { className: "label", children: "段号"})
                    , _jsx('input', { className: "input", value: r.block, placeholder: "A",
                      onChange: e => {
                        const rows = entry.rows.slice();
                        rows[i] = Object.assign({}, rows[i], { block: e.target.value });
                        setEntry(Object.assign({}, entry, { rows }));
                      },} )
                  ]})
                  , _jsxs('div', { children: [
                    _jsx('span', { className: "label", children: "段长 mm" })
                    , _jsx('input', { className: "input", inputMode: "numeric", value: r.len, placeholder: "13890",
                      onChange: e => {
                        const rows = entry.rows.slice();
                        rows[i] = Object.assign({}, rows[i], { len: e.target.value });
                        setEntry(Object.assign({}, entry, { rows }));
                      },} )
                  ]})
                ]})
                , _jsxs('div', { style: { marginTop: 8 }, children: [
                  _jsx('span', { className: "label", children: "筒节（逗号分隔，如 A1,A2,A3）" })
                  , _jsx('input', { className: "input", value: r.courses, placeholder: "A1,A2,A3",
                    onChange: e => {
                      const rows = entry.rows.slice();
                      rows[i] = Object.assign({}, rows[i], { courses: e.target.value });
                      setEntry(Object.assign({}, entry, { rows }));
                    },} )
                ]})
                , _jsxs('div', { className: "grid2", style: { marginTop: 8 }, children: [
                  _jsxs('div', { children: [
                    _jsx('span', { className: "label", children: "真空环号"})
                    , _jsx('input', { className: "input", value: r.rings, placeholder: "1 或 2,3,4,5"  ,
                      onChange: e => {
                        const rows = entry.rows.slice();
                        rows[i] = Object.assign({}, rows[i], { rings: e.target.value });
                        setEntry(Object.assign({}, entry, { rows }));
                      },} )
                  ]})
                  , _jsxs('div', { children: [
                    _jsx('span', { className: "label", children: "重量 t" })
                    , _jsx('input', { className: "input", inputMode: "decimal", value: r.weight, placeholder: "117.4",
                      onChange: e => {
                        const rows = entry.rows.slice();
                        rows[i] = Object.assign({}, rows[i], { weight: e.target.value });
                        setEntry(Object.assign({}, entry, { rows }));
                      },} )
                  ]})
                ]})
              ]}, i)
            ))
            , _jsx('button', { className: "btn sm ghost block"   , onClick: () => setEntry(Object.assign({}, entry, {
              rows: entry.rows.concat([{ block: '', len: '', courses: '', rings: '', weight: '' }])
            })), children: "＋ 加一段" })

            , _jsx('div', { className: "divider",} )
            , _jsx('div', { className: "small muted" , style: { marginBottom: 6 }, children: "图上还有哪些结构（勾选）"})
            , _jsx('div', { className: "chips wrap" , children: 
              [['fixed', '固定支撑环'], ['sliding', '滑动支撑环'], ['head', '封头'], ['cg', '重心'], ['hydro', '水压试验'], ['vacuum', '真空检漏']].map(([k, label]) => (
                _jsx('button', { className: 'chip' + (entry.feats[k] ? ' on' : ''),
                  onClick: () => setEntry(Object.assign({}, entry, { feats: Object.assign({}, entry.feats, { [k]: !entry.feats[k] }) })), children: 
                  label
                }, k)
              ))
            })

            , _jsx('button', { className: "btn primary block"  , style: { marginTop: 12 }, onClick: buildFromEntry, children: "生成解析报告"})
            , _jsx('div', { className: "hint", style: { marginTop: 8 }, children: "填得越全，报告越准。留空的项会显示\"未识别\"，不影响其它结论。"

            })
          ]})
        )
      ]})

      , (img || items.length > 0) && (
        _jsxs(_Fragment, { children: [
          _jsx('div', { className: "seg", style: { width: '100%', marginBottom: 10 }, children: 
            VIEWS.filter(v => (v.id === 'img' || v.id === 'mark') ? !!img : true).map(v => (
              _jsx('button', { className: 'seg-item' + (view === v.id ? ' on' : ''), style: { flex: 1 },
                onClick: () => setView(v.id), children: v.label}, v.id)
            ))
          })

          , view === 'img' && img && (
            _jsxs('div', { className: "card", children: [
            _jsx('div', { className: "row wrap" , style: { marginBottom: 10 }, children: 
                [1, 1.5, 2, 3].map(z => (
                  _jsxs('button', { className: 'chip' + (zoom === z ? ' on' : ''), onClick: () => setZoom(z), children: [z, "×"]}, z)
                ))
              })
              , _jsx('div', { style: { overflow: 'auto', maxHeight: '62vh', WebkitOverflowScrolling: 'touch', border: '1px solid var(--line)', borderRadius: 8 }, children: 
                _jsx('img', { src: img, alt: "图纸", style: { width: (zoom * 100) + '%', maxWidth: 'none', display: 'block', background: '#fff' },} )
              })
            ]})
          )

          , view === 'mark' && img && (
            _jsxs('div', { className: "card", children: [
              _jsx('div', { className: "chips", style: { marginBottom: 8 }, children: 
                TOOLS.map(t => (
                  _jsx('button', { className: 'chip' + (tool === t.id ? ' on' : ''), onClick: () => setTool(t.id), children: t.label}, t.id)
                ))
              })
              , tool === 'region' && _jsx('div', { className: "hint", style: { marginBottom: 8 }, children: "在图上框住要识别的区域（如标题栏、重量表），松手即开始识别。"})
              , _jsx('canvas', { ref: canvasRef, className: "draw-canvas",
                onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp,
                onPointerCancel: () => setDraftBoth(null),
                style: { width: '100%', borderRadius: 8, background: '#fff', display: 'block', touchAction: tool === 'view' ? 'auto' : 'none' },} )
              , anchors.length > 0 && (
                _jsxs(_Fragment, { children: [
                  _jsxs('label', { className: "row between" , style: { marginTop: 10, alignItems: 'center' }, children: [
                    _jsxs('span', { className: "small", children: ["自动标注解析结果（", anchors.length, " 处）" ]})
                    , _jsx('input', { type: "checkbox", checked: showFindings, style: { width: 22, height: 22 }, onChange: e => setShowFindings(e.target.checked),} )
                  ]})
                  , showFindings && (
                    _jsx('div', { style: { marginTop: 8 }, children: 
                      anchors.map(a => (
                        _jsxs('div', { className: "row", style: { alignItems: 'flex-start', padding: '5px 0' }, children: [
                          _jsx('span', { style: {
                            flex: 'none', width: 20, height: 20, borderRadius: 10, textAlign: 'center', lineHeight: '20px',
                            fontSize: 12, fontWeight: 700, color: '#fff',
                            background: a.level === 'key' ? '#D92D20' : a.level === 'warn' ? '#B25E09' : '#0B6BCB'
                          }, children: a.n})
                          , _jsxs('div', { className: "grow", style: { marginLeft: 8 }, children: [
                            _jsx('div', { className: "small", style: { fontWeight: 600 }, children: a.title})
                            , _jsxs('div', { className: "small", style: { color: 'var(--muted)', lineHeight: 1.6 }, children: [
                              a.points[0], a.points.length > 1 ? ' …' : ''
                            ]})
                          ]})
                        ]}, a.n)
                      ))
                    })
                  )
                ]})
              )
              , _jsxs('div', { className: "row wrap" , style: { marginTop: 10 }, children: [
                _jsx('button', { className: "btn sm plain"  , onClick: () => setShapes(s => s.slice(0, -1)), disabled: !shapes.length, children: "撤销"})
                , _jsx('button', { className: "btn sm plain"  , onClick: () => setShapes([]), disabled: !shapes.length, children: "清空标注"})
                , _jsx('button', { className: "btn sm primary"  , onClick: exportImage, children: "导出图片"})
              ]})
              , _jsxs('div', { className: "row wrap" , style: { marginTop: 8 }, children: [
                _jsx('button', { className: "btn sm ghost"  , onClick: calibrate, children: "标定比例"})
                , mmPerPx && _jsxs('span', { className: "tag ok" , children: ["1px = "  , mmPerPx.toFixed(3), "mm"]})
              ]})
            ]})
          )

          , view === 'report' && (
            _jsxs(_Fragment, { children: [
            _jsxs('div', { className: "row wrap" , style: { marginBottom: 10 }, children: [
                _jsx('button', { className: "btn sm primary"  , onClick: copyReport, children: "复制完整报告"})
                , _jsx('button', { className: "btn sm ghost"  , onClick: () => setView('mark'), children: "去框选下一块"})
              ]})

              , report.stats.unusable && (
                _jsxs('div', { className: "card", style: { borderColor: 'var(--danger)' }, children: [
                  _jsx('div', { style: { fontWeight: 700, color: 'var(--danger)', marginBottom: 6 }, children: "⚠ 识别到的可用文字太少" })
                  , _jsxs('div', { className: "small", style: { lineHeight: 1.75 }, children: ["共 "
                     , report.stats.units, " 条，其中 "  , report.stats.trusted, " 条可信。"
                    , ocred && ocred.medH ? '实测字高约 ' + ocred.medH + 'px（低于 18px 基本读不准）。' : ''
                    , _jsx('br', {} ), "解法：① 用「分区拍摄」贴近拍局部，让文字占满画面；② 或让图纸出 300dpi 扫描件再导入；③ 或手工录入。"
                  ]})
                ]})
              )

              , _jsxs('div', { className: "card", children: [
                _jsx('div', { className: "section-title", style: { margin: '0 0 8px' }, children: "图纸信息"})
                , _jsxs('div', { className: "small", children: ["图号：", report.dwgNo || '未识别', "　版次：", report.rev || '未识别']})
                , _jsxs('div', { className: "row wrap" , style: { marginTop: 8 }, children: [
                  _jsxs('span', { className: "tag", children: ["文字 " , report.stats.units]})
                  , _jsxs('span', { className: 'tag ' + (report.stats.trusted < 8 ? 'bad' : 'ok'), children: ["可信 " , report.stats.trusted]})
                  , _jsxs('span', { className: "tag ok" , children: ["校验通过 " , report.stats.ok]})
                  , report.stats.warn > 0 && _jsxs('span', { className: "tag warn" , children: ["待核 " , report.stats.warn]})
                ]})
              ]})

              , _jsxs('div', { className: "card", children: [
                _jsx('div', { className: "section-title", style: { margin: '0 0 8px' }, children: "这张图怎么读"})
                , _jsx('div', { style: { fontWeight: 600, marginBottom: 6 }, children: report.guide.label})
                , _jsx('div', { className: "small", style: { lineHeight: 1.75 }, children: report.guide.what})
                , _jsx('div', { className: "divider",} )
                , _jsx('div', { className: "small muted" , style: { marginBottom: 6 }, children: "读图顺序"})
                , report.guide.steps.map((st, i) => (
                  _jsxs('div', { className: "small", style: { lineHeight: 1.75, paddingLeft: 14, textIndent: -14 }, children: [i + 1, ") " , st]}, i)
                ))
                , report.guide.qc && report.guide.qc.length > 0 && (
                  _jsxs(_Fragment, { children: [
                    _jsx('div', { className: "divider",} )
                    , _jsx('div', { className: "small muted" , style: { marginBottom: 6 }, children: "与质检相关"})
                    , report.guide.qc.map((q, i) => (
                      _jsxs('div', { className: "small", style: { lineHeight: 1.75, paddingLeft: 12, textIndent: -12, color: 'var(--ok)' }, children: ["· " , q]}, i)
                    ))
                  ]})
                )
              ]})

              , report.wps && (
                _jsxs('div', { className: "card", children: [
                  _jsx('div', { className: "section-title", style: { margin: '0 0 8px' }, children: "WPS 工艺参数" })
                  , Object.values(report.wps).map((f, i) => (
                    _jsxs('div', { style: { padding: '7px 0', borderBottom: '0.5px solid var(--line)' }, children: [
                      _jsx('div', { className: "small", style: { color: 'var(--muted)' }, children: f.label})
                      , _jsx('div', { style: { fontWeight: 600, marginTop: 2 }, children: f.value})
                    ]}, i)
                  ))
                  , _jsx('div', { className: "hint", style: { marginTop: 8 }, children: "参数由标签位置配对提取，请与原件核对；尤其确认母材组别、厚度范围、预热/层间温度是否覆盖实际焊缝。"

                  })
                ]})
              )

              , report.blocks.length > 0 && (
                _jsxs('div', { className: "card", children: [
                  _jsx('div', { className: "section-title", style: { margin: '0 0 8px' }, children: "结构清单"})
                  , report.blocks.map(b => (
                    _jsxs('div', { style: { padding: '8px 0', borderBottom: '0.5px solid var(--line)' }, children: [
                      _jsxs('div', { style: { fontWeight: 600 }, children: [b.block, " 段"
                        , b.weightSum != null && _jsxs('span', { className: "tag ok" , style: { marginLeft: 8 }, children: [b.weightSum, "t"]})
                      ]})
                      , _jsxs('div', { className: "small", style: { color: 'var(--muted)', marginTop: 3 }, children: [
                        b.courses.length ? '筒节 ' + b.courses.join(' / ') : '筒节未识别'
                        , b.rings.length ? '　·　真空环 VR-' + b.rings.join('、VR-') : ''
                      ]})
                    ]}, b.block)
                  ))
                  , report.rings.length > 0 && (
                    _jsx('div', { className: "small", style: { marginTop: 8, color: 'var(--muted)' }, children: 
                      report.rings.map(r => 'VR-' + r.ring + (r.course ? '→' + r.course : '→?')).join('　')
                    })
                  )
                ]})
              )

              , report.derived && report.derived.perBlock.length > 0 && (
                _jsxs('div', { className: "card", children: [
                  _jsx('div', { className: "section-title", style: { margin: '0 0 8px' }, children: "技术参数（推算）"})
                  , report.derived.perBlock.map(b => (
                    _jsxs('div', { style: { padding: '7px 0', borderBottom: '0.5px solid var(--line)' }, children: [
                      _jsxs('div', { className: "row between" , children: [
                        _jsxs('strong', { style: { fontSize: 14 }, children: [b.block, " 段" ]})
                        , _jsxs('span', { className: "small muted" , children: [
                          b.length ? b.length + 'mm' : '', b.courses ? '　' + b.courses + '节' : '', b.rings ? '　' + b.rings + '环' : '', b.weight ? '　' + b.weight + 't' : ''
                        ]})
                      ]})
                      , b.unitWeight != null && _jsxs('div', { className: "small", style: { color: 'var(--muted)', marginTop: 2 }, children: ["单位长度重量 " , b.unitWeight, " t/m" ]})
                    ]}, b.block)
                  ))
                ]})
              )

              , report.derived && report.derived.findings.length > 0 && (
                _jsxs('div', { className: "card", children: [
                  _jsx('div', { className: "section-title", style: { margin: '0 0 8px' }, children: "由数值推导的判断"})
                  , report.derived.findings.map((f, i) => (
                    _jsxs('div', { style: { padding: '7px 0', borderBottom: i < report.derived.findings.length - 1 ? '0.5px solid var(--line)' : 'none' }, children: [
                      _jsx('div', { className: "small", style: { fontWeight: 600, color: f.level === 'warn' ? 'var(--warn)' : 'var(--text)' }, children: f.title})
                      , _jsx('div', { className: "small", style: { color: 'var(--muted)', lineHeight: 1.7, marginTop: 2 }, children: f.detail})
                    ]}, i)
                  ))
                ]})
              )

              , _jsxs('div', { className: "card", children: [
                _jsx('div', { className: "section-title", style: { margin: '0 0 8px' }, children: "自动校验"})
                , report.checks.length === 0 && _jsx('div', { className: "small muted" , children: "没有可校验的项目"})
                , report.checks.map((c, i) => (
                  _jsx('div', { style: { padding: '8px 0', borderBottom: i < report.checks.length - 1 ? '0.5px solid var(--line)' : 'none' }, children: 
                    _jsxs('div', { className: "row", style: { alignItems: 'flex-start' }, children: [
                      _jsx('span', { style: { flex: 'none', width: 18, textAlign: 'center', fontWeight: 700, color: c.level === 'ok' ? 'var(--ok)' : c.level === 'warn' ? 'var(--danger)' : 'var(--muted)' }, children: 
                        c.level === 'ok' ? '✓' : c.level === 'warn' ? '!' : '·'
                      })
                      , _jsxs('div', { className: "grow", children: [
                        _jsx('div', { style: { fontWeight: 600, fontSize: 14 }, children: c.title})
                        , _jsx('div', { className: "small", style: { color: 'var(--muted)', marginTop: 2, lineHeight: 1.65 }, children: c.detail})
                      ]})
                    ]})
                  }, i)
                ))
              ]})

              , ['key', 'warn', 'info'].map(lv => {
                const list = report.hits.filter(h => h.rule.level === lv);
                if (!list.length) return null;
                const meta2 = LEVELS[lv] || { label: lv };
                return (
                  _jsxs('div', { style: { marginBottom: 4 }, children: [
                    _jsxs('div', { className: "section-title", children: [meta2.label, "（", list.length, "）"]})
                    , list.map(h => (
                      _jsxs('div', { className: "card", children: [
                        _jsx('div', { style: { fontWeight: 700, fontSize: 15.5, marginBottom: 4 }, children: h.rule.title})
                        , _jsxs('div', { className: "small muted" , style: { marginBottom: 10 }, children: ["依据：", h.evidence.join('、')]})
                        , h.rule.what && _jsx('div', { className: "small", style: { lineHeight: 1.8, marginBottom: 10 }, children: h.rule.what})
                        , [['controls', '制作 / 装配控制点', 'var(--text)'], ['inspections', '检验项目与方法', 'var(--ok)'], ['defects', '常见问题', 'var(--danger)'], ['standards', '标准 / 文件方向', 'var(--muted)']].map(([key, label, color]) => (
                          h.rule[key] && h.rule[key].length > 0 && (
                            _jsxs('div', { style: { marginBottom: 10 }, children: [
                              _jsx('div', { className: "small", style: { fontWeight: 600, color: 'var(--muted)', marginBottom: 4 }, children: label})
                              , h.rule[key].map((x, i) => (
                                _jsxs('div', { className: "small", style: { lineHeight: 1.75, paddingLeft: 12, textIndent: -12, color }, children: [key === 'defects' ? '！' : '·', " " , x]}, i)
                              ))
                            ]}, key)
                          )
                        ))
                        , h.rule.ask && h.rule.ask.length > 0 && (
                          _jsxs('div', { children: [
                            _jsx('div', { className: "small", style: { fontWeight: 600, color: 'var(--muted)', marginBottom: 4 }, children: "该问的问题"})
                            , h.rule.ask.map((q, i) => (
                              _jsxs('div', { className: "small", style: { color: 'var(--accent)', lineHeight: 1.75 }, children: ["？ " , q]}, i)
                            ))
                          ]})
                        )
                      ]}, h.rule.id)
                    ))
                  ]}, lv)
                );
              })

              , _jsx('div', { className: "section-title", children: "图上写了什么"})
            , _jsx('div', { className: "row wrap" , style: { marginBottom: 10 }, children: 
                _jsx('button', { className: "btn sm ghost"  , onClick: copyTSVAll, children: "复制全部（Excel）"})
              })
              , cats.length === 0 && _jsx('div', { className: "hint", children: "还没识别出文字。"})
              , cats.map(k => (
                _jsxs('div', { className: "card", children: [
                  _jsxs('div', { className: "row", style: { marginBottom: 8 }, children: [
                    _jsx('span', { style: { width: 10, height: 10, borderRadius: 3, background: CATS[k].color, display: 'inline-block' },} )
                    , _jsx('strong', { className: "small", style: { marginLeft: 6 }, children: CATS[k].label})
                    , _jsx('span', { className: "pill-count", style: { marginLeft: 6 }, children: summary.byCat[k].length})
                  ]})
                  , summary.byCat[k].map((row, i) => (
                    _jsxs('div', { className: "ocr-line", onClick: () => copyText(row.text).then(ok => toast(ok ? '已复制' : '复制失败')), children: [
                      _jsx('div', { className: "src", style: { flex: 2 }, children: row.text})
                      , _jsxs('div', { className: "dst", style: { flex: 0, minWidth: 54, textAlign: 'right' }, children: [
                        _jsxs('span', { className: 'tag ' + (row.conf < 60 ? 'warn' : 'gray'), children: [row.conf, "%"]})
                        , row.count > 1 && _jsxs('span', { className: "tag gray" , children: ["×", row.count]})
                      ]})
                    ]}, i)
                  ))
                ]}, k)
              ))

              , _jsx('div', { className: "hint", style: { marginTop: 4 }, children: "结论来自规则知识库 + 数值核算，需你结合原图与规格书确认。"

              })
            ]})
          )

          , view === 'trans' && (
            _jsxs('div', { className: "card", children: [
            _jsx('div', { className: "row wrap" , style: { marginBottom: 10 }, children: 
                _jsx('button', { className: "btn sm primary"  , onClick: translateAll, disabled: busy || !items.length, children: busy ? '翻译中…' : '逐行翻译'})
              })
              , !items.length && _jsx('div', { className: "hint", children: "先识别文字再翻译。"})
              , (transLines.length ? transLines : (ocred ? (ocred.lines || []).map(s => ({ src: s, dst: '', terms: findTerms(s) })) : [])).map((l, i) => (
                _jsxs('div', { className: "ocr-line", children: [
                  _jsxs('div', { className: "src", children: [l.src
                    , l.terms && l.terms.length > 0 && (
                      _jsx('div', { style: { marginTop: 4 }, children: l.terms.slice(0, 3).map(t => _jsx('span', { className: "tag gray" , children: t.z}, t.e))})
                    )
                  ]})
                  , _jsx('div', { className: "dst", children: l.dst || _jsx('span', { className: "muted", children: "—"})})
                ]}, i)
              ))
            ]})
          )
        ]})
      )
    ]})
  );
}
