import {jsxs as _jsxs, jsx as _jsx} from "react/jsx-runtime";import { useEffect, useState } from 'react';
import { diagText, clearDiag, diagCount } from '../lib/diag.js';
import { copyText } from '../lib/store.js';

export default function Diag({ toast }) {
  const [text, setText] = useState('');
  const [tick, setTick] = useState(0);
  // 挂载后再取，保证能拿到 installDiag 写入的环境信息
  useEffect(() => { const id = setTimeout(() => setText(diagText()), 60); return () => clearTimeout(id); }, []);

  async function copy() {
    const ok = await copyText(text);
    toast(ok ? '日志已复制，粘贴给阿默' : '复制失败');
  }

  function save() {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pipeqc-诊断-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '') + '.txt';
    document.body.appendChild(a); a.click(); a.remove();
    toast('已导出，到「文件」App 里找');
  }

  return (
    _jsxs('div', { className: "screen", style: { paddingBottom: 120 }, children: [
      _jsxs('div', { className: "screen-head", children: [
        _jsx('h1', { children: "诊断日志"})
        , _jsx('div', { className: "sub muted" , children: "出错时把这个发给阿默，能直接定位问题"})
      ]})

      , _jsxs('div', { className: "row wrap" , style: { marginTop: 12 }, children: [
        _jsx('button', { className: "btn sm primary"  , onClick: copy, children: "复制日志"})
        , _jsx('button', { className: "btn sm ghost"  , onClick: save, children: "导出文件"})
        , _jsx('button', { className: "btn sm plain"  , onClick: () => { setText(diagText()); setTick(tick + 1); toast('已刷新'); }, children: "刷新"})
        , _jsx('button', { className: "btn sm plain"  , onClick: () => { clearDiag(); setText(diagText()); toast('已清空'); }, children: "清空"})
      ]})

      , _jsxs('div', { className: "card", style: { marginTop: 12 }, children: [
        _jsxs('div', { className: "small muted" , style: { marginBottom: 6 }, children: [diagCount(), " 条记录" ]})
        , _jsx('pre', { className: "mono", style: { fontSize: 11, lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-all', margin: 0 }, children: 
text
        })
      ]})

      , _jsx('button', { className: "btn block" , style: { marginTop: 12 }, onClick: () => { location.href = location.pathname; }, children: "返回 App" })
    ]})
  );
}
