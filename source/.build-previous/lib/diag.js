// 诊断日志：把错误、关键操作、环境信息留在本地，可一键导出给我看
const KEY = 'pipeqc.diag.v1';
const MAX = 400;
let buf = null;
let installed = false;

function load() {
  if (buf) return buf;
  try { buf = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { buf = []; }
  if (!Array.isArray(buf)) buf = [];
  return buf;
}

function persist() {
  try {
    if (buf.length > MAX) buf = buf.slice(-MAX);
    localStorage.setItem(KEY, JSON.stringify(buf));
  } catch (e) { /* 配额满就放弃持久化 */ }
}

export function dlog(tag, data) {
  const b = load();
  let extra = '';
  if (data !== undefined) {
    try { extra = typeof data === 'string' ? data : JSON.stringify(data); } catch (e) { extra = String(data); }
    if (extra && extra.length > 600) extra = extra.slice(0, 600) + '…';
  }
  b.push({ t: Date.now(), tag, msg: extra });
  persist();
}

export function installDiag() {
  if (installed) return;
  installed = true;
  load();

  const origErr = console.error.bind(console);
  console.error = (...a) => { dlog('console.error', a.map(x => String(x && x.stack || x)).join(' ')); origErr(...a); };
  const origWarn = console.warn.bind(console);
  console.warn = (...a) => { dlog('console.warn', a.map(x => String(x)).join(' ')); origWarn(...a); };

  window.addEventListener('error', e => {
    dlog('window.error', (e.message || '') + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno);
  });
  window.addEventListener('unhandledrejection', e => {
    const r = e && e.reason;
    let msg;
    if (r == null) msg = '(空 rejection)';
    else if (typeof r === 'string') msg = r;
    else msg = String(r.stack || r.message || r);
    dlog('unhandledrejection', msg || '(无信息)');
  });
  dlog('app.start', { ua: navigator.userAgent, screen: screen.width + 'x' + screen.height, dpr: devicePixelRatio, online: navigator.onLine });
}

export function diagText() {
  const b = load();
  const head = [
    '管系翻译官 诊断日志',
    '时间：' + new Date().toLocaleString('zh-CN'),
    'UA：' + navigator.userAgent,
    '屏幕：' + screen.width + 'x' + screen.height + ' @' + devicePixelRatio + 'x',
    '在线：' + navigator.onLine,
    '存储：' + (localStorage.length) + ' 项',
    '记录：' + b.length + ' 条',
    ''
  ].join('\n');
  const body = b.map(x => {
    const d = new Date(x.t);
    const ts = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
    return ts + ' [' + x.tag + '] ' + x.msg;
  }).join('\n');
  return head + '\n' + body;
}

export function clearDiag() {
  buf = [];
  persist();
}

export function diagCount() {
  return load().length;
}
