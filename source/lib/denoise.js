// 现场录音降噪：RNNoise（神经网络语音降噪）跑在手机本地，不上传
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

function encodeWav(samples, sampleRate) {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE');
  w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    let s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    o += 2;
  }
  return new Blob([buf], { type: 'audio/wav' });
}

// 音量统计（用于展示降噪前后对比）
function rms(samples) {
  let s = 0;
  for (let i = 0; i < samples.length; i++) s += samples[i] * samples[i];
  return Math.sqrt(s / Math.max(1, samples.length));
}

export async function denoiseBlob(blob, hooks = {}) {
  const { onStatus, onProgress } = hooks;
  if (onStatus) onStatus('解码音频…');
  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = new AC();
  let audioBuf;
  try {
    audioBuf = await ac.decodeAudioData(await blob.arrayBuffer());
  } finally {
    try { ac.close(); } catch (e) {}
  }

  // 统一到 48k 单声道（RNNoise 要求）
  const TARGET = 48000;
  const frames = Math.ceil(audioBuf.duration * TARGET);
  const off = new OfflineAudioContext(1, Math.max(480, frames), TARGET);
  const src = off.createBufferSource();
  src.buffer = audioBuf;
  // 高通：先切掉 90Hz 以下的轰隆声
  const hp = off.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 90;
  src.connect(hp).connect(off.destination);
  src.start(0);
  const rendered = await off.startRendering();
  let pcm = rendered.getChannelData(0);

  const before = rms(pcm);

  if (onStatus) onStatus('神经网络降噪中…');
  const rn = await loadRnnoise(onStatus);
  const state = rn.createDenoiseState();
  const out = new Float32Array(pcm.length);
  const FRAME = 480;
  try {
    for (let i = 0; i + FRAME <= pcm.length; i += FRAME) {
      // RNNoise 用 int16 量程（-32768..32767）
      const frame = new Float32Array(FRAME);
      for (let k = 0; k < FRAME; k++) frame[k] = pcm[i + k] * 32768;
      state.processFrame(frame);
      for (let k = 0; k < FRAME; k++) out[i + k] = frame[k] / 32768;
      if (onProgress && (i / FRAME) % 20 === 0) onProgress(i / pcm.length);
    }
    // 尾巴不足一帧直接拷贝
    const tail = Math.floor(pcm.length / FRAME) * FRAME;
    for (let i = tail; i < pcm.length; i++) out[i] = pcm[i];
  } finally {
    try { state.destroy(); } catch (e) {}
  }

  // 响度归一：把降噪后的人声拉到合适音量
  const after = rms(out);
  const target = 0.06;
  const gain = after > 1e-5 ? Math.min(12, target / after) : 1;
  for (let i = 0; i < out.length; i++) {
    const v = out[i] * gain;
    out[i] = v > 1 ? 1 : v < -1 ? -1 : v;
  }

  if (onStatus) onStatus('生成文件…');
  const wav = encodeWav(out, TARGET);
  return {
    blob: wav,
    url: URL.createObjectURL(wav),
    duration: out.length / TARGET,
    before,
    after: rms(out),
    gain
  };
}
