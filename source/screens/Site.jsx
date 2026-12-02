import { useEffect, useRef, useState } from 'react';
import { SiteRecorder, fmtTime, marksToText, discardPersisted } from '../lib/recorder.js';
import { copyText } from '../lib/store.js';
import { denoiseBlob, denoisePlan } from '../lib/denoise.js';
import { dlog } from '../lib/diag.js';
import { pendingSessions, loadSession, dropSession, sweepOld } from '../lib/recstore.js';

const TAGS = ['问题', '整改', '材料', '进度', '船东/船检', '焊口', '其他'];
const SILENT_WARN_MS = 20000;

export default function Site({ toast }) {
  const recRef = useRef(null);
  const stopRef = useRef(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [marks, setMarks] = useState([]);
  const [level, setLevel] = useState(0);
  const [pieces, setPieces] = useState(0);
  const [silentFor, setSilentFor] = useState(0);
  const [micDead, setMicDead] = useState('');
  const [result, setResult] = useState(null);
  const [tag, setTag] = useState('问题');
  const [dnBusy, setDnBusy] = useState(false);
  const [dnStatus, setDnStatus] = useState('');
  const [dnPct, setDnPct] = useState(0);
  const [dnChunkLine, setDnChunkLine] = useState('');
  const [dnWarn, setDnWarn] = useState('');
  const [clean, setClean] = useState(null);
  const [pending, setPending] = useState(null);
  const [importing, setImporting] = useState(false);
  const blobRef = useRef(null);
  const audioInputRef = useRef(null);
  const meterRef = useRef(null);
  const rafRef = useRef(0);
  const silentSince = useRef(0);
  const sidRef = useRef('');

  // 电平表：确认麦克风真的收到声。同时当无声看门狗用。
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
        if (peak < 0.01) {
          if (!silentSince.current) silentSince.current = Date.now();
          setSilentFor(Math.round((Date.now() - silentSince.current) / 1000));
        } else {
          silentSince.current = 0;
          setSilentFor(0);
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
      meterRef.current = ac;
    } catch (e) { /* 电平表失败不影响录音 */ }
  }

  function stopMeter() {
    cancelAnimationFrame(rafRef.current);
    if (meterRef.current) { try { meterRef.current.close(); } catch (e) {} meterRef.current = null; }
    silentSince.current = 0;
    setLevel(0); setSilentFor(0);
  }

  // 打开就查：有没有上次没导出成文件的录音躺在盘上
  useEffect(() => {
    let alive = true;
    (async () => {
      await sweepOld();
      const list = await pendingSessions();
      if (!alive) return;
      if (list.length) {
        const top = list[0];
        const dur = top.endedAt && top.startedAt ? (top.endedAt - top.startedAt) / 1000 : 0;
        setPending({ sid: top.sid, bytes: top.bytes, duration: dur, startedAt: top.startedAt, state: top.state });
        dlog('site.pending', { sid: top.sid, bytes: top.bytes, state: top.state });
      }
    })();
    return () => { alive = false; };
  }, []);

  async function start() {
    try {
      const r = new SiteRecorder();
      await r.start(
        s => {
          setElapsed(s);
          setPieces(r.seq);
        },
        reason => onDead(reason)
      );
      recRef.current = r;
      sidRef.current = r.sid;
      setRecording(true); setMarks([]); setResult(null); setClean(null); setElapsed(0); setDnWarn('');
      setMicDead(''); setPieces(0);
      if (r.stream) startMeter(r.stream);
      dlog('site.start', { sid: r.sid, mime: r.mime });
      toast('开始录音（已开启逐片备份）');
    } catch (e) {
      dlog('site.start.fail', String(e && e.message || e));
      toast(e.message || '无法开始录音');
    }
  }

  // 麦克风被系统掐断：立刻收摊，把已有分片拼成文件，别让用户的录音烂在内存里
  function onDead(reason) {
    dlog('site.dead', reason);
    setMicDead(reason);
    toast(reason + ' · 已自动停止并保存');
    if (stopRef.current) stopRef.current();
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
    let res = null;
    try {
      res = await r.stop();
    } catch (e) {
      dlog('site.stop.fail', String(e && e.message || e));
      toast('停止时出错：' + (e && e.message || e));
    }
    recRef.current = null;
    setRecording(false);
    if (res && res.blob) {
      const ext = /mp4|aac/.test(res.type) ? 'm4a' : 'webm';
      const name = '现场录音-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '') + '.' + ext;
      blobRef.current = res.blob;
      sidRef.current = res.sid || sidRef.current;
      setClean(null); setDnWarn('');
      setResult({
        url: URL.createObjectURL(res.blob),
        name,
        size: res.blob.size,
        duration: res.duration,
        partial: res.partial,
        note: res.note
      });
      dlog('site.stop.ok', { size: res.blob.size, dur: Math.round(res.duration), partial: !!res.partial });
      toast(res.partial ? '录音已保住（' + fmtTime(res.duration) + '，可能不完整）' : '录音完成 ' + fmtTime(res.duration));
    } else {
      dlog('site.stop.empty', '没有分片');
      toast('这段没有拿到音频数据');
    }
  }
  stopRef.current = stop;

  // 恢复盘上的残留录音
  async function recover() {
    if (!pending) return;
    const s = await loadSession(pending.sid);
    if (!s) { toast('盘上数据已损坏'); return; }
    const ext = /mp4|aac/.test(s.type) ? 'm4a' : 'webm';
    const when = new Date(s.meta && s.meta.startedAt || Date.now()).toISOString().slice(0, 16).replace(/[:T]/g, '');
    blobRef.current = s.blob;
    sidRef.current = pending.sid;
    setClean(null); setDnWarn('');
    setResult({
      url: URL.createObjectURL(s.blob),
      name: '现场录音-' + when + '-' + ext + '.' + ext,
      size: s.blob.size,
      duration: s.duration,
      recovered: true
    });
    setMarks(s.marks || []);
    setPending(null);
    dlog('site.recover.ok', { sid: pending.sid, size: s.blob.size });
    toast('已恢复 ' + fmtTime(s.duration));
  }

  async function forgetPending() {
    if (!pending) return;
    await dropSession(pending.sid);
    setPending(null);
    toast('已丢弃这段残留');
  }

  // 存到文件：iOS 上 <a download> 在 WebView 里经常没反应，优先走分享面板
  async function saveToFiles() {
    if (!blobRef.current || !result) return;
    const file = new File([blobRef.current], result.name, { type: blobRef.current.type || 'audio/mp4' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: '现场录音' });
        toast('已打开分享面板，选「存储到文件」');
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      dlog('site.share.fail', String(e && e.message || e));
    }
    try {
      const a = document.createElement('a');
      a.href = result.url;
      a.download = result.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast('已尝试下载；没反应就点播放器右上角共享');
    } catch (e) {
      toast('保存失败，长按播放器试试');
    }
  }

  // 存降噪版：同样优先走分享面板（<a download> 在 iOS WebView 里经常没反应）
  async function saveClean() {
    if (!clean || !clean.blob) return;
    const name = ((result && result.name) || 'record').replace(/\.\w+$/, '') + '-降噪.wav';
    const file = new File([clean.blob], name, { type: 'audio/wav' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: '降噪版录音' });
        toast('已打开分享面板，选「存储到文件」');
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      dlog('site.shareclean.fail', String(e && e.message || e));
    }
    try {
      const a = document.createElement('a');
      a.href = clean.url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast('已尝试下载；没反应就长按播放器');
    } catch (e) {
      toast('保存失败，长按播放器试试');
    }
  }

  function discard() {
    try { if (result && result.url) URL.revokeObjectURL(result.url); } catch (e) {}
    try { if (clean && clean.url) URL.revokeObjectURL(clean.url); } catch (e) {}
    blobRef.current = null;
    const sid = sidRef.current;
    if (sid) { dropSession(sid); sidRef.current = ''; }
    setResult(null); setClean(null); setMarks([]); setElapsed(0); setMicDead(''); setDnWarn('');
    dlog('site.discard', '已删除本次录音');
    toast('已删除');
  }

  // 降噪：长录音在内部自动切片、逐片处理，再自动拼成一条，用户不用自己拆
  async function denoise() {
    if (!blobRef.current) return;
    const durSec = (result && result.duration) || 0;
    const plan = denoisePlan(durSec);
    setDnBusy(true); setDnStatus('准备…'); setDnPct(2); setDnWarn('');
    setDnChunkLine(durSec > plan.chunkSec
      ? '共 ' + plan.chunks + ' 段（每段 ' + plan.chunkSec + ' 秒，自动切/自动拼）'
      : '');
    try {
      const r = await denoiseBlob(blobRef.current, {
        onStatus: m => setDnStatus(m),
        onProgress: p => setDnPct(Math.round(p * 100)),
        onChunk: c => setDnChunkLine(
          '第 ' + c.index + '/' + c.total + ' 段 · 已处理 ' + fmtTime(c.doneSec) + ' / ' + fmtTime(Math.round(durSec))
        ),
        // 把原文件真实时长传进去，降噪后拿解码结果跟它对账：
        // 长录音在 iOS 上可能只解出前几分钟，不报出来用户会以为整段都降过了
        expectedSec: durSec
      });
      setClean(r);
      dlog('denoise.ok', {
        before: r.before.toFixed(4), after: r.after.toFixed(4),
        gain: r.gain.toFixed(2), chunks: r.chunks, voiced: r.voiced.toFixed(2),
        mix: r.mix.toFixed(2), mixStart: r.mixStart.toFixed(2), snrPct: Number.isFinite(r.snrPct) ? r.snrPct.toFixed(1) : null,
        wetKept: r.wetKept.toFixed(2), crushed: r.crushed, latency: r.latencySamples,
        decodedSec: Math.round(r.decodedSec), expectedSec: Math.round(r.expectedSec), truncated: r.truncated
      });
      if (r.truncated) {
        const msg = '只解出前 ' + fmtTime(Math.round(r.decodedSec)) + '，原录音共 '
          + fmtTime(Math.round(r.expectedSec)) + '（手机内存不够，长录音整段解码会被截断）'
          + '——这段先别用，把这支录音切成几段再分开导入。';
        setDnWarn(msg);
        toast('降噪只完成前 ' + fmtTime(Math.round(r.decodedSec)) + '，看下面的提示');
      } else {
        toast(r.chunks > 1
          ? '降噪完成 · ' + r.chunks + ' 段已自动拼好，可以试听'
          : '降噪完成，可以对比试听');
      }
    } catch (e) {
      dlog('denoise.fail', String(e && e.message || e));
      toast(e.message || '降噪失败');
    } finally {
      setDnBusy(false); setDnStatus(''); setDnPct(0); setDnChunkLine('');
    }
  }

  // 读音频时长：只读元数据，不解码整段（24 分钟的 m4a 也很快）
  function probeDuration(url) {
    return new Promise(res => {
      let done = false;
      const fin = v => { if (!done) { done = true; res(v); } };
      try {
        const a = document.createElement('audio');
        a.preload = 'metadata';
        a.onloadedmetadata = () => fin(isFinite(a.duration) ? a.duration : 0);
        a.onerror = () => fin(0);
        setTimeout(() => fin(0), 8000);
        a.src = url;
      } catch (e) { fin(0); }
    });
  }

  // 从「文件」导入：语音备忘录／录音笔／微信转存过来的音频都走这里
  async function onPickAudio(e) {
    const files = Array.from((e.target && e.target.files) || []);
    if (e.target) e.target.value = '';
    if (!files.length) return;
    const file = files[0];
    if (files.length > 1) toast('一次处理一个，先导入第一个');
    setImporting(true);
    try {
      if (result && result.url) { try { URL.revokeObjectURL(result.url); } catch (err) {} }
      if (clean && clean.url) { try { URL.revokeObjectURL(clean.url); } catch (err) {} }
      const url = URL.createObjectURL(file);
      const dur = await probeDuration(url);
      blobRef.current = file;
      sidRef.current = '';
      setClean(null); setMarks([]); setElapsed(0); setMicDead(''); setDnWarn('');
      setResult({
        url,
        name: file.name || ('导入录音-' + Date.now() + '.m4a'),
        size: file.size,
        duration: dur,
        imported: true
      });
      dlog('site.pickfile', { name: file.name, size: file.size, dur: Math.round(dur) });
      toast('已导入 ' + fmtTime(dur) + ' · 可以降噪或存到文件');
    } catch (err) {
      dlog('site.pickfile.fail', String(err && err.message || err));
      toast('导入失败：' + (err && err.message || err));
    } finally {
      setImporting(false);
    }
  }

  useEffect(() => () => { stopMeter(); if (recRef.current) recRef.current.cancel(); }, []);

  return (
    <div className="screen">
      <div className="screen-head">
        <h1>现场录音</h1>
        <div className="sub muted">嘈杂环境用 · 录音 + 打点，音频不出手机</div>
        <div className="small muted" style={{ marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
          版本 <strong>2026-12-02D</strong> · 长录音自动分片降噪 · 延迟对齐干湿混合
        </div>
      </div>

      {pending && (
        <div className="card" style={{ marginTop: 12, borderColor: 'var(--accent)' }}>
          <strong style={{ fontSize: 15 }}>发现一段没有导出的录音</strong>
          <div className="small muted" style={{ marginTop: 4 }}>
            {pending.duration > 0 ? fmtTime(pending.duration) + ' · ' : ''}
            {(pending.bytes / 1048576).toFixed(1)}MB · 已存在手机本地，可以救回来
          </div>
          <div className="row wrap" style={{ marginTop: 10 }}>
            <button className="btn sm primary" onClick={recover}>恢复成文件</button>
            <button className="btn sm ghost" style={{ marginLeft: 8 }} onClick={forgetPending}>丢弃</button>
          </div>
        </div>
      )}

      <div className="card" style={{ marginTop: 12, textAlign: 'center', borderColor: recording ? 'var(--danger)' : 'var(--line)' }}>
        <div style={{ fontSize: 44, fontWeight: 700, fontVariantNumeric: 'tabular-nums', letterSpacing: 1 }}>
          {fmtTime(elapsed)}
        </div>

        {recording && (
          <>
            <div style={{ height: 10, background: 'var(--line)', borderRadius: 5, marginTop: 12, overflow: 'hidden' }}>
              <div style={{ width: Math.min(100, Math.round(level * 160)) + '%', height: '100%', background: level > 0.6 ? 'var(--danger)' : 'var(--accent)', transition: 'width .08s' }} />
            </div>
            <div className="small" style={{ marginTop: 6, color: (level < 0.02 || micDead) ? 'var(--danger)' : 'var(--muted, #888)' }}>
              {micDead ? '麦克风已断开：' + micDead
                : level < 0.01 ? (silentFor > 5 ? '已 ' + silentFor + ' 秒没有声音——检查麦克风' : '几乎没声音——靠近一点或检查麦克风')
                : level > 0.85 ? '声音过大，可能爆音' : '音量正常'}
            </div>
            <div className="small muted" style={{ marginTop: 4 }}>
              已备份 {pieces} 片到手机本地（页面被杀也能救回）
            </div>
          </>
        )}

        <div style={{ marginTop: 16 }}>
          {!recording
            ? <button className="btn primary" style={{ width: '100%', height: 56, fontSize: 17 }} onClick={start}>● 开始录音</button>
            : <button className="btn danger" style={{ width: '100%', height: 56, fontSize: 17 }} onClick={stop}>■ 停止并保存</button>}
        </div>
      </div>

      {!recording && (
        <div className="card" style={{ marginTop: 12 }}>
          <input ref={audioInputRef} type="file"
            accept="audio/*,.m4a,.mp3,.wav,.caf,.aac,.mp4,.amr,.ogg,.opus,.flac"
            style={{ display: 'none' }} onChange={onPickAudio} />
          <button className="btn plain" style={{ width: '100%', height: 48 }} disabled={importing}
            onClick={() => audioInputRef.current && audioInputRef.current.click()}>
            {importing ? '读取中…' : '📥 导入语音备忘录的录音'}
          </button>
          <div className="small muted" style={{ marginTop: 8, lineHeight: 1.7 }}>
            语音备忘录里那条录音 → 分享 → <strong>存储到文件</strong>；回来点上面这个按钮选它。导入后一样能降噪、能存回文件。
          </div>
        </div>
      )}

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
              <strong>{result.recovered ? '已恢复录音' : result.imported ? '已导入录音' : '录音已保存'}</strong>
              <div className="small muted" style={{ marginTop: 2 }}>
                {fmtTime(result.duration)} · {(result.size / 1048576).toFixed(1)}MB
                {result.partial ? ' · 中途被打断' : ''}
              </div>
            </div>
            <div className="row">
              <button className="btn sm primary" onClick={saveToFiles}>存到文件</button>
              <button className="btn sm danger" style={{ marginLeft: 8 }} onClick={discard}>删除</button>
            </div>
          </div>
          {result.partial && result.note && (
            <div className="small" style={{ marginTop: 8, color: 'var(--danger)' }}>
              {result.note}——文件是中断前录到的部分，先存下来别丢。
            </div>
          )}
          <div className="small muted" style={{ marginTop: 12 }}>原始录音（保留，便于对比）</div>
          <audio controls src={result.url} style={{ width: '100%', marginTop: 6 }} />

          <div className="row wrap" style={{ marginTop: 10 }}>
            <button className="btn sm primary" onClick={denoise} disabled={dnBusy}>
              {dnBusy ? <><span className="spin" /> {dnStatus || '降噪中'}</> : '🧠 神经网络降噪'}
            </button>
          </div>
          {dnBusy && dnPct > 0 && <div className="progress" style={{ marginTop: 8 }}><i style={{ width: dnPct + '%' }} /></div>}
          {dnBusy && dnChunkLine && (
            <div className="small muted" style={{ marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>{dnChunkLine}</div>
          )}
          {dnWarn && (
            <div className="small" style={{ marginTop: 8, color: 'var(--danger)' }}>{dnWarn}</div>
          )}

          {clean && (
            <div style={{ marginTop: 12 }}>
              <div className="small muted">降噪后（RNNoise + 高通 + 响度归一）</div>
              <audio controls src={clean.url} style={{ width: '100%', marginTop: 6 }} />
              <div className="row wrap" style={{ marginTop: 8 }}>
                <button className="btn sm primary" onClick={saveClean}>存降噪版</button>
                <span className="small muted" style={{ alignSelf: 'center' }}>
                  增益 {clean.gain.toFixed(1)}× · 底噪 {(clean.before * 100).toFixed(1)}% → {(clean.after * 100).toFixed(1)}%
                  {clean.chunks > 1 ? ' · ' + clean.chunks + ' 段自动拼接' : ''}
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
        <strong style={{ fontSize: 15 }}>长录音：用语音备忘录录，再导入进来</strong>
        <div className="small" style={{ marginTop: 8, lineHeight: 1.9 }}>
          1. 语音备忘录里<strong>锁屏、切 App 都照录</strong>，20 分钟以上用它最稳。<br />
          2. 录完点那条录音 → <strong>分享</strong> → <strong>存储到文件</strong>（存到「我的 iPhone」哪都行）。<br />
          3. 回到这一页 → <strong>📥 导入语音备忘录的录音</strong> → 选刚存的那个 .m4a。<br />
          4. 导入后：<strong>🧠 神经网络降噪</strong>压掉现场噪声 → <strong>存到文件</strong>存降噪版 → 发我做文字稿。<br />
          5. 再长也不用自己裁：降噪会<strong>自动切成 20 秒一段逐段处理，处理完自动拼回一条</strong>，你只管点一次。降噪期间把页面留在前台、别锁屏。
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
