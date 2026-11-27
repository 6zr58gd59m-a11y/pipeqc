// 把 ~/apps/pipeqc 打包成单个 index.html（PWA / 静态托管用）
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { transform } = require('sucrase');

const SRC = '/home/dsh/apps/pipeqc';
const OUT = '/home/dsh/pwabuild/dist';
const ENTRY = 'App.jsx';

fs.mkdirSync(OUT, { recursive: true });

// ── 模块图 ──
const modules = new Map(); // id -> {code, map:{spec:id}}
const cssParts = [];

function resolveFile(spec, fromFile) {
  const base = path.resolve(path.dirname(fromFile), spec);
  const cands = [base, base + '.js', base + '.jsx', base + '.css', base + '/index.js', base + '/index.jsx'];
  for (const p of cands) {
    try { if (fs.statSync(p).isFile()) return p; } catch (e) {}
  }
  throw new Error('无法解析 ' + spec + '（来自 ' + fromFile + '）');
}

function idOf(file) { return path.relative(SRC, file); }

function loadFile(file) {
  const id = idOf(file);
  if (modules.has(id)) return id;
  const raw = fs.readFileSync(file, 'utf8');

  if (file.endsWith('.css')) {
    cssParts.push(raw);
    modules.set(id, { code: 'module.exports = {};', map: {} });
    return id;
  }

  const out = transform(raw, { transforms: ['jsx', 'imports'], filePath: file, production: true }).code;
  const map = {};
  const re = /require\(\s*(['"])([^'"]+)\1\s*\)/g;
  let m;
  const deps = [];
  while ((m = re.exec(out))) {
    const spec = m[2];
    if (spec.startsWith('.')) deps.push(spec);
  }
  // 先登记自己，避免循环引用死循环
  modules.set(id, { code: out, map });
  for (const spec of deps) {
    if (map[spec]) continue;
    const dep = resolveFile(spec, file);
    map[spec] = loadFile(dep);
  }
  return id;
}

const rootId = loadFile(path.join(SRC, ENTRY));

// ── 生成 bundle ──
const parts = [];
parts.push('var __mods = {}, __cache = {};');
parts.push('function __external(spec){');
parts.push("  if (spec === 'react') return window.React;");
parts.push("  if (spec === 'react-dom') return window.ReactDOM;");
parts.push("  if (spec === 'react-dom/client') return { createRoot: function(el){ return window.ReactDOM.createRoot(el); } };");
parts.push("  if (spec === 'react/jsx-runtime') return window.React;");
parts.push("  throw new Error('未打包的模块: ' + spec);");
parts.push('}');
parts.push('function __require(id){');
parts.push('  if (__cache[id]) return __cache[id].exports;');
parts.push('  var def = __mods[id]; if (!def) throw new Error("模块不存在: " + id);');
parts.push('  var m = { exports: {} }; __cache[id] = m;');
parts.push('  def.fn(m, m.exports, function(spec){ var t = def.map[spec]; if (t) return __require(t); return __external(spec); });');
parts.push('  return m.exports;');
parts.push('}');
for (const [id, def] of modules) {
  const mapJson = JSON.stringify(def.map);
  parts.push('__mods[' + JSON.stringify(id) + '] = { fn: function(module, exports, require){ var React = window.React; ' + def.code + '\n}, map: ' + mapJson + ' };');
}
parts.push('var __App = __require(' + JSON.stringify(rootId) + ').default;');
parts.push('window.ReactDOM.createRoot(document.getElementById("root")).render(window.React.createElement(__App));');
const bundle = parts.join('\n');

// ── 图标：手写一个 PNG 编码器 ──
function crcTable() {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
}
const CRCT = crcTable();
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRCT[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4); crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}
function makeIcon(size) {
  const px = Buffer.alloc(size * size * 3);
  const set = (x, y, r, g, b) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 3;
    px[i] = r; px[i + 1] = g; px[i + 2] = b;
  };
  const k = size / 180;
  const rect = (x0, y0, x1, y1, col) => {
    for (let y = Math.round(y0 * k); y < Math.round(y1 * k); y++)
      for (let x = Math.round(x0 * k); x < Math.round(x1 * k); x++) set(x, y, col[0], col[1], col[2]);
  };
  const bg = [11, 107, 203];
  const w = [255, 255, 255];
  const soft = [190, 220, 255];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) set(x, y, bg[0], bg[1], bg[2]);
  // 管子（弯头）：竖管 + 横管
  rect(44, 30, 78, 120, w);
  rect(44, 86, 136, 120, w);
  // 两端法兰
  rect(32, 22, 90, 40, soft);
  rect(120, 74, 138, 132, soft);
  // 法兰上的螺栓孔
  rect(44, 26, 54, 36, bg);
  rect(68, 26, 78, 36, bg);
  rect(124, 82, 134, 92, bg);
  rect(124, 114, 134, 124, bg);

  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    px.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}
const icon = makeIcon(180);
fs.writeFileSync(path.join(OUT, 'icon.png'), icon);
fs.writeFileSync(path.join(OUT, 'icon-512.png'), makeIcon(512));

const css = cssParts.join('\n');
const reactUmd = fs.readFileSync('/home/dsh/pwabuild/vendor/react.js', 'utf8');
const reactDomUmd = fs.readFileSync('/home/dsh/pwabuild/vendor/react-dom.js', 'utf8');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="管系翻译官">
<meta name="theme-color" content="#0B6BCB">
<title>管系翻译官</title>
<link rel="apple-touch-icon" href="__ICON_URL__">
<link rel="icon" href="__ICON_URL__">
<style>
${css}
</style>
</head>
<body>
<div id="root"><div style="padding:44px 24px;font:14px -apple-system;color:#888">正在加载…</div></div>
<script>__REACT__</script>
<script>__REACT_DOM__</script>
<script>
(function(){
  var root = document.getElementById('root');
  try{
__BUNDLE__
  }catch(e){
    root.innerHTML = '<div style="padding:48px 24px;font:14px -apple-system;line-height:1.7;color:#c00">启动出错：<br>'+
      String(e && e.message || e) + '<br><br>请把这段提示发给我。</div>';
    document.title = '启动出错';
  }
})();
</script>
</body>
</html>`;

const finalHtml = html
  .replace('__REACT_DOM__', () => reactDomUmd)
  .replace('__REACT__', () => reactUmd)
  .replace('__BUNDLE__', () => bundle)
  .replace(/__ICON_URL__/g, process.env.ICON_URL || 'icon.png');
fs.writeFileSync(path.join(OUT, 'index.html'), finalHtml);
console.log('modules:', modules.size, '| html:', (html.length / 1024).toFixed(0) + 'KB', '| css:', (css.length / 1024).toFixed(1) + 'KB');
console.log('icon:', icon.length, 'bytes');
