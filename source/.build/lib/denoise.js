// 现场录音降噪：RNNoise（神经网络语音降噪）跑在手机本地，不上传
// 内存策略：解码后立刻混成单声道、就地处理、分片写 WAV，不额外渲染第二份缓冲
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

// 分片写 WAV：一次只申请 20 秒的编码缓冲，避免再要一块和音频同样大的连续内存
function encodeWav(samples, sampleRate) {
  const n = samples.length;
  const head = new ArrayBuffer(44);
  const v = new DataView(head);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE');
  w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);

  const parts = [head];
  const SLICE = sampleRate * 20;
  for (let s = 0; s < n; s += SLICE) {
    const end = Math.min(n, s + SLICE);
    const buf = new ArrayBuffer((end - s) * 2);
    const dv = new DataView(buf);
    for (let i = s; i < end; i++) {
      let x = samples[i];
      x = x > 1 ? 1 : x < -1 ? -1 : x;
      dv.setInt16((i - s) * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
    }
    parts.push(buf);
  }
  return new Blob(parts, { type: 'audio/wav' });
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

export async function denoiseBlob(blob, hooks = {}) {
  const { onStatus, onProgress } = hooks;
  const say = m => { if (onStatus) onStatus(m); };
  say('解码音频…');

  const AC = window.AudioContext || window.webkitAudioContext;
  let ac;
  try { ac = new AC({ sampleRate: 48000 }); } catch (e) { ac = new AC(); }
  let audioBuf;
  try {
    audioBuf = await ac.decodeAudioData(await blob.arrayBuffer());
  } finally {
    try { ac.close(); } catch (e) {}
  }

  const TARGET = 48000;
  const n = audioBuf.length;
  const ch = audioBuf.numberOfChannels;
  const srcRate = audioBuf.sampleRate || TARGET;

  // 就地混单声道（比在 OfflineAudioContext 里再渲染一份省一半内存）
  let pcm;
  if (ch === 1) {
    pcm = new Float32Array(n);
    pcm.set(audioBuf.getChannelData(0));
  } else {
    pcm = new Float32Array(n);
    for (let c = 0; c < ch; c++) {
      const d = audioBuf.getChannelData(c);
      const inv = 1 / ch;
      for (let i = 0; i < n; i++) pcm[i] += d[i] * inv;
    }
  }
  audioBuf = null;

  // 统一到 48k（RNNoise 只吃 48k）；解码器一般已按 context 的 48k 给出，这里兜底
  if (srcRate !== TARGET) pcm = resample(pcm, srcRate, TARGET);
  if (pcm.length === 0) throw new Error('这段音频没有可解码的声音');

  // 高通 90Hz：先切掉风噪和手持的低频轰隆（一阶，就地）
  const a0 = 1 / (1 + 2 * Math.PI * 90 / TARGET);
  const b0 = 1 - a0;
  let px = pcm[0], py = 0;
  for (let i = 0; i < pcm.length; i++) {
    const x = pcm[i];
    py = a0 * (py + x - px);
    px = x;
    pcm[i] = py;
  }

  const before = rms(pcm);

  say('神经网络降噪中…');
  const rn = await loadRnnoise(onStatus);
  const state = rn.createDenoiseState();
  const FRAME = 480;
  const frame = new Float32Array(FRAME);
  try {
    for (let i = 0; i + FRAME <= pcm.length; i += FRAME) {
      // RNNoise 用 int16 量程（-32768..32767）
      for (let k = 0; k < FRAME; k++) frame[k] = pcm[i + k] * 32768;
      state.processFrame(frame);
      for (let k = 0; k < FRAME; k++) pcm[i + k] = frame[k] / 32768;
      if (onProgress && (i / FRAME) % 20 === 0) onProgress(i / pcm.length);
    }
  } finally {
    try { state.destroy(); } catch (e) {}
  }

  // 响度归一：把降噪后的人声拉到合适音量
  const after = rms(pcm);
  const target = 0.06;
  const gain = after > 1e-5 ? Math.min(12, target / after) : 1;
  for (let i = 0; i < pcm.length; i++) {
    const v = pcm[i] * gain;
    pcm[i] = v > 1 ? 1 : v < -1 ? -1 : v;
  }

  say('生成文件…');
  const wav = encodeWav(pcm, TARGET);
  return {
    blob: wav,
    url: URL.createObjectURL(wav),
    duration: pcm.length / TARGET,
    before,
    after: rms(pcm),
    gain
  };
}

// 估算整段降噪的内存占用（解码后 48k 立体声 + 单声道 + 输出）
export function estimateDenoiseMB(durationSec) {
  const d = Math.max(0, Number(durationSec) || 0);
  const decoded = d * 48000 * 4 * 2 / 1048576; // 解码缓冲
  const mono = d * 48000 * 4 / 1048576;        // 单声道就地处理
  const out = d * 48000 * 2 / 1048576;         // WAV
  return Math.round(decoded + mono + out);
}
