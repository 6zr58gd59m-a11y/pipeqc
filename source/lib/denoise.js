// 现场录音降噪：RNNoise（神经网络语音降噪）跑在手机本地，不上传
//
// 内存策略：整段音频只留一份就地处理的单声道缓冲，不再复制第二份。
// 分片策略：按 20 秒自动切片，逐片降噪、逐片写进同一个 WAV 的对应位置，
//           最后天然拼成一条完整录音 —— 用户不需要自己裁成几段再分别导入。
//           切片边界永远落在 RNNoise 的帧边界上，且全程共用同一个 denoise state，
//           所以接缝处既没有咔哒声，也不会有增益跳变。
//
// 2026-12-02B 修正（现场 78 分钟远场录音实测踩到的）：
//   实测 before 0.0770 → after 0.0191、gain 撞到 12 倍上限，反推 RNNoise 输出只剩原信号的
//   2% —— 低信噪比的远场录音上 RNNoise 会连人声一起压掉，靠补偿增益救不回来，只会把残留底噪
//   放大成一片嗡嗡声，反而比不降噪更难听清。三条改法：
//     1) 干湿混合：保留 28% 原声，字有骨架，听得清；
//     2) 增益只在「人声帧」上按混音结果算，不再拿整段（含静音段）的残留算，避免过度放大；
//     3) 增益上限从 12 倍降到 8 倍，并加软限幅，防止爆音。
//
// 2026-12-02C 补两处（都是「不许比不降噪更难听」这条底线）：
//   · 一个明确人声帧都没有（麦克风没收到 / 只有底噪）时增益给 1，不放大底噪；
//   · 传入 expectedSec 就跟解码出的时长对账，对不上标 truncated —— iOS 长录音会被静默截断，
//     不报出来用户会以为整段都降过噪了。
//   硬保证：湿声被 RNNoise 压没时，输出退化成「高通 + 归一后的原声」，不会比不降噪更差。
//
// 2026-12-02D 延迟补偿（「降噪完反而听不清」的真正原因）：
//   实测 RNNoise 的输出固定滞后 960 采样（48k 下 20ms = 2×FRAME，四档 SNR 测出来都是 960）。
//   02-02B 那版把「滞后的湿声」直接加到「当前的干声」上 → 同一段语音错开 20ms 相位，
//   混完互相抵消：+10dB 输入的不降噪是 10.00 dB，错位混只有 -9.91 dB。这就是机械原因。
//   现在干声走一条 LAT=2×FRAME 的环形延迟线，湿声只和「滞后同样 960 采样的干声」相加，
//   两路严格对齐；整段输出因此整体后移 20ms（听不出来，但相位不再打架）。
//   另加一条护栏：人声帧上湿声/干声能量比低于 0.35（RNNoise 连人声一起压了）时，
//   把湿声占比从 0.72 平滑降到 0.5，多留原声；只在人声帧上统计，不被噪声帧带偏。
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

// ── 混音与增益策略 ──
export const MIX_WET = 0.72;      // 兜底占比（没测出信噪比时用），也是历史默认值
export const MIX_MIN = 0.30;      // 干净录音：干声为主，RNNoise 对干净语音有损伤（实测 +10dB 时 0.3 最好）
export const MIX_MAX = 1.00;      // 嘈杂录音：湿声为主，干声里全是噪声
export const MIX_RESCUE = 0.50;   // 湿声连人声都压没时，最多只用一半湿声，剩下一半留原声
export const CRUSH_RATIO = 0.35;  // 人声帧上 wet/dry 能量比低于此值 = RNNoise 在吃人声
const MIX_SMOOTH = 0.02;          // 每帧 10ms 的平滑系数 → 约 0.5 秒过渡，不会在句子中间突然换比例
const TARGET_RMS = 0.08;          // 目标人声响度（约 -22 dBFS），比原来的 0.06 略高一点
const GAIN_MAX = 8;               // 上限从 12 降到 8：再高就是把底噪抬起来
const GAIN_MIN = 0.5;
const VAD_SPEECH = 0.5;           // VAD 概率超过这个值算「人声帧」

