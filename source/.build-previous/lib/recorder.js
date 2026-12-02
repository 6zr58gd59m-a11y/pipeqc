// 现场记录：录音 + 打点（不依赖语音识别，噪声环境下靠录音回听 + 结构化标记）
//
// 三条硬约束（都是踩过的坑）：
// 1. stop() 绝不无限等待。MediaRecorder 被 iOS 掐断后状态已是 inactive，再调 stop()
//    会抛错、而 onstop 早就在掐断那一刻烧掉了 —— 旧代码 await 一个永不再来的事件，
//    按钮点下去毫无反应，24 分钟音频锁死在内存里出不来。
// 2. 每一片立刻写 IndexedDB。页面被杀 / 刷新 / 崩溃，已录部分还能捞回来。
// 3. 麦克风被系统收回要立刻知道（track.onended / rec.onerror），不能默默地继续计时。

import { putChunk, setMeta, dropSession } from './recstore.js';

const MIME_CANDIDATES = ['audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm'];

function sleep(ms) {
  return new Promise(res => setTimeout(res, ms));
}

export class SiteRecorder {
  constructor() {
    this.stream = null;
    this.rec = null;
    this.chunks = [];
    this.marks = [];
    this.startedAt = 0;
    this.lastChunkAt = 0;
    this.timer = null;
    this.sid = '';
    this.seq = 0;
    this.dead = false;
    this.deadReason = '';
    this.mime = '';
    this.persistFails = 0;
    this.onDead = null;
  }

  static supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }

  async start(onTick, onDead) {
    if (!SiteRecorder.supported()) throw new Error('这台设备不支持网页录音');

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });

    const track = this.stream.getAudioTracks()[0];
    if (!track) throw new Error('没有拿到麦克风音轨');

    let mime = '';
    for (const t of MIME_CANDIDATES) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) { mime = t; break; }
    }

    this.rec = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.mime = this.rec.mimeType || mime || 'audio/mp4';
    this.chunks = [];
    this.marks = [];
    this.seq = 0;
    this.dead = false;
    this.deadReason = '';
    this.persistFails = 0;
    this.startedAt = Date.now();
    this.lastChunkAt = this.startedAt;
    this.sid = 'r' + this.startedAt.toString(36) + Math.random().toString(36).slice(2, 5);
    this.onDead = onDead || null;

    // 分片：进内存的同时进磁盘
    this.rec.ondataavailable = e => {
      if (!e.data || !e.data.size) return;
      this.chunks.push(e.data);
      this.lastChunkAt = Date.now();
      const seq = this.seq++;
      putChunk(this.sid, seq, e.data).then(ok => { if (!ok) this.persistFails++; });
    };

    this.rec.onerror = e => {
      this.kill('录音器报错：' + ((e && e.error && e.error.name) || '未知'));
    };

    // iOS 掐断麦克风的三种表现，抓到任意一个都要立刻收摊
    track.onended = () => this.kill('麦克风被系统收回（锁屏 / 来电 / 切到别的 App）');
    track.onmute = () => {
      // onmute 有时是短暂的，给 3 秒观察期，还是断的就认死
      setTimeout(() => {
        if (this.dead || !this.rec) return;
        if (track.readyState === 'ended' || track.muted) this.kill('麦克风被静音（系统中断）');
      }, 3000);
    };

    this.rec.start(1000);
    setMeta(this.sid, {
      startedAt: this.startedAt,
      mime: this.mime,
      state: 'recording',
      marks: []
    });

    if (onTick) this.timer = setInterval(() => onTick(this.elapsed()), 500);
    return this;
  }

  elapsed() {
    if (!this.startedAt) return 0;
    const end = this.dead ? this.lastChunkAt : Date.now();
    return Math.max(0, (end - this.startedAt) / 1000);
  }

  // 麦克风死了：标记 + 通知界面（界面负责停止并保住已有分片）
  kill(reason) {
    if (this.dead) return;
    this.dead = true;
    this.deadReason = reason || '麦克风中断';
    if (this.onDead) {
      try { this.onDead(this.deadReason); } catch (e) {}
    }
  }

  isAlive() {
    if (this.dead) return false;
    if (!this.rec) return false;
    if (this.rec.state === 'inactive') return false;
    const track = this.stream && this.stream.getAudioTracks()[0];
    if (track && track.readyState === 'ended') return false;
    return true;
  }

  mark(text, tag) {
    const m = { t: this.elapsed(), text: (text || '').trim(), tag: tag || '' };
    this.marks.push(m);
    setMeta(this.sid, { marks: this.marks.slice() });
    return m;
  }

  // 随时可以把已收到的分片打成一个 blob（不用停录）
  snapshot() {
    if (!this.chunks.length) return null;
    return new Blob(this.chunks, { type: this.mime || 'audio/mp4' });
  }

  // 停止：无论录音器处于什么状态，都在 3 秒内返回一个 blob（可能不完整，但不是 null）
  async stop() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }

    const rec = this.rec;
    const hadChunks = this.chunks.slice();

    if (!rec) {
      const blob = hadChunks.length ? new Blob(hadChunks, { type: this.mime || 'audio/mp4' }) : null;
      return blob ? this.finish(blob, false, '录音器已不存在，用内存里的分片拼出来') : null;
    }

    const stateBefore = rec.state;
    let gotStop = false;

    if (stateBefore !== 'inactive') {
      const done = new Promise(res => { rec.onstop = () => res(); });
      try { rec.stop(); } catch (e) { /* 已经被掐断，忽略 */ }
      // 关键：最多等 3 秒。等不到就用已有分片拼——绝不无限 await
      gotStop = await Promise.race([done.then(() => true), sleep(3000).then(() => false)]);
    }

    try { this.stream && this.stream.getTracks().forEach(t => t.stop()); } catch (e) {}

    this.rec = null;
    this.stream = null;

    const chunks = this.chunks.length ? this.chunks : hadChunks;
    if (!chunks.length) return null;

    const blob = new Blob(chunks, { type: this.mime || 'audio/mp4' });
    const partial = !gotStop || stateBefore === 'inactive';
    const why = partial
      ? (this.deadReason || (stateBefore === 'inactive' ? '录音器当时已停止（可能被系统中断）' : '等待停止超时'))
      : '';
    return this.finish(blob, partial, why);
  }

  finish(blob, partial, why) {
    const duration = this.elapsed();
    setMeta(this.sid, {
      state: 'stopped',
      endedAt: this.startedAt + duration * 1000,
      marks: this.marks.slice(),
      bytes: blob.size
    });
    return {
      blob,
      type: this.mime || 'audio/mp4',
      duration,
      marks: this.marks.slice(),
      partial: !!partial,
      note: why || '',
      sid: this.sid
    };
  }

  // 放弃：只松手，不删盘上的分片（留着能救）
  cancel() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    try { if (this.rec && this.rec.state !== 'inactive') this.rec.stop(); } catch (e) {}
    try { if (this.stream) this.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    this.rec = null;
    this.stream = null;
  }
}

export async function discardPersisted(sid) {
  if (sid) await dropSession(sid);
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
