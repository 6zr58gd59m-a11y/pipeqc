// 现场录音降噪：RNNoise（神经网络语音降噪）跑在手机本地，不上传
//
// 内存策略：整段音频只留一份就地处理的单声道缓冲，不再复制第二份。
// 分片策略：按 20 秒自动切片，逐片降噪、逐片写进同一个 WAV 的对应位置，
//           最后天然拼成一条完整录音 —— 用户不需要自己裁成几段再分别导入。
//           切片边界永远落在 RNNoise 的帧边界（480 采样）上，且全程共用同一个
//           denoise state，所以接缝处既没有咔哒声，也不会有增益跳变。
const RN_URLS = [
  'https://fastly.jsdelivr.net/npm/@shiguredo/rnnoise-wasm@2025.1.5/dist/rnnoise.js',
  'https://unpkg.com/@shiguredo/rnnoise-wasm@2025.1.5/dist/rnnoise.js'
];
let rnnoiseMod = null;

// 用 new Function 绕开打包器对动态 import 的改写
const dynImport = new Function('u', 'return import(u)');

async function loadRnnoise(onStatus) {
  if (rnnoiseMod) return rnnoiseMod;
  if (onStatus) onStatus('加载降噪模型（4.7MB，首次较慢）…');
  for (const url of RN_URLS) {
    try {
      const mod = await dynImport(url);
      const Rnnoise = mod.Rnnoise || (mod.default && mod.default.Rnnoise);
      if (!Rnnoise) continue;
      const rn = await Rnnoise.load();
      rnnoiseMod = rn;
      return rn;
    } catch (e) { /* 换下一个源 */ }
  }
  throw new Error('降噪模型加载失败（检查网络后重试）');
}

const TARGET = 48000;             // RNNoise 只吃 48k
const FRAME_FALLBACK = 480;       // RNNoise 帧长 = 10ms @48k（实际以 wasm 报的为准）
export const CHUNK_SEC = 20;      // 自动切片时长：只影响进度刷新频率，不影响音质
// 每片的采样数必须是帧长的整数倍，否则帧会在片内错位、接缝处出咔哒声。
// 帧长由 wasm 给（_rnnoise_get_frame_size），所以片长在运行时按 20 秒向下取整对齐。
const chunkSamplesFor = (frameSize) => Math.max(frameSize, Math.floor(CHUNK_SEC * TARGET / frameSize) * frameSize);

// 让出主线程：分片之间必须放行一次，否则长录音会把页面冻住直到被系统杀掉
const yieldUI = () => new Promise(r => setTimeout(r, 0));

function wavHeader(totalSamples, sampleRate) {
  const head = new ArrayBuffer(44);
  const v = new DataView(head);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + totalSamples * 2, true); w(8, 'WAVE');
  w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, totalSamples * 2, true);
  return head;
}