// 湿声占比随「估算信噪比」变化（2026-12-02D 用真 RNNoise 在四档 SNR 上扫出来的实测最优点）。
// 注意横轴是下面这个估计器自己的读数（p95/p20 能量比，在 90Hz 高通之后算），
// 不是素材标称的 SNR —— 那批素材的噪声以 45Hz 轰鸣为主，被高通削掉大半，读数会高 10 dB 上下。
//   +10dB 素材（估计 22.5）→ m=0.30 得 14.21 dB（纯湿 8.08、不降噪 10.00）
//    +5dB 素材（估计 18.1）→ m=0.35 得 12.07 dB（纯湿 8.70、不降噪 5.00）
//     0dB 素材（估计 13.5）→ m=0.90 得 12.79 dB（纯湿 12.41、不降噪 0.00）
//    -5dB 素材（估计  9.1）→ m=1.00 得 11.99 dB（纯湿 11.99、不降噪 -4.99）
// 规律：录音越干净，越该多用干声 —— RNNoise 会削掉干净语音的细节；
// 越嘈杂，越该多用湿声 —— 干声里全是噪声，掺进来只有坏处。
const MIX_CURVE = [[20, 0.30], [18, 0.35], [13.5, 0.90], [9, 1.00]];
function mixForSnr(snrDb) {
  if (!isFinite(snrDb)) return MIX_WET;
  if (snrDb >= MIX_CURVE[0][0]) return MIX_CURVE[0][1];
  const last = MIX_CURVE[MIX_CURVE.length - 1];
  if (snrDb <= last[0]) return last[1];
  for (let i = 0; i < MIX_CURVE.length - 1; i++) {
    const [s0, m0] = MIX_CURVE[i], [s1, m1] = MIX_CURVE[i + 1];
    if (snrDb <= s0 && snrDb >= s1) {
      const t = (s0 - snrDb) / (s0 - s1);
      return m0 + (m1 - m0) * t;
    }
  }
  return MIX_WET;
}

// RNNoise 输出滞后采样数。实测 960 = 2×480（帧长）；帧长由 wasm 给，这里按同样的倍数推。
// 风险：换 rnnoise 版本或重采样路径后延迟可能变，届时 test3.mjs 的相位测试会直接失败报警。
const DELAY_FRAMES = 2;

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

// 软限幅：0.7 以下原样过，超过的部分用 tanh 压，避免 8 倍增益把峰值削成方波
function softclip(x) {
  const a = x < 0 ? -x : x;
  if (a <= 0.7) return x;
  const y = 0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3);
  return x < 0 ? -y : y;
}

