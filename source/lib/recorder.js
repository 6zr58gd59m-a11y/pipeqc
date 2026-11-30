// 现场记录：录音 + 打点（不依赖语音识别，噪声环境下靠录音回听 + 结构化标记）

export class SiteRecorder {
  constructor() {
    this.stream = null;
    this.rec = null;
    this.chunks = [];
    this.marks = [];
    this.startedAt = 0;
    this.timer = null;
  }

  static supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }

  async start(onTick) {
    if (!SiteRecorder.supported()) throw new Error('这台设备不支持网页录音');
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    const types = ['audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm'];
    let mime = '';
    for (const t of types) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) { mime = t; break; }
    this.rec = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.chunks = [];
    this.marks = [];
    this.startedAt = Date.now();
    this.rec.ondataavailable = e => { if (e.data && e.data.size) this.chunks.push(e.data); };
    this.rec.start(1000);
    if (onTick) this.timer = setInterval(() => onTick(this.elapsed()), 500);
    return this;
  }

  elapsed() { return this.startedAt ? (Date.now() - this.startedAt) / 1000 : 0; }

  // 打点：记时间 + 文字 + 标签
  mark(text, tag) {
    const m = { t: this.elapsed(), text: (text || '').trim(), tag: tag || '' };
    this.marks.push(m);
    return m;
  }

  async stop() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    const rec = this.rec;
    if (!rec) return null;
    const done = new Promise(res => { rec.onstop = () => res(); });
    try { rec.stop(); } catch (e) {}
    await done;
    try { this.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    const type = rec.mimeType || 'audio/mp4';
    const blob = new Blob(this.chunks, { type });
    this.rec = null; this.stream = null;
    return { blob, type, duration: this.elapsed(), marks: this.marks.slice() };
  }

  cancel() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    try { if (this.rec && this.rec.state !== 'inactive') this.rec.stop(); } catch (e) {}
    try { if (this.stream) this.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    this.rec = null; this.stream = null;
  }
}

export function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60), r = s % 60;
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}

export function marksToText(marks, title) {
  const L = [title || '现场记录', ''];
  if (!marks || !marks.length) { L.push('（没有打点）'); return L.join('\n'); }
  for (const m of marks) {
    L.push('[' + fmtTime(m.t) + ']' + (m.tag ? ' 【' + m.tag + '】' : '') + ' ' + (m.text || ''));
  }
  return L.join('\n');
}
