import { useEffect, useRef, useState } from 'react';
import {
  LANGS, langShort, translateText, detectLang, speak, getUsage,
  offlineTranslate, getSettings, setSettings, clearCache
} from '../lib/translate.js';
import { load, save, KEYS, copyText, shareText } from '../lib/store.js';
import { useDictation } from '../lib/speech.js';
import MicButton from '../components/Mic.jsx';
import { PHRASE_GROUPS } from '../data/phrases.js';
import { translateFile, rebuildOverlay } from '../lib/imgtrans.js';
import { dlog } from '../lib/diag.js';
import { translateLines } from '../lib/translate.js';

const QUICK = [
  { label: '中 → 英', from: 'zh-CN', to: 'en' },
  { label: '英 → 中', from: 'en', to: 'zh-CN' },
  { label: '中 → 日', from: 'zh-CN', to: 'ja' },
  { label: '中 → 韩', from: 'zh-CN', to: 'ko' },
  { label: '中 → 德', from: 'zh-CN', to: 'de' },
  { label: '英 → 俄', from: 'en', to: 'ru' }
];

export default function Translate({ toast }) {
  const [from, setFrom] = useState('zh-CN');
  const [to, setTo] = useState('en');
  const [src, setSrc] = useState('');
  const [out, setOut] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [err, setErr] = useState('');
  const [offline, setOffline] = useState(null);
  const [history, setHistory] = useState(() => load(KEYS.history, []));
  const [favs, setFavs] = useState(() => load(KEYS.favs, []));
  const [usage, setUsage] = useState(getUsage());
  // ── 图片翻译（放图进来直接出中文 + 叠好的译文图）──
  const imgInputRef = useRef(null);
  const [imgBusy, setImgBusy] = useState(false);
  const [imgStatus, setImgStatus] = useState('');
  const [imgPct, setImgPct] = useState(0);
  const [overlay, setOverlay] = useState(null);
  const [imgRows, setImgRows] = useState([]);
  const [imgItems, setImgItems] = useState([]);
  const [imgSrc, setImgSrc] = useState(null);

  async function retryMissing() {
    const miss = imgRows.filter(r => !r.dst).map(r => r.src);
    if (!miss.length) return;
    setImgBusy(true); setImgStatus('补翻 ' + miss.length + ' 行…'); setImgPct(5);
    try {
      const rows = await translateLines(miss, 'en', 'zh-CN', {
        limit: 220, gap: 90,
        onProgress: (p, i, n) => setImgPct(Math.round((i / Math.max(1, n)) * 100))
      });
      const got = new Map(rows.filter(r => r.dst && r.dst.trim()).map(r => [r.src, r.dst.trim()]));
      const next = imgRows.map(r => got.has(r.src) ? { ...r, dst: got.get(r.src), state: 'ok' } : r);
      setImgRows(next);
      if (imgSrc && imgItems.length) {
        try { setOverlay(await rebuildOverlay(imgSrc, imgItems, next)); } catch (e) {}
      }
      setImgStatus('');
      toast(got.size ? '补翻 ' + got.size + ' 行' : '没翻出来（可能额度用完）');
    } catch (e) {
      setImgStatus('');
      toast(e.message || '补翻失败');
    } finally {
      setImgBusy(false); setImgPct(0);
    }
  }

  async function onImgPick(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setImgBusy(true); setImgRows([]); setOverlay(null); setImgStatus('准备…'); setImgPct(3);
    try {
      const r = await translateFile(f, {
        onStatus: m => setImgStatus(m),
        onProgress: p => setImgPct(Math.round(p * 100))
      });
      setImgRows(r.rows || []);
      setImgItems(r.items || []);
      setImgSrc(r.image || null);
      setOverlay(r.overlay || null);
      setImgStatus('');
      const n = (r.rows || []).filter(x => x.dst).length;
      dlog('imgtrans.ok', { mode: r.mode, rows: (r.rows || []).length, translated: n });
      toast(n ? '图片翻译完成：' + n + ' 处' : '没识别到可翻译的文字');
    } catch (err) {
      setImgStatus('');
      dlog('imgtrans.fail', String(err && err.message || err));
      toast(err.message || '图片翻译失败');
    } finally {
      setImgBusy(false); setImgPct(0);
    }
  }

  const [sheet, setSheet] = useState(null);
  const [pgroup, setPgroup] = useState('meet');
  const [big, setBig] = useState(false);

  useEffect(() => { setUsage(getUsage()); }, [out, busy]);

  const srcRef = useRef('');
  srcRef.current = src;
  const taRef = useRef(null);
  function useKeyboardMic() {
    const el = taRef.current;
    if (!el) return;
    el.focus();
    try { const n = el.value.length; el.setSelectionRange(n, n); } catch (e) {}
    toast('点键盘右下角的 🎤 说话，说完点键盘上的「完成」');
  }
  const runIdRef = useRef(0);

  const dict = useDictation({
    lang: from === 'en' ? 'en-US' : 'zh-CN',
    onFinal: t => {
      const prev = srcRef.current.trim();
      const sep = !prev ? '' : (/[A-Za-z0-9]$/.test(prev) ? ' ' : '');
      const next = prev ? prev + sep + t : t;
      setSrc(next);
      if (getSettings().autoVoice !== false) run(next);
    }
  });

  async function run(given) {
    const s = (given != null ? String(given) : src).trim();
    if (!s) { toast('请先输入要翻译的内容'); return; }
    const myId = ++runIdRef.current;
    setBusy(true); setErr(''); setStatus(''); setOffline(null); setOut('');
    const dir = from === 'auto' ? detectLang(s) : from;
    try {
      const r = await translateText(s, dir, to, {
        onProgress: (p, total) => { if (total > 1) setStatus('分段翻译中 ' + Math.min(total, Math.round(p * total) + 1) + '/' + total); }
      });
      if (myId !== runIdRef.current) return;
      setOut(r.text);
      const h = [{ id: Date.now().toString(36), src: s, dst: r.text, from: dir, to, ts: Date.now() }, ...history].slice(0, 30);
      setHistory(h); save(KEYS.history, h);
    } catch (e) {
      if (e.name === 'QuotaError') {
        setErr('今日在线翻译额度已用完（免费接口每天有限额）。下方是离线术语对照，明天会自动恢复。');
      } else {
        setErr(e.message || '翻译失败');
      }
      if (myId !== runIdRef.current) return;
      const off = offlineTranslate(s, dir === 'en' ? 'en' : 'zh-CN');
      if (off && off.text !== s) setOffline(off);
    } finally {
      if (myId === runIdRef.current) { setBusy(false); setStatus(''); }
    }
  }

  function swap() {
    setFrom(to); setTo(from);
    setSrc(out); setOut(src);
    setErr(''); setOffline(null);
  }

  async function doCopy(t) {
    const ok = await copyText(t);
    toast(ok ? '已复制' : '复制失败，请长按选择文字');
  }

  function addFav() {
    if (!out) return;
    const item = { id: Date.now().toString(36), src, dst: out, from, to, ts: Date.now() };
    const f = [item, ...favs];
    setFavs(f); save(KEYS.favs, f);
    toast('已收藏');
  }

  const phrases = (PHRASE_GROUPS.find(g => g.id === pgroup) || PHRASE_GROUPS[0]).items;

  return (
    <div>
      <div className="row between" style={{ marginTop: 4 }}>
        <div>
          <div className="h1" style={{ fontSize: 22 }}>翻译</div>
          <div className="sub" style={{ marginBottom: 0 }}>会议、现场、邮件都能用</div>
        </div>
        <button className="btn sm plain" onClick={() => setSheet('settings')}>⚙︎</button>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="grow">
            <span className="label">从</span>
            <select className="select" value={from} onChange={e => setFrom(e.target.value)}>
              <option value="auto">自动识别</option>
              {LANGS.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
          </div>
          <button className="btn sm ghost" style={{ marginBottom: 2 }} onClick={swap} aria-label="交换">⇄</button>
          <div className="grow">
            <span className="label">到</span>
            <select className="select" value={to} onChange={e => setTo(e.target.value)}>
              {LANGS.filter(l => l.code !== 'zh-CN' || true).map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
          </div>
        </div>
        <div className="chips" style={{ marginTop: 10 }}>
          {QUICK.map(q => (
            <button key={q.label} className={'chip' + (from === q.from && to === q.to ? ' on' : '')}
              onClick={() => { setFrom(q.from); setTo(q.to); }}>{q.label}</button>
          ))}
        </div>
      </div>

      {/* 图片 / PDF 翻译：放进来直接出中文 */}
      <div className="card" style={{ marginTop: 12, borderColor: 'var(--accent)' }}>
        <div className="row between">
          <div>
            <strong style={{ fontSize: 15 }}>🖼 图片 / PDF 翻译</strong>
            <div className="small muted" style={{ marginTop: 2 }}>放一张图或 PDF，直接出中文（并叠在原图上）</div>
          </div>
          <span className="tag ok">不出手机</span>
        </div>
        <input ref={imgInputRef} type="file" accept="image/*,application/pdf" style={{ display: 'none' }} onChange={onImgPick} />
        <div className="row wrap" style={{ marginTop: 12 }}>
          <button className="btn primary grow" onClick={() => imgInputRef.current && imgInputRef.current.click()} disabled={imgBusy}>
            {imgBusy ? <><span className="spin" /> {imgStatus || '处理中'}</> : '📷 拍照 / 选图 / 导入 PDF'}
          </button>
        </div>
        {imgBusy && imgPct > 0 && <div className="progress" style={{ marginTop: 10 }}><i style={{ width: imgPct + '%' }} /></div>}

        {overlay && (
          <div style={{ marginTop: 12 }}>
            <div className="small muted" style={{ marginBottom: 6 }}>译文图（中文已叠在原位置）</div>
            <img src={overlay} alt="译文图" style={{ width: '100%', borderRadius: 8, border: '1px solid var(--line)' }} />
            <div className="row wrap" style={{ marginTop: 8 }}>
              <a className="btn sm ghost" href={overlay} download="translated.jpg">保存译文图</a>
            </div>
          </div>
        )}

        {imgRows.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <div className="small muted" style={{ marginBottom: 6 }}>双语对照（{imgRows.filter(r => r.dst).length}/{imgRows.length}）</div>
            {imgRows.map((r, i) => (
              <div key={i} style={{ padding: '7px 0', borderBottom: i < imgRows.length - 1 ? '0.5px solid var(--line)' : 'none' }}>
                <div className="mono small" style={{ color: 'var(--muted)', wordBreak: 'break-word' }}>{r.src}</div>
                <div className="small" style={{ marginTop: 2 }}>{r.dst || (r.state === 'quota' ? '（额度用完）' : '—')}</div>
              </div>
            ))}
            <div className="row wrap" style={{ marginTop: 10 }}>
              <button className="btn sm ghost" onClick={() => copyText(imgRows.map(r => r.src + '\n→ ' + r.dst).join('\n\n')).then(ok => toast(ok ? '已复制双语' : '复制失败'))}>复制双语</button>
              {imgRows.some(r => !r.dst) && (
                <button className="btn sm primary" onClick={retryMissing} disabled={imgBusy && true}>
                  继续翻译没翻的 {imgRows.filter(r => !r.dst).length} 行
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <textarea ref={taRef} className="textarea" rows={5}
        placeholder="输入中文或外文…&#10;也可以点下面的「键盘话筒」，用键盘上的 🎤 说话"
        value={src} onChange={e => setSrc(e.target.value)} />
      {dict.listening && <div className="interim">🎤 正在听（{from === 'en' ? 'English' : '中文'}）{dict.interim ? '：' + dict.interim : '…'}</div>}
      {dict.error && (
        <div className="card tight" style={{ marginTop: 8, borderColor: 'var(--warn)' }}>
          <div className="small" style={{ color: 'var(--warn)', lineHeight: 1.6 }}>{dict.error}</div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn sm primary" onClick={useKeyboardMic}>⌨️ 用键盘话筒</button>
            <button className="btn sm plain" onClick={() => { dict.stop(); dict.start(); }}>再试一次录音</button>
          </div>
        </div>
      )}
      <div className="row between" style={{ margin: '8px 2px' }}>
        <span className="small muted">{src.trim().length} 字 · 今日已用 {usage.chars} 字</span>
        <div className="row">
          {dict.supported && <MicButton active={dict.listening} onClick={() => dict.listening ? dict.stop() : dict.start()} text="语音" />}
          <button className="btn sm ghost" onClick={useKeyboardMic}>⌨️</button>
          {src && <button className="btn sm plain" onClick={() => { setSrc(''); setOut(''); setErr(''); setOffline(null); }}>清空</button>}
          <button className="btn primary sm" onClick={() => run()} disabled={busy || !src.trim()}>
            {busy ? <><span className="spin" /> 翻译中</> : '翻译'}
          </button>
        </div>
      </div>
      {status && <div className="small muted" style={{ marginBottom: 8 }}>{status}</div>}
      {err && <div className="card tight" style={{ borderColor: 'var(--warn)' }}><div className="small" style={{ color: 'var(--warn)' }}>{err}</div></div>}

      {(out || offline) && (
        <div className="result" style={{ marginBottom: 12 }}>
          {out && <>
            <div className="out">{out}</div>
            <div className="row wrap" style={{ marginTop: 12 }}>
              <button className="btn sm" onClick={() => doCopy(out)}>复制</button>
              <button className="btn sm primary" onClick={() => setBig(true)}>大字给对方看</button>
              <button className="btn sm ghost" onClick={() => { if (!speak(out, to)) toast('系统语音不可用'); }}>🔊 朗读</button>
              <button className="btn sm ghost" onClick={addFav}>☆ 收藏</button>
              {navigator.share && <button className="btn sm ghost" onClick={() => shareText(out)}>分享</button>}
            </div>
          </>}
          {!out && offline && <>
            <div className="small muted" style={{ marginBottom: 6 }}>离线术语对照（拆词直译，仅供参考）</div>
            <div className="out" style={{ fontSize: 15 }}>{offline.text}</div>
            {offline.hits.length > 0 && <div style={{ marginTop: 10 }}>{offline.hits.map(h => <span className="tag" key={h.e}>{h.z} = {h.e}</span>)}</div>}
            <button className="btn sm" style={{ marginTop: 10 }} onClick={() => doCopy(offline.text)}>复制</button>
          </>}
        </div>
      )}

      <div className="section-title">常用句 · 点一下填入</div>
      <div className="chips" style={{ marginBottom: 6 }}>
        {PHRASE_GROUPS.map(g => (
          <button key={g.id} className={'chip' + (pgroup === g.id ? ' on' : '')} onClick={() => setPgroup(g.id)}>{g.label}</button>
        ))}
      </div>
      <div className="stack" style={{ marginBottom: 6 }}>
        {phrases.map((p, i) => {
          const useZh = from !== 'en';
          const text = useZh ? p.zh : p.en;
          return (
            <button key={i} className="list-item" style={{ textAlign: 'left', width: '100%', font: 'inherit', color: 'inherit' }}
              onClick={() => { setSrc(text); setOut(''); setErr(''); }}>
              <div className="grow">
                <div className="li-t" style={{ fontWeight: 500, fontSize: 14 }}>{useZh ? p.zh : p.en}</div>
                <div className="li-d">{useZh ? p.en : p.zh}</div>
              </div>
            </button>
          );
        })}
      </div>

      {favs.length > 0 && <>
        <div className="section-title">收藏</div>
        {favs.map(f => (
          <div className="card tight" key={f.id} style={{ marginBottom: 8 }}>
            <div className="small muted" style={{ marginBottom: 4 }}>{langShort(f.from)} → {langShort(f.to)}</div>
            <div className="small">{f.src}</div>
            <div style={{ marginTop: 4 }}>{f.dst}</div>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn sm" onClick={() => doCopy(f.dst)}>复制</button>
              <button className="btn sm plain" onClick={() => { setSrc(f.src); setOut(f.dst); setFrom(f.from); setTo(f.to); }}>载入</button>
              <button className="btn sm plain" onClick={() => { const n = favs.filter(x => x.id !== f.id); setFavs(n); save(KEYS.favs, n); }}>删除</button>
            </div>
          </div>
        ))}
      </>}

      {history.length > 0 && <>
        <div className="row between" style={{ marginTop: 18 }}>
          <div className="section-title" style={{ margin: 0 }}>最近翻译</div>
          <button className="btn sm plain" onClick={() => { setHistory([]); save(KEYS.history, []); }}>清空</button>
        </div>
        {history.slice(0, 12).map(h => (
          <div className="list-item" key={h.id} onClick={() => { setSrc(h.src); setOut(h.dst); setFrom(h.from); setTo(h.to); }}>
            <div className="grow">
              <div className="small" style={{ color: 'var(--muted)' }}>{langShort(h.from)} → {langShort(h.to)}</div>
              <div style={{ marginTop: 2 }}>{h.src.length > 60 ? h.src.slice(0, 60) + '…' : h.src}</div>
              <div className="li-d">{h.dst.length > 70 ? h.dst.slice(0, 70) + '…' : h.dst}</div>
            </div>
          </div>
        ))}
      </>}

      {sheet === 'settings' && <SettingsSheet onClose={() => setSheet(null)} toast={toast} />}

      {big && (
        <div className="bigshow" onClick={() => setBig(false)}>
          <div className="bigtext">{out}</div>
          <div className="bigfoot">轻点任意处关闭</div>
        </div>
      )}
    </div>
  );
}

function SettingsSheet({ onClose, toast }) {
  const [s, setS] = useState(getSettings());
  const [usage] = useState(getUsage());
  function saveSettings() {
    setSettings({ email: s.email.trim(), autoVoice: s.autoVoice !== false });
    toast('已保存');
    onClose();
  }
  return (
    <div className="sheet-scrim" onClick={onClose}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <h3>设置</h3>
        <div className="label">翻译服务邮箱（可选，填了每天额度更高）</div>
        <input className="input" type="email" inputMode="email" placeholder="you@example.com"
          value={s.email} onChange={e => setS({ ...s, email: e.target.value })} />
        <div className="hint" style={{ marginTop: 8 }}>
          在线翻译由 MyMemory 免费接口提供，单日有字符限额；填写邮箱可把额度从约 5000 字提高到约 50000 字。文字会发送到该服务，图纸照片只在手机本地识别。
        </div>
        <div className="divider" />
        <label className="row between" style={{ alignItems: 'center' }}>
          <span className="small">语音说完自动翻译</span>
          <input type="checkbox" checked={s.autoVoice !== false} style={{ width: 22, height: 22 }}
            onChange={e => setS({ ...s, autoVoice: e.target.checked })} />
        </label>
        <div className="hint" style={{ marginTop: 6 }}>
          语音识别由手机系统的语音服务完成（不经过本 app 的翻译服务），说完的文字会照常发送给翻译接口。
        </div>
        <div className="divider" />
        <div className="row between">
          <span className="small muted">今日已翻译</span>
          <span className="small">{usage.chars} 字 / {usage.calls} 次请求</span>
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn primary grow" onClick={saveSettings}>保存</button>
        </div>
        <button className="btn block plain" style={{ marginTop: 10 }}
          onClick={() => { clearCache(); toast('翻译缓存已清空'); }}>清空翻译缓存</button>
        <div className="hint" style={{ marginTop: 10 }}>
          遇到额度用完：明天恢复；或先看「术语」页的离线词库，那里不联网也能查。
        </div>
      </div>
    </div>
  );
}
