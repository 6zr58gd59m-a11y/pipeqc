import { useEffect, useRef, useState } from 'react';
import { SiteRecorder, fmtTime, marksToText } from '../lib/recorder.js';
import { copyText } from '../lib/store.js';
import { denoiseBlob } from '../lib/denoise.js';
import { dlog } from '../lib/diag.js';

const TAGS = ['问题', '整改', '材料', '进度', '船东/船检', '焊口', '其他'];

export default function Site({ toast }) {
  const recRef = useRef(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [marks, setMarks] = useState([]);
  const [level, setLevel] = useState(0);
  const [result, setResult] = useState(null);
  const [tag, setTag] = useState('问题');
  const [dnBusy, setDnBusy] = useState(false);
  const [dnStatus, setDnStatus] = useState('');
  const [dnPct, setDnPct] = useState(0);
  const [clean, setClean] = useState(null);
  const blobRef = useRef(null);
  const meterRef = useRef(null);
  const rafRef = useRef(0);

  // 电平表：确认麦克风真的收到声（现场最怕"以为在录其实没声音"）
  async function startMeter(stream) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const ac = new AC();
      const src = ac.createMediaStreamSource(stream);
      const an = ac.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.frequencyBinCount);
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = Math.abs(buf[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        setLevel(peak);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
      meterRef.current = ac;
    } catch (e) { /* 电平表失败不影响录音 */ }
  }

  function stopMeter() {
    cancelAnimationFrame(rafRef.current);
    if (meterRef.current) { try { meterRef.current.close(); } catch (e) {} meterRef.current = null; }
    setLevel(0);
  }

  async function start() {
    try {
      const r = new SiteRecorder();
      await r.start(s => setElapsed(s));
      recRef.current = r;
      setRecording(true); setMarks([]); setResult(null); setElapsed(0);
      if (r.stream) startMeter(r.stream);
      toast('开始录音（保持屏幕常亮）');
    } catch (e) {
      toast(e.message || '无法开始录音');
    }
  }

  function mark() {
    const r = recRef.current;
    if (!r) return;
    const m = r.mark('', tag);
    setMarks(r.marks.slice());
    toast('已打点 ' + fmtTime(m.t) + ' · ' + tag);
  }

  async function stop() {
    const r = recRef.current;
    if (!r) return;
    stopMeter();
    const res = await r.stop();
    recRef.current = null;
    setRecording(false);
    if (res && res.blob) {
      const ext = /mp4|aac/.test(res.type) ? 'm4a' : 'webm';
      const name = '现场录音-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '') + '.' + ext;
      blobRef.current = res.blob;
      setClean(null);
      setResult({ url: URL.createObjectURL(res.blob), name, size: res.blob.size, duration: res.duration });
      toast('录音完成 ' + fmtTime(res.duration));
    }
  }

  function discard() {
    try { if (result && result.url) URL.revokeObjectURL(result.url); } catch (e) {}
    try { if (clean && clean.url) URL.revokeObjectURL(clean.url); } catch (e) {}
    blobRef.current = null;
    setResult(null); setClean(null); setMarks([]); setElapsed(0);
    dlog('site.discard', '已删除本次录音');
    toast('已删除');
  }

  async function denoise() {
    if (!blobRef.current) return;
    setDnBusy(true); setDnStatus('准备…'); setDnPct(2);
    try {
      const r = await denoiseBlob(blobRef.current, {
        onStatus: m => setDnStatus(m),
        onProgress: p => setDnPct(Math.round(p * 100))
      });
      setClean(r);
      dlog('denoise.ok', { before: r.before.toFixed(4), after: r.after.toFixed(4), gain: r.gain.toFixed(2) });
      toast('降噪完成，可以对比试听');
    } catch (e) {
      dlog('denoise.fail', String(e && e.message || e));
      toast(e.message || '降噪失败');
    } finally {
      setDnBusy(false); setDnStatus(''); setDnPct(0);
    }
  }

  useEffect(() => () => { stopMeter(); if (recRef.current) recRef.current.cancel(); }, []);

  return (
    <div className="screen">
      <div className="screen-head">
        <h1>现场录音</h1>
        <div className="sub muted">嘈杂环境用 · 录音 + 打点，音频不出手机</div>
      </div>

      <div className="card" style={{ marginTop: 12, textAlign: 'center', borderColor: recording ? 'var(--danger)' : 'var(--line)' }}>
        <div style={{ fontSize: 44, fontWeight: 700, fontVariantNumeric: 'tabular-nums', letterSpacing: 1 }}>
          {fmtTime(elapsed)}
        </div>

        {recording && (
          <>
            <div style={{ height: 10, background: 'var(--line)', borderRadius: 5, marginTop: 12, overflow: 'hidden' }}>
              <div style={{ width: Math.min(100, Math.round(level * 160)) + '%', height: '100%', background: level > 0.6 ? 'var(--danger)' : 'var(--accent)', transition: 'width .08s' }} />
            </div>
            <div className="small muted" style={{ marginTop: 6 }}>
              {level < 0.02 ? '几乎没声音——靠近一点或检查麦克风' : level > 0.85 ? '声音过大，可能爆音' : '音量正常'}
            </div>
          </>
        )}

        <div style={{ marginTop: 16 }}>
          {!recording
            ? <button className="btn primary" style={{ width: '100%', height: 56, fontSize: 17 }} onClick={start}>● 开始录音</button>
            : <button className="btn danger" style={{ width: '100%', height: 56, fontSize: 17 }} onClick={stop}>■ 停止并保存</button>}
        </div>
      </div>

      {recording && (
        <div className="card" style={{ marginTop: 12 }}>
          <div className="small muted" style={{ marginBottom: 8 }}>点一下标签 = 在当前位置打点</div>
          <div className="chips">
            {TAGS.map(t => (
              <button key={t} className={'chip' + (tag === t ? ' on' : '')} onClick={() => { setTag(t); mark(); }}>{t}</button>
            ))}
          </div>
          {marks.length > 0 && (
            <div style={{ marginTop: 10 }}>
              {marks.map((m, i) => (
                <div key={i} className="row" style={{ padding: '4px 0' }}>
                  <span className="mono small" style={{ color: 'var(--accent)' }}>{fmtTime(m.t)}</span>
                  <span className="small" style={{ marginLeft: 8 }}>{m.tag}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {result && (
        <div className="card" style={{ marginTop: 12 }}>
          <div className="row between">
            <div>
              <strong>录音已保存</strong>
              <div className="small muted" style={{ marginTop: 2 }}>
                {fmtTime(result.duration)} · {(result.size / 1048576).toFixed(1)}MB
              </div>
            </div>
            <div className="row">
              <a className="btn sm primary" href={result.url} download={result.name}>存到文件</a>
              <button className="btn sm danger" style={{ marginLeft: 8 }} onClick={discard}>删除</button>
            </div>
          </div>
          <div className="small muted" style={{ marginTop: 12 }}>原始录音（保留，便于对比）</div>
          <audio controls src={result.url} style={{ width: '100%', marginTop: 6 }} />

          <div className="row wrap" style={{ marginTop: 10 }}>
            <button className="btn sm primary" onClick={denoise} disabled={dnBusy}>
              {dnBusy ? <><span className="spin" /> {dnStatus || '降噪中'}</> : '🧠 神经网络降噪'}
            </button>
          </div>
          {dnBusy && dnPct > 0 && <div className="progress" style={{ marginTop: 8 }}><i style={{ width: dnPct + '%' }} /></div>}

          {clean && (
            <div style={{ marginTop: 12 }}>
              <div className="small muted">降噪后（RNNoise + 高通 + 响度归一）</div>
              <audio controls src={clean.url} style={{ width: '100%', marginTop: 6 }} />
              <div className="row wrap" style={{ marginTop: 8 }}>
                <a className="btn sm primary" href={clean.url} download={(result.name || 'record').replace(/\.\w+$/, '') + '-降噪.wav'}>存降噪版</a>
                <span className="small muted" style={{ alignSelf: 'center' }}>
                  增益 {clean.gain.toFixed(1)}× · 底噪 {(clean.before * 100).toFixed(1)}% → {(clean.after * 100).toFixed(1)}%
                </span>
              </div>
            </div>
          )}

          <div className="hint" style={{ marginTop: 10 }}>
            降噪在手机本地完成（模型 4.7MB，首次要下载），音频不上传。要转文字稿，把降噪版发给我。
          </div>
          <div className="row wrap" style={{ marginTop: 10 }}>
            {marks.length > 0 && (
              <button className="btn sm ghost"
                onClick={() => copyText(marksToText(marks, '现场记录')).then(ok => toast(ok ? '打点清单已复制' : '复制失败'))}>
                复制打点清单
              </button>
            )}
            <button className="btn sm plain" onClick={discard}>删除这段录音</button>
          </div>
        </div>
      )}

      <div className="card" style={{ marginTop: 12 }}>
        <div className="row between" style={{ alignItems: 'center' }}>
          <div>
            <strong style={{ fontSize: 15 }}>遇到问题？</strong>
            <div className="small muted" style={{ marginTop: 2 }}>导出诊断日志，发给阿默就能定位</div>
          </div>
          <button className="btn sm ghost" onClick={() => { location.href = location.pathname + '?diag=1'; }}>诊断日志</button>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <strong style={{ fontSize: 15 }}>现场使用的三条硬提醒</strong>
        <div className="small" style={{ marginTop: 8, lineHeight: 1.8 }}>
          1. <strong>不要锁屏、不要切到别的 App</strong>——iOS 会让网页录音直接中断（系统限制，绕不过）。<br />
          2. 手机放在<strong>离嘴 30cm 以内</strong>，或外接领夹麦，噪声下这比任何软件都管用。<br />
          3. AirPods 轻点两下的手势<strong>只能唤醒 Siri</strong>，网页拿不到这个事件；但可以让 Siri 打开「语音备忘录」录音，AirPods 的麦离嘴更近，录出来反而更干净。
        </div>
      </div>
    </div>
  );
}
