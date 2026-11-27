import { useEffect, useRef, useState } from 'react';

const SR = typeof window !== 'undefined'
  ? (window.SpeechRecognition || window.webkitSpeechRecognition)
  : null;

export function speechSupported() {
  return !!SR;
}

// 全局：同一时间只允许一个听写实例（四个页面同时挂载，避免互相抢占麦克风）
const listeners = new Map();
let seq = 0;

// 说明：小应用是对话 app 里的一个网页窗口，不是独立应用。
// 部分设备/系统版本不允许该窗口使用麦克风，此时不要引导用户去「设置」里找（那里没有这个 app）。
const ERR_TEXT = {
  'not-allowed': '这个窗口拿不到麦克风（系统不允许网页窗口录音）。用下面的「键盘话筒」照样能说，不需要授权。',
  'service-not-allowed': '系统语音识别服务不可用。用下面的「键盘话筒」说吧。',
  'audio-capture': '没检测到麦克风。用下面的「键盘话筒」说吧。',
  'network': '语音识别要联网，请检查网络后重试',
  'no-speech': '',
  'aborted': ''
};

// 语音听写：连续识别，静音后自动续听
export function useDictation({ lang = 'zh-CN', onFinal, onInterim }) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const recRef = useRef(null);
  const wantRef = useRef(false);
  const myId = useRef(0);
  if (!myId.current) myId.current = ++seq;
  const langRef = useRef(lang);
  const finalRef = useRef(onFinal);
  const interimRef = useRef(onInterim);

  langRef.current = lang;
  finalRef.current = onFinal;
  interimRef.current = onInterim;

  function ensure() {
    if (!SR) return null;
    if (recRef.current) return recRef.current;
    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.lang = langRef.current;
    r.onstart = () => { setListening(true); setError(''); };
    r.onresult = e => {
      let it = '';
      let fi = '';
      try {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          const t = res[0] ? res[0].transcript : '';
          if (res.isFinal) fi += t;
          else it += t;
        }
      } catch (err) { /* 忽略结构异常 */ }
      if (it) { setInterim(it); if (interimRef.current) interimRef.current(it); }
      if (fi.trim()) {
        setInterim('');
        if (interimRef.current) interimRef.current('');
        if (finalRef.current) finalRef.current(fi.trim());
      }
    };
    r.onerror = ev => {
      const code = ev && ev.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') wantRef.current = false;
      const msg = ERR_TEXT[code];
      if (msg) setError(msg);
    };
    r.onend = () => {
      setListening(false);
      setInterim('');
      if (wantRef.current) {
        setTimeout(() => {
          if (!wantRef.current) return;
          try {
            const rr = recRef.current;
            if (rr) { rr.lang = langRef.current; rr.start(); }
          } catch (e) { /* 已在运行 */ }
        }, 280);
      }
    };
    recRef.current = r;
    return r;
  }

  async function requestMicPermission() {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { ok: false, name: 'unsupported' };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(t => t.stop());
      return { ok: true };
    } catch (e) {
      return { ok: false, name: e.name || 'error' };
    }
  }

  function start() {
    const r = ensure();
    if (!r) { setError('这台设备不支持网页语音识别'); return; }
    // 先停掉其它页面里正在进行的听写
    listeners.forEach((fn, k) => {
      if (k !== myId.current) { try { fn(); } catch (e) {} }
    });
    listeners.set(myId.current, stop);
    setError('');
    wantRef.current = true;
    r.lang = langRef.current;
    try { r.start(); } catch (e) { /* InvalidStateError：已经在听 */ setListening(true); }
  }

  function stop() {
    listeners.delete(myId.current);
    wantRef.current = false;
    setInterim('');
    const r = recRef.current;
    if (r) { try { r.stop(); } catch (e) {} }
    setListening(false);
  }

  useEffect(() => {
    return () => {
      listeners.delete(myId.current);
      wantRef.current = false;
      const r = recRef.current;
      if (r) { try { r.abort(); } catch (e) {} }
    };
  }, []);

  // 语言变化时让下一次续听生效
  useEffect(() => {
    if (recRef.current) recRef.current.lang = lang;
  }, [lang]);

  return { listening, interim, error, start, stop, supported: !!SR };
}
