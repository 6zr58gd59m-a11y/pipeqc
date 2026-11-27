import { useEffect, useRef, useState } from 'react';
import { runOcr } from '../lib/ocr.js';
import { translateLines } from '../lib/translate.js';
import { CATS, CAT_ORDER, annotate, summarize, toTSV } from '../lib/dwgparse.js';
import { findTerms } from '../data/glossary.js';
import { analyze, buildReportText } from '../lib/report.js';
import { LEVELS } from '../data/knowledge.js';
import { copyText } from '../lib/store.js';

const VIEWS = [
  { id: 'mark', label: '标注' },
  { id: 'report', label: '解析报告' },
  { id: 'trans', label: '翻译' }
];

const TOOLS = [
  { id: 'view', label: '查看' },
  { id: 'box', label: '框选' },
  { id: 'arrow', label: '箭头' },
  { id: 'text', label: '文字' },
  { id: 'measure', label: '测距' }
];

const MARK_COLOR = '#E11D48';

export default function Drawing({ toast }) {
  const [img, setImg] = useState(null);
  const [ocred, setOcred] = useState(null);
  const [items, setItems] = useState([]);
  const [view, setView] = useState('mark');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [pct, setPct] = useState(0);
  const [lang, setLang] = useState('eng');
  const [psm, setPsm] = useState(11);
  const [invert, setInvert] = useState('auto');
  const [catOn, setCatOn] = useState(() => {
    const o = {};
    CAT_ORDER.forEach(k => { o[k] = k !== 'note' && k !== 'bom'; });
    return o;
  });
  const [showLowOnly, setShowLowOnly] = useState(false);
  const [transLines, setTransLines] = useState([]);
  const [paste, setPaste] = useState('');

  // 标注
  const [tool, setTool] = useState('view');
  const [shapes, setShapes] = useState([]);
  const [draft, setDraft] = useState(null);
  const [mmPerPx, setMmPerPx] = useState(null);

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

  useEffect(() => { draw(); }, [items, catOn, view, showLowOnly, shapes, draft]);

  function setDraftBoth(d) { draftRef.current = d; setDraft(d); }

  function canvasSize() {
    const im = imgElRef.current;
    if (!im) return null;
    const maxW = 1700;
    const ratio = Math.min(1, maxW / im.naturalWidth);
    return {
      w: Math.max(1, Math.round(im.naturalWidth * ratio)),
      h: Math.max(1, Math.round(im.naturalHeight * ratio))
    };
  }

  function drawShape(ctx, s) {
    const col = s.color || MARK_COLOR;
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 3;
    ctx.setLineDash([]);
    if (s.type === 'box') {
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
      [[s.x0, s.y0], [s.x1, s.y1]].forEach(([x, y]) => {
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
      });
      const dx = s.x1 - s.x0, dy = s.y1 - s.y0;
      const px = Math.sqrt(dx * dx + dy * dy);
      const label = mmPerPx ? (px * mmPerPx).toFixed(0) + ' mm' : px.toFixed(0) + ' px';
      ctx.font = 'bold 16px -apple-system, system-ui';
      const tw = ctx.measureText(label).width;
      const lx = (s.x0 + s.x1) / 2, ly = (s.y0 + s.y1) / 2;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(lx - tw / 2 - 4, ly - 20, tw + 8, 20);
      ctx.fillStyle = col;
      ctx.fillText(label, lx - tw / 2, ly - 5);
    } else if (s.type === 'text') {
      ctx.font = 'bold 17px -apple-system, system-ui';
      const tw = ctx.measureText(s.text).width;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(s.x0 - 3, s.y0 - 18, tw + 8, 24);
      ctx.fillStyle = col;
      ctx.fillText(s.text, s.x0, s.y0);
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
        if (showLowOnly && it.conf >= 60) continue;
        const b = it.box;
        const col = CATS[it.cat] ? CATS[it.cat].color : '#888';
        const x = b.x0 * sx, y = b.y0 * sy;
        const bw = (b.x1 - b.x0) * sx, bh = (b.y1 - b.y0) * sy;
        ctx.lineWidth = lw;
        ctx.strokeStyle = col;
        ctx.setLineDash(it.conf < 60 ? [4, 3] : []);
        ctx.fillStyle = col + '18';
        ctx.fillRect(x, y, bw, bh);
        ctx.strokeRect(x, y, bw, bh);
      }
      ctx.setLineDash([]);
    }
    for (const s of shapes) drawShape(ctx, s);
    if (draft) drawShape(ctx, draft);
  }

  // ── 指针交互 ──
  function pt(e) {
    const cv = canvasRef.current;
    const r = cv.getBoundingClientRect();
    const sx = cv.width / r.width;
    const sy = cv.height / r.height;
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  }

  function onDown(e) {
    if (tool === 'view') return;
    e.preventDefault();
    cv_focus(e);
    const p = pt(e);
    if (tool === 'text') {
      const t = prompt('输入标注文字');
      if (t && t.trim()) {
        setShapes(s => s.concat([{ id: ++shapeId.current, type: 'text', x0: p.x, y0: p.y, text: t.trim(), color: MARK_COLOR }]));
      }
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
    if (Math.sqrt(dx * dx + dy * dy) < 8 && s.type !== 'box') return;
    if (s.type === 'box' && (Math.abs(dx) < 6 || Math.abs(dy) < 6)) return;
    setShapes(prev => prev.concat([Object.assign({}, s, { id: ++shapeId.current })]));
  }

  function cv_focus(e) { try { e.currentTarget.setPointerCapture && e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {} }

  function pickFile() { if (fileRef.current) fileRef.current.click(); }

  function onFile(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => {
      setImg(fr.result); setOcred(null); setItems([]); setTransLines([]);
      setShapes([]); setDraftBoth(null); setMmPerPx(null); setStatus('');
    };
    fr.onerror = () => toast('图片读取失败');
    fr.readAsDataURL(f);
    e.target.value = '';
  }

  async function doOcr() {
    if (!img) { toast('先选一张图纸'); return; }
    setBusy(true); setItems([]); setOcred(null); setTransLines([]); setStatus('准备中…'); setPct(0);
    try {
      const res = await runOcr(img, {
        lang, psm,
        invert: invert === 'auto' ? null : invert === 'on',
        onProgress: (msg, p) => { setStatus(msg); if (typeof p === 'number') setPct(Math.round(p * 100)); }
      });
      setOcred(res);
      const units = (res.lineBoxes && res.lineBoxes.length) ? res.lineBoxes : (res.words || []);
      const ann = annotate(units);
      setItems(ann);
      setStatus('');
      toast(ann.length ? '解析出 ' + ann.length + ' 个文字块' : '没识别到文字');
    } catch (e) {
      setStatus('');
      toast(e.message || '识别失败');
    } finally {
      setBusy(false);
    }
  }

  const summary = summarize(items);
  const report = analyze(items);
  const structure = report.structure;

  async function copyReport() {
    const txt = buildReportText(report, {
      dwgNo: structure.dwgNo, rev: structure.rev, units: items.length, byCat: summary.byCat
    });
    const ok = await copyText(txt);
    toast(ok ? '完整报告已复制（含图上文字 + 重点）' : '复制失败');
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
    toast('已导出；没反应就长按图片保存');
  }

  function calibrate() {
    const m = shapes.filter(s => s.type === 'measure').slice(-1)[0];
    if (!m) { toast('先量一段已知长度的距离'); return; }
    const dx = m.x1 - m.x0, dy = m.y1 - m.y0;
    const px = Math.sqrt(dx * dx + dy * dy);
    const v = prompt('这一段的实际长度是多少毫米？');
    const mm = parseFloat(v);
    if (!mm || mm <= 0) return;
    setMmPerPx(mm / px);
    toast('已标定：之后测距直接显示毫米');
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
      toast(res.some(r => r.state === 'quota') ? '在线额度用完，可先用术语对照' : '翻译完成');
    } catch (e) {
      toast(e.message || '翻译失败');
    } finally { setBusy(false); setStatus(''); }
  }

  async function copyAllTrans() {
    const txt = transLines.map(l => l.dst ? l.src + '\n→ ' + l.dst : l.src).join('\n');
    const ok = await copyText(txt);
    toast(ok ? '已复制' : '复制失败');
  }

  function parsePaste() {
    const lines = paste.split('\n').map(t => t.trim()).filter(t => t.length > 1);
    if (!lines.length) { toast('没有可解析的内容'); return; }
    const units = lines.map(t => ({ text: t, conf: 90, box: null }));
    setItems(annotate(units));
    setOcred({ lines: lines, words: units, lineBoxes: units, image: null, confidence: null });
    setTransLines(lines.map(src => ({ src, dst: '', terms: findTerms(src), state: 'paste' })));
    setView('report');
    toast('解析出 ' + lines.length + ' 行');
  }

  const cats = CAT_ORDER.filter(k => summary.byCat[k] && summary.byCat[k].length > 0);

  return (
    <div>
      <div style={{ marginTop: 4 }}>
        <div className="h1" style={{ fontSize: 22 }}>图纸</div>
        <div className="sub" style={{ marginBottom: 0 }}>抽出文字并归类 · 在图上圈画标注 · 量尺寸</div>
      </div>

      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onFile} />

      <div className="card" style={{ marginTop: 12 }}>
        {!img
          ? <button className="btn primary block" onClick={pickFile}>📷 拍照 / 从相册选图纸</button>
          : <div className="row wrap">
              <button className="btn sm" onClick={pickFile}>换一张</button>
              <button className="btn sm plain" onClick={() => { setImg(null); setOcred(null); setItems([]); setShapes([]); setTransLines([]); }}>移除</button>
              {ocred && <span className="small muted">{ocred.image.origW}×{ocred.image.origH}</span>}
            </div>}
        <div className="grid2" style={{ marginTop: 12 }}>
          <div>
            <span className="label">图纸语言</span>
            <select className="select" value={lang} onChange={e => setLang(e.target.value)}>
              <option value="eng">英文图纸</option>
              <option value="chi_sim">含中文</option>
            </select>
          </div>
          <div>
            <span className="label">文字排布</span>
            <select className="select" value={psm} onChange={e => setPsm(Number(e.target.value))}>
              <option value={11}>分散标注</option>
              <option value={3}>成段文字</option>
              <option value={6}>整块文字</option>
            </select>
          </div>
        </div>
        <button className="btn primary block" style={{ marginTop: 12 }} onClick={doOcr} disabled={busy || !img}>
          {busy ? <><span className="spin" /> {status || '处理中'}</> : (items.length ? '重新解析文字' : '解析文字')}
        </button>
        {busy && pct > 0 && <div className="progress" style={{ marginTop: 10 }}><i style={{ width: pct + '%' }} /></div>}
        <div className="hint" style={{ marginTop: 10 }}>
          首次使用要下载识别引擎（约 5MB）与语言模型，建议 Wi-Fi。图片只在手机本地处理，不上传。
        </div>
      </div>

      {(img || items.length > 0) && (
        <>
          <div className="seg" style={{ width: '100%', marginBottom: 10 }}>
            {VIEWS.map(v => (
              <button key={v.id} className={'seg-item' + (view === v.id ? ' on' : '')} style={{ flex: 1 }}
                onClick={() => setView(v.id)}>{v.label}</button>
            ))}
          </div>

          {view === 'mark' && img && (
            <div className="card">
              <div className="chips" style={{ marginBottom: 8 }}>
                {TOOLS.map(t => (
                  <button key={t.id} className={'chip' + (tool === t.id ? ' on' : '')}
                    onClick={() => setTool(t.id)}>{t.label}</button>
                ))}
              </div>
              <canvas
                ref={canvasRef}
                className="draw-canvas"
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={() => setDraftBoth(null)}
                style={{ width: '100%', borderRadius: 8, background: '#fff', display: 'block', touchAction: tool === 'view' ? 'auto' : 'none' }}
              />
              <div className="row wrap" style={{ marginTop: 10 }}>
                <button className="btn sm plain" onClick={() => setShapes(s => s.slice(0, -1))} disabled={!shapes.length}>撤销</button>
                <button className="btn sm plain" onClick={() => setShapes([])} disabled={!shapes.length}>清空标注</button>
                <button className="btn sm primary" onClick={exportImage}>导出图片</button>
              </div>
              <div className="row wrap" style={{ marginTop: 8 }}>
                <button className="btn sm ghost" onClick={calibrate}>标定比例</button>
                {mmPerPx && <span className="tag ok">1px = {mmPerPx.toFixed(3)}mm</span>}
              </div>
              <div className="hint" style={{ marginTop: 8 }}>
                「测距」量两点的像素距离，标定比例后直接显示毫米。切到「查看」才能拖动畫面。
              </div>
            </div>
          )}

          {view === 'report' && (
            <>
              <div className="row wrap" style={{ marginBottom: 10 }}>
                <button className="btn sm primary" onClick={copyReport}>复制完整报告</button>
                <button className="btn sm ghost" onClick={() => setView('mark')}>看标注图</button>
              </div>

              <div className="card">
                <div className="section-title" style={{ margin: '0 0 8px' }}>图纸信息</div>
                <div className="small">
                  图号：{structure.dwgNo || '未识别'}　版次：{structure.rev || '未识别'}
                </div>
                <div className="row wrap" style={{ marginTop: 8 }}>
                  <span className="tag">文字块 {summary.stats.total}</span>
                  {summary.stats.uniqueLines > 0 && <span className="tag">管线号 {summary.stats.uniqueLines}</span>}
                  {summary.stats.welds > 0 && <span className="tag">焊口 {summary.stats.welds}</span>}
                  {summary.stats.bomRows > 0 && <span className="tag">材料表行 {summary.stats.bomRows}</span>}
                  {summary.stats.lowConf > 0 && <span className="tag warn">存疑 {summary.stats.lowConf}</span>}
                </div>
              </div>

              <div className="card">
                <div className="section-title" style={{ margin: '0 0 8px' }}>这张图怎么读</div>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>{report.guide.label}</div>
                <div className="small" style={{ lineHeight: 1.75 }}>{report.guide.what}</div>
                <div className="divider" />
                <div className="small muted" style={{ marginBottom: 6 }}>读图顺序</div>
                {report.guide.steps.map((st, i) => (
                  <div className="small" key={i} style={{ lineHeight: 1.75, paddingLeft: 14, textIndent: -14 }}>
                    {i + 1}) {st}
                  </div>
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

              <div className="card">
                <div className="section-title" style={{ margin: '0 0 8px' }}>识别到的结构</div>
                <div className="small" style={{ lineHeight: 1.9 }}>
                  <div>总段：{structure.blocks.length ? structure.blocks.join(' / ') : '未识别'}</div>
                  {structure.rings.length > 0 && <div>真空环：{structure.rings.join('、')}</div>}
                  {structure.feats.length > 0 && <div>关键结构：{structure.feats.join('、')}</div>}
                </div>
              </div>

              {['key', 'warn', 'info'].map(lv => {
                const list = report.hits.filter(h => h.rule.level === lv);
                if (!list.length) return null;
                const meta = LEVELS[lv] || { label: lv };
                return (
                  <div key={lv} style={{ marginBottom: 4 }}>
                    <div className="section-title">{meta.label}（{list.length}）</div>
                    {list.map(h => (
                      <div className="card" key={h.rule.id}>
                        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>{h.rule.title}</div>
                        {h.evidence.length > 0 && (
                          <div className="small muted" style={{ marginBottom: 8 }}>
                            依据：{h.evidence.join('、')}
                          </div>
                        )}
                        {h.rule.points.map((pt, i) => (
                          <div className="small" key={i} style={{ lineHeight: 1.75, paddingLeft: 12, textIndent: -12 }}>
                            · {pt}
                          </div>
                        ))}
                        {h.rule.risks && h.rule.risks.length > 0 && (
                          <div style={{ marginTop: 10 }}>
                            {h.rule.risks.map((r, i) => (
                              <div key={i} className="small" style={{ color: 'var(--danger)', lineHeight: 1.7 }}>⚠ {r}</div>
                            ))}
                          </div>
                        )}
                        {h.rule.ask && h.rule.ask.length > 0 && (
                          <div style={{ marginTop: 10 }}>
                            {h.rule.ask.map((q, i) => (
                              <div key={i} className="small" style={{ color: 'var(--accent)', lineHeight: 1.7 }}>？ {q}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}

              <div className="section-title">图上写了什么</div>
              {cats.length === 0 && <div className="hint">还没解析出文字。</div>}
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
                重点与注意事项是根据图上文字特征匹配质检知识库得出的提示，需结合图纸、规格书和 ITP 确认，不能直接当验收依据。
              </div>
            </>
          )}

          {view === 'trans' && (
            <div className="card">
              <div className="row wrap" style={{ marginBottom: 10 }}>
                <button className="btn sm primary" onClick={translateAll} disabled={busy || !items.length}>{busy ? '翻译中…' : '逐行翻译'}</button>
                <button className="btn sm ghost" onClick={copyAllTrans} disabled={!transLines.length}>复制全部</button>
              </div>
              {busy && pct > 0 && <div className="progress" style={{ marginTop: 4, marginBottom: 8 }}><i style={{ width: pct + '%' }} /></div>}
              {!items.length && <div className="hint">先解析文字，再逐行翻译。</div>}
              {(transLines.length ? transLines : (ocred ? ocred.lines.map(s => ({ src: s, dst: '', terms: findTerms(s) })) : [])).map((l, i) => (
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

      <div className="section-title">或者：粘贴图纸上的文字</div>
      <div className="card">
        <textarea className="textarea" rows={3} value={paste}
          placeholder={'例：\n1049-P-012  A106 Gr.B DN150 SCH40\nELBOW 90 LR DN150 BW'}
          onChange={e => setPaste(e.target.value)} />
        <button className="btn sm ghost" style={{ marginTop: 10 }} onClick={parsePaste}>按行解析</button>
      </div>
    </div>
  );
}
