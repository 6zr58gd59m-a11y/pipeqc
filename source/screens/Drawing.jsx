import { useRef, useState } from 'react';
import { runOcr } from '../lib/ocr.js';
import { translateLines } from '../lib/translate.js';
import { findTerms } from '../data/glossary.js';
import { copyText } from '../lib/store.js';

export default function Drawing({ toast }) {
  const [img, setImg] = useState(null);
  const [ocred, setOcred] = useState(null);
  const [lines, setLines] = useState([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [pct, setPct] = useState(0);
  const [lang, setLang] = useState('eng');
  const [psm, setPsm] = useState(11);
  const [invert, setInvert] = useState('auto');
  const [dir, setDir] = useState('en2zh');
  const [paste, setPaste] = useState('');
  const fileRef = useRef(null);

  function pickFile() {
    if (fileRef.current) fileRef.current.click();
  }

  function onFile(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => {
      setImg(fr.result);
      setLines([]); setOcred(null); setStatus('');
    };
    fr.onerror = () => toast('图片读取失败');
    fr.readAsDataURL(f);
    e.target.value = '';
  }

  async function doOcr() {
    if (!img) { toast('先选一张图纸照片'); return; }
    setBusy(true); setLines([]); setOcred(null); setStatus('准备中…'); setPct(0);
    try {
      const res = await runOcr(img, {
        lang, psm,
        invert: invert === 'auto' ? null : invert === 'on',
        onProgress: (msg, p) => { setStatus(msg); if (typeof p === 'number') setPct(Math.round(p * 100)); }
      });
      setOcred(res);
      const rows = res.lines.map(src => ({ src, dst: '', terms: findTerms(src), state: 'ocr' }));
      setLines(rows);
      setStatus('');
      if (!rows.length) toast('没识别到文字，试试更清晰的照片或裁剪局部');
      else toast('识别到 ' + rows.length + ' 行文字');
    } catch (e) {
      setStatus('');
      toast(e.message || '识别失败');
    } finally {
      setBusy(false);
    }
  }

  async function translateAll() {
    if (!lines.length) return;
    const from = dir === 'en2zh' ? 'en' : 'zh-CN';
    const to = dir === 'en2zh' ? 'zh-CN' : 'en';
    setBusy(true); setPct(0); setStatus('逐行翻译…');
    try {
      const res = await translateLines(lines.map(l => l.src), from, to, {
        limit: 60,
        gap: 120,
        onProgress: (p, i, total) => { setPct(Math.round((i / Math.max(1, total)) * 100)); setStatus('翻译中 ' + (i + 1) + '/' + total); }
      });
      setLines(prev => prev.map((row, i) => {
        const r = res[i];
        if (!r) return row;
        const dst = r.dst || (r.state === 'quota' ? '（额度用完）' : r.state === 'error' ? '（失败）' : '');
        return Object.assign({}, row, { dst, state: r.state });
      }));
      const guarded = res.filter(r => r.state === 'quota').length;
      if (guarded) toast('在线额度用完，剩下的行明天再翻；可先用下方术语对照');
      else toast('翻译完成');
    } catch (e) {
      toast(e.message || '翻译失败');
    } finally {
      setBusy(false); setStatus('');
    }
  }

  function termFill() {
    setLines(prev => prev.map(row => {
      if (!row.terms.length) return row;
      const t = row.terms.map(x => x.z + '（' + (x.a || x.e) + '）').join('；');
      return Object.assign({}, row, { dst: row.dst || t, state: 'terms' });
    }));
    toast('已用术语库标注（离线）');
  }

  function parsePaste() {
    const rows = paste.split('\n').map(s => s.trim()).filter(s => s.length > 1)
      .map(src => ({ src, dst: '', terms: findTerms(src), state: 'paste' }));
    if (!rows.length) { toast('没有可解析的内容'); return; }
    setLines(rows);
    setImg(null); setOcred(null);
    toast('解析出 ' + rows.length + ' 行');
  }

  async function copyAll() {
    const txt = lines.map(l => l.dst ? l.src + '\n→ ' + l.dst : l.src).join('\n');
    const ok = await copyText(txt);
    toast(ok ? '已复制全部' : '复制失败');
  }

  async function copyOne(row) {
    const ok = await copyText(row.dst ? row.dst : row.src);
    toast(ok ? '已复制' : '复制失败');
  }

  return (
    <div>
      <div style={{ marginTop: 4 }}>
        <div className="h1" style={{ fontSize: 22 }}>看图纸</div>
        <div className="sub" style={{ marginBottom: 0 }}>拍照识别图纸文字，逐行翻译 + 术语对照</div>
      </div>

      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onFile} />

      <div className="card" style={{ marginTop: 12 }}>
        {img
          ? <img src={img} alt="图纸" style={{ width: '100%', borderRadius: 10, display: 'block', maxHeight: 260, objectFit: 'contain', background: '#fff' }} />
          : <button className="btn primary block" onClick={pickFile}>📷 拍照 / 从相册选图纸</button>}
        {img && (
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn sm" onClick={pickFile}>换一张</button>
            <button className="btn sm plain" onClick={() => { setImg(null); setLines([]); setOcred(null); }}>移除</button>
          </div>
        )}
        <div className="hint" style={{ marginTop: 10 }}>
          拍正、光线足、只拍有文字的一块，识别率最高。图片只在手机本地识别，不上传。首次使用要下载识别引擎（约 5MB）和语言模型（英文约 3MB、中文约 2MB），建议用 Wi-Fi，之后会缓存在手机上。
        </div>
      </div>

      <div className="card">
        <span className="label">图纸语言模型</span>
        <div className="seg" style={{ width: '100%' }}>
          <button className={'seg-item' + (lang === 'eng' ? ' on' : '')} style={{ flex: 1 }} onClick={() => setLang('eng')}>英文图纸</button>
          <button className={'seg-item' + (lang === 'chi_sim' ? ' on' : '')} style={{ flex: 1 }} onClick={() => setLang('chi_sim')}>含中文（首次需下载）</button>
        </div>
        <div className="grid2" style={{ marginTop: 12 }}>
          <div>
            <span className="label">文字排布</span>
            <select className="select" value={psm} onChange={e => setPsm(Number(e.target.value))}>
              <option value={11}>分散标注（图纸）</option>
              <option value={3}>成段文字（说明栏）</option>
              <option value={6}>整块文字</option>
            </select>
          </div>
          <div>
            <span className="label">明暗</span>
            <select className="select" value={invert} onChange={e => setInvert(e.target.value)}>
              <option value="auto">自动</option>
              <option value="on">反色（白字黑底）</option>
              <option value="off">不反色</option>
            </select>
          </div>
        </div>
        <button className="btn primary block" style={{ marginTop: 12 }} onClick={doOcr} disabled={busy || !img}>
          {busy ? <><span className="spin" /> {status || '处理中'}</> : '识别图纸文字'}
        </button>
        {busy && pct > 0 && <div className="progress" style={{ marginTop: 10 }}><i style={{ width: pct + '%' }} /></div>}
      </div>

      {lines.length > 0 && (
        <>
          <div className="row between" style={{ marginTop: 6 }}>
            <div className="section-title" style={{ margin: 0 }}>
              识别结果 {lines.length} 行{ocred && ocred.confidence != null ? ' · 置信度 ' + ocred.confidence + '%' : ''}
            </div>
          </div>
          <div className="card">
            <div className="seg" style={{ width: '100%', marginBottom: 10 }}>
              <button className={'seg-item' + (dir === 'en2zh' ? ' on' : '')} style={{ flex: 1 }} onClick={() => setDir('en2zh')}>英 → 中</button>
              <button className={'seg-item' + (dir === 'zh2en' ? ' on' : '')} style={{ flex: 1 }} onClick={() => setDir('zh2en')}>中 → 英</button>
            </div>
            <div className="row wrap">
              <button className="btn sm primary" onClick={translateAll} disabled={busy}>{busy ? '翻译中…' : '逐行翻译'}</button>
              <button className="btn sm ghost" onClick={termFill}>术语对照（离线）</button>
              <button className="btn sm ghost" onClick={copyAll}>复制全部</button>
            </div>
            {busy && pct > 0 && <div className="progress" style={{ marginTop: 10 }}><i style={{ width: pct + '%' }} /></div>}
            <div className="divider" />
            {lines.map((row, i) => (
              <div className="ocr-line" key={i} onClick={() => copyOne(row)}>
                <div className="src">{row.src}
                  {row.terms.length > 0 && (
                    <div style={{ marginTop: 4 }}>
                      {row.terms.slice(0, 3).map(t => <span className="tag gray" key={t.e}>{t.z}</span>)}
                    </div>
                  )}
                </div>
                <div className="dst">{row.dst || <span className="muted">—</span>}</div>
              </div>
            ))}
          </div>
          <div className="hint" style={{ marginBottom: 10 }}>
            点任意一行可复制该行译文。识别结果刷新或离开页面后不保留。
          </div>
        </>
      )}

      <div className="section-title">或者：粘贴图纸上的文字</div>
      <div className="card">
        <textarea className="textarea" rows={4} value={paste}
          placeholder={'例：\nELBOW 90 LR DN100 SCH40 A106 Gr.B\nWELD NO. W-12  RT 100%'}
          onChange={e => setPaste(e.target.value)} />
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn sm ghost" onClick={parsePaste}>按行解析</button>
          <button className="btn sm plain" onClick={() => setPaste('')}>清空</button>
        </div>
        <div className="hint" style={{ marginTop: 8 }}>
          从 PDF 图纸复制出来的文字、邮件里的管线号，都可以直接粘进来逐行翻译。
        </div>
      </div>
    </div>
  );
}