// 把 pcm[s..e) 这一片写成 int16 的 WAV data 块（片内同时乘增益、限幅）
function encodeSlice(pcm, s, e, gain) {
  const buf = new ArrayBuffer((e - s) * 2);
  const dv = new DataView(buf);
  for (let i = s; i < e; i++) {
    let x = pcm[i] * gain;
    x = x > 1 ? 1 : x < -1 ? -1 : x;
    dv.setInt16((i - s) * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return buf;
}

// 音量统计（用于展示降噪前后对比）
function rms(samples) {
  let s = 0;
  for (let i = 0; i < samples.length; i++) s += samples[i] * samples[i];
  return Math.sqrt(s / Math.max(1, samples.length));
}

// 线性重采样（只在解码器没给 48k 时用）
function resample(src, from, to) {
  if (from === to) return src;
  const n = Math.max(1, Math.round(src.length * to / from));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * from / to;
    const i0 = Math.floor(p);
    const i1 = Math.min(src.length - 1, i0 + 1);
    const f = p - i0;
    out[i] = src[i0] * (1 - f) + src[i1] * f;
  }
  return out;
}

// 分片计划：给界面显示「共 N 段」和内存预估，也便于测试断言
export function denoisePlan(durationSec) {
  const d = Math.max(0, Number(durationSec) || 0);
  const per = Math.floor(CHUNK_SEC * TARGET / FRAME_FALLBACK) * FRAME_FALLBACK / TARGET;
  return {
    chunkSec: CHUNK_SEC,
    chunks: Math.max(1, Math.ceil(d / per)),
    peakMB: Math.round((d * TARGET * 4 + d * TARGET * 2) / 1048576) + 12,
    estSec: Math.round(d / 25) + 4
  };
}

// 兼容旧调用点
export function estimateDenoiseMB(durationSec) {
  return denoisePlan(durationSec).peakMB;
}

export async function denoiseBlob(blob, hooks = {}) {
  const { onStatus, onProgress, onChunk, loadRnnoise: loadOverride } = hooks;
  const say = m => { if (onStatus) onStatus(m); };
  say('解码音频…');

  const AC = window.AudioContext || window.webkitAudioContext;
  let ac;
  try { ac = new AC({ sampleRate: TARGET }); } catch (e) { ac = new AC(); }
  let audioBuf;
  try {
    audioBuf = await ac.decodeAudioData(await blob.arrayBuffer());
  } catch (e) {
    throw new Error('这段音频解码失败（文件损坏，或长到系统给不出内存）。先在播放器里确认能正常播放，再导入一次。');
  } finally {
    try { ac.close(); } catch (e) {}
  }

  const srcRate = audioBuf.sampleRate || TARGET;
  const ch = audioBuf.numberOfChannels;
  const n = audioBuf.length;
  if (!n) throw new Error('这段音频没有可解码的声音');

  // 就地混单声道：单声道直接用解码缓冲本身，不再复制一份（省下整段音频的内存）
  let pcm = audioBuf.getChannelData(0);
  if (ch > 1) {
    const inv = 1 / ch;
    for (let i = 0; i < n; i++) pcm[i] *= inv;
    for (let c = 1; c < ch; c++) {
      const d = audioBuf.getChannelData(c);
      for (let i = 0; i < n; i++) pcm[i] += d[i] * inv;
    }
  }

  // 统一到 48k（解码器一般已按 context 的 48k 给出，这里兜底）
  if (srcRate !== TARGET) pcm = resample(pcm, srcRate, TARGET);
  const total = pcm.length;

  // 高通 90Hz：先切掉风噪和手持的低频轰隆（一阶，就地，分片让出主线程）
  const a0 = 1 / (1 + 2 * Math.PI * 90 / TARGET);
  const SPAN = CHUNK_SEC * TARGET;
  let px = pcm[0], py = 0, sumPre = 0;
  for (let s = 0; s < total; s += SPAN) {
    const e = Math.min(total, s + SPAN);
    for (let i = s; i < e; i++) {
      const x = pcm[i];
      py = a0 * (py + x - px);
      px = x;
      pcm[i] = py;
      sumPre += py * py;
    }
    if (e < total) await yieldUI();
  }
  const before = Math.sqrt(sumPre / Math.max(1, total));

  const rn = loadOverride ? await loadOverride(onStatus) : await loadRnnoise(onStatus);
  const state = rn.createDenoiseState();
  const FRAME = (state && state.frameSize) || FRAME_FALLBACK;
  const CHUNK_SAMPLES = chunkSamplesFor(FRAME);
  const frame = new Float32Array(FRAME);
  const chunkTotal = Math.max(1, Math.ceil(total / CHUNK_SAMPLES));
  let vadSum = 0, vadFrames = 0, sumSq = 0;

  say('神经网络降噪中…（自动分 ' + chunkTotal + ' 段处理）');
  try {
    for (let ci = 0, s = 0; s < total; ci++, s += CHUNK_SAMPLES) {
      const e = Math.min(total, s + CHUNK_SAMPLES);
      for (let i = s; i < e; i += FRAME) {
        const end = Math.min(total, i + FRAME);
        const len = end - i;
        // RNNoise 用 int16 量程（-32768..32767）
        for (let k = 0; k < len; k++) frame[k] = pcm[i + k] * 32768;
        if (len < FRAME) frame.fill(0, len);
        const v = state.processFrame(frame);
        if (typeof v === 'number' && v >= 0) { vadSum += v; vadFrames++; }
        for (let k = 0; k < len; k++) {
          const y = frame[k] / 32768;
          pcm[i + k] = y;
          sumSq += y * y;
        }
      }
      if (onChunk) onChunk({ index: ci + 1, total: chunkTotal, doneSec: Math.round(e / TARGET) });
      if (onProgress) onProgress(e / total);
      if (e < total) await yieldUI();
    }
  } finally {
    try { state.destroy(); } catch (e) {}
  }

  // 响度归一：把降噪后的人声拉到合适音量（全段统一一个增益，分片之间不会一跳一跳）
  const after = Math.sqrt(sumSq / Math.max(1, total));
  const target = 0.06;
  const gain = after > 1e-5 ? Math.min(12, target / after) : 1;

  say('自动拼接成一条…');
  const parts = [wavHeader(total, TARGET)];
  for (let s = 0; s < total; s += CHUNK_SAMPLES) {
    const e = Math.min(total, s + CHUNK_SAMPLES);
    parts.push(encodeSlice(pcm, s, e, gain));
    if (e < total) await yieldUI();
  }
  const wav = new Blob(parts, { type: 'audio/wav' });

  const duration = total / TARGET;
  const voiced = vadFrames ? vadSum / vadFrames : 0;
  // 主动断开对解码缓冲的引用，让 GC 在生成音频元素之前就能回收
  pcm = null; audioBuf = null;

  return {
    blob: wav,
    url: URL.createObjectURL(wav),
    duration,
    before,
    after: Math.min(1, after * gain),
    gain,
    chunks: chunkTotal,
    voiced
  };
}
