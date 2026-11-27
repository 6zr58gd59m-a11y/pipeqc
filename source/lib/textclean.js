// 清洗 OCR / 快捷指令提取出来的文字：修断词、错符号、杂质行
export function cleanOcrText(raw) {
  let s = String(raw || '').replace(/\r/g, '');
  const out = [];
  for (let line of s.split('\n')) {
    let t = line.trim();
    if (!t) continue;
    // 只保留有实义字符的行
    if (!/[A-Za-z0-9\u4e00-\u9fff]/.test(t)) continue;
    // OCR 常把 - 认成 = ~ 等（VACUUM RING = 2t → VACUUM RING - 2）
    t = t.replace(/([A-Za-z])\s*[=~_]\s*(\d)/g, '$1 - $2');
    // 数字被空格断开：66. 1t / 66 . 1t / 66. 1 t → 66.1t
    t = t.replace(/(\d)\s*\.\s*(\d)/g, '$1.$2');
    t = t.replace(/(\d)\s+(\.\d)/g, '$1$2');
    t = t.replace(/(\d)\s+(\d{2,})/g, '$1$2');
    // 去掉行首行尾的杂符
    t = t.replace(/^[^A-Za-z0-9\u4e00-\u9fff(]+/, '').replace(/[|_~`^\\]+$/g, '').trim();
    // 单字符噪声行丢掉（除非是 A/B/C 这种代号）
    if (t.length === 1 && !/[A-C]/i.test(t)) continue;
    // 连续空白压成一个
    t = t.replace(/\s{2,}/g, ' ');
    if (t.length < 2) continue;
    out.push(t);
  }
  // 去重但保留顺序
  const seen = new Set();
  return out.filter(t => {
    const k = t.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).join('\n');
}