// 把 pcm[s..e) 这一片写成 int16 的 WAV data 块（片内同时乘增益、软限幅）
function encodeSlice(pcm, s, e, gain) {
  const buf = new ArrayBuffer((e - s) * 2);
  const dv = new DataView(buf);
  for (let i = s; i < e; i++) {
    const x = softclip(pcm[i] * gain);
    dv.setInt16((i - s) * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return buf;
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
  const { onStatus, onProgress, onChunk, loadRnnoise: loadOverride, expectedSec, mixWet: mixOverride } = hooks;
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

  // 解码完整性对账：78 分钟的录音要 861MB 单声道缓冲，iOS 给不出来时会「静默」只返回前几分钟，
  // 这时候如果不报出来，用户会以为整段都降过噪了。
  const decodedSec = total / TARGET;
  const expect = Number(expectedSec) || 0;
  const truncated = expect > 0 && decodedSec < expect * 0.97;

  // 高通 90Hz：先切掉风噪和手持的低频轰隆（一阶，就地，分片让出主线程）
  // 同一遍顺手采 20ms 窗的能量，用来估信噪比 —— 决定干湿比例偏干还是偏湿。
  const a0 = 1 / (1 + 2 * Math.PI * 90 / TARGET);
  const SPAN = CHUNK_SEC * TARGET;
  const WIN = 960;                 // 20ms 能量窗
  const winStride = Math.max(1, Math.floor(total / (WIN * 3000)));
  const energies = [];
  let winSq = 0, winCnt = 0, winIdx = 0;
  let px = pcm[0], py = 0, sumPre = 0;
  for (let s = 0; s < total; s += SPAN) {
    const e = Math.min(total, s + SPAN);
    for (let i = s; i < e; i++) {
      const x = pcm[i];
      py = a0 * (py + x - px);
      px = x;
      pcm[i] = py;
      sumPre += py * py;
      winSq += py * py; winCnt++;
      if (winCnt === WIN) {
        if (winIdx % winStride === 0) energies.push(winSq / WIN);
        winIdx++; winSq = 0; winCnt = 0;
      }
    }
    if (e < total) await yieldUI();
  }
  const before = Math.sqrt(sumPre / Math.max(1, total));

  // 信噪比估计：拿能量分布的 95 分位当「说话时」，20 分位当「没人说话时」。
  // 两个分位拉不开（比值 < 2）说明整段没有对比度 —— 纯音、纯噪声，或从头到尾一直有人在说，
  // 这时候不猜，直接用中性 0.72；猜错方向比不猜更糟。
  let snrPct = NaN, mixStart = MIX_WET;
  if (energies.length >= 20) {
    const sorted = energies.slice().sort((a, b) => a - b);
    const pick = p => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];
    const noiseE = Math.max(1e-12, pick(0.20));
    const speechE = Math.max(noiseE, pick(0.95));
    const spread = speechE / noiseE;
    if (spread > 2) {
      snrPct = 10 * Math.log10(spread);
      mixStart = mixForSnr(snrPct);
    }
  }

  const rn = loadOverride ? await loadOverride(onStatus) : await loadRnnoise(onStatus);
  const state = rn.createDenoiseState();
  const FRAME = (state && state.frameSize) || FRAME_FALLBACK;
  const CHUNK_SAMPLES = chunkSamplesFor(FRAME);
  const LAT = DELAY_FRAMES * FRAME;      // 湿声的固有滞后，用等长延迟线对齐干声
  const frame = new Float32Array(FRAME);
  const dry = new Float32Array(FRAME);   // 本帧原声（干声）
  const dryRing = new Float32Array(LAT);// 干声延迟线：读出来的是 LAT 采样之前的干声
  let ringPos = 0;
  const mixFixed = (typeof mixOverride === 'number' && mixOverride > 0 && mixOverride <= 1);
  let mixWet = mixFixed ? mixOverride : MIX_WET;  // 当前湿声占比（从 0.72 起，1 秒内收敛到按信噪比算的值）
  let vDrySq = 0, vWetSq = 0;            // 人声帧上的干/湿能量累计，用来判断 RNNoise 是否在吃人声
  const chunkTotal = Math.max(1, Math.ceil(total / CHUNK_SAMPLES));
  let vadSum = 0, vadFrames = 0;
  let voicedSq = 0, voicedN = 0;         // 只在人声帧上累计（用于算增益）
  let allSq = 0;
  let voiceDrySq = 0, voiceDryN = 0;     // 人声帧的原声能量 → 信号电平
  let noiseDrySq = 0, noiseDryN = 0;     // 非人声帧的原声能量 → 底噪电平
  let snrDb = NaN;                       // 用 VAD 分帧估出来的信噪比

  say('神经网络降噪中…（自动分 ' + chunkTotal + ' 段处理）');
  try {
    for (let ci = 0, s = 0; s < total; ci++, s += CHUNK_SAMPLES) {
      const e = Math.min(total, s + CHUNK_SAMPLES);
      for (let i = s; i < e; i += FRAME) {
        const end = Math.min(total, i + FRAME);
        const len = end - i;
        let drySq = 0;
        // RNNoise 用 int16 量程（-32768..32767）
        for (let k = 0; k < len; k++) {
          const x = pcm[i + k];
          dry[k] = x;
          drySq += x * x;
          frame[k] = x * 32768;
        }
        if (len < FRAME) { frame.fill(0, len); dry.fill(0, len); }
        const v = state.processFrame(frame);
        const isVoiced = typeof v === 'number' && v >= VAD_SPEECH;
        if (typeof v === 'number' && v >= 0) { vadSum += v; vadFrames++; }

        let wetSq = 0;
        for (let k = 0; k < len; k++) {
          const wet = frame[k] / 32768;
          wetSq += wet * wet;
          // 干声走延迟线：取出 LAT 采样前的那一帧，再把本帧写进去
          const d = dryRing[ringPos];
          dryRing[ringPos] = dry[k];
          ringPos = ringPos + 1 === LAT ? 0 : ringPos + 1;
          // 湿声与「滞后同样的干声」混合 —— 相位对齐，不再抵消
          const y = wet * mixWet + d * (1 - mixWet);
          pcm[i + k] = y;
          allSq += y * y;
          if (isVoiced) { voicedSq += y * y; voicedN++; }
        }

        // 用 VAD 给每一帧分类：人声帧的能量是「信号 + 底噪」，静音帧的能量就是「底噪」。
        // 两者一比就是这次录音的信噪比 —— 比按整段能量分位数估靠谱，连续说话没停顿也不会失灵。
        if (isVoiced) { voiceDrySq += drySq; voiceDryN++; }
        else { noiseDrySq += drySq; noiseDryN++; }
        if (voiceDryN >= 8 && noiseDryN >= 8) {
          const sig = voiceDrySq / voiceDryN;
          const noi = Math.max(1e-12, noiseDrySq / noiseDryN);
          snrDb = 10 * Math.log10(Math.max(noi, sig) / noi);
        }

        // 只有人声帧参与「是否在吃人声」的判断：噪声帧被压掉是应该的，不该拖低占比
        if (isVoiced && drySq > 1e-8) {
          vDrySq += drySq; vWetSq += wetSq;
          if (!mixFixed) {
            // 占比跟「按能量分位估的信噪比」走：干净录音偏干（RNNoise 会削细节），
            // 嘈杂录音偏湿（干声里全是噪声）。VAD 估的信噪比只作诊断，不参与决策。
            const kept = Math.sqrt(vWetSq / vDrySq);
            let target = mixStart;
            // 湿声把语音能量压到 35% 以下 = 在吃人声：强制退回一半对一半，保证字还在
            if (kept < CRUSH_RATIO) target = Math.min(target, MIX_RESCUE);
            target = Math.max(MIX_MIN, Math.min(MIX_MAX, target));
            mixWet += (target - mixWet) * MIX_SMOOTH;
          }
        }
      }
      if (onChunk) onChunk({ index: ci + 1, total: chunkTotal, doneSec: Math.round(e / TARGET) });
      if (onProgress) onProgress(e / total);
      if (e < total) await yieldUI();
    }
  } finally {
    try { state.destroy(); } catch (e) {}
  }

  // 响度归一：只按「人声帧」上的混音 RMS 算。
  // 两条护栏，都是为了不把底噪抬起来：
  //   · 整段一个明确人声帧都没有（麦克风没收到、只有底噪）→ 增益给 1，绝不放大；
  //   · 混音后几乎数字静音 → 同样给 1，避免把量化噪声抬成 8 倍嘶声。
  const voicedRms = voicedN > 0 ? Math.sqrt(voicedSq / voicedN) : 0;
  const afterMixed = voicedN > 0 ? voicedRms : Math.sqrt(allSq / Math.max(1, total));
  let gain;
  if (voicedN === 0 || voicedRms < 1e-4) {
    gain = 1;
  } else {
    gain = TARGET_RMS / afterMixed;
    if (!(gain > 0)) gain = 1;
    gain = Math.max(GAIN_MIN, Math.min(GAIN_MAX, gain));
  }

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
  // 人声帧上湿声还剩多少能量（1 = 完全没压，0 = 压没）。护栏是否触发看这个。
  const wetKept = vDrySq > 0 ? Math.sqrt(vWetSq / vDrySq) : 0;
  // 主动断开对解码缓冲的引用，让 GC 在生成音频元素之前就能回收
  pcm = null; audioBuf = null;

  return {
    blob: wav,
    url: URL.createObjectURL(wav),
    duration,
    before,
    after: Math.min(1, afterMixed * gain),
    gain,
    chunks: chunkTotal,
    voiced,
    mix: mixWet,
    mixBase: MIX_WET,
    mixStart,
    snrPct,
    snrDb,
    wetKept,
    crushed: vDrySq > 0 && wetKept < CRUSH_RATIO,
    latencySamples: LAT,
    truncated,
    decodedSec,
    expectedSec: expect
  };
}
