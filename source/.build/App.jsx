import {jsx as _jsx, jsxs as _jsxs} from "react/jsx-runtime";import { useEffect, useState } from 'react';
import './style.css?module';
import Translate from './screens/Translate.jsx';
import Minutes from './screens/Minutes.jsx';
import Drawing from './screens/Drawing.jsx';
import Dict from './screens/Dict.jsx';
import Site from './screens/Site.jsx';
import Diag from './screens/Diag.jsx';
import { installDiag, dlog } from './lib/diag.js';

const TABS = [
  { id: 'trans', label: '翻译', icon: '⇄' },
  { id: 'min', label: '纪要', icon: '📝' },
  { id: 'dwg', label: '图纸', icon: '📐' },
  { id: 'dict', label: '术语', icon: '📚' },
  { id: 'site', label: '现场', icon: '🎙' }
];

export default function App() {
  const [tab, setTab] = useState('trans');
  const [diagOpen, setDiagOpen] = useState(() => /(^|[?&])diag(=1)?($|&)/.test(location.search));
  useEffect(() => { installDiag(); }, []);
  const [toastMsg, setToastMsg] = useState(null);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 2400);
    return () => clearTimeout(t);
  }, [toastMsg]);

  function toast(msg) {
    setToastMsg({ msg: String(msg), id: Date.now() + Math.random() });
  }

  if (diagOpen) {
    return (
      _jsx('div', { className: "app", children: 
        _jsx('div', { className: "screens", children: _jsx(Diag, { toast: toast,} )})
      })
    );
  }

  return (
    _jsxs('div', { className: "app", children: [
      _jsxs('div', { className: "screens", children: [
        _jsx('div', { className: 'screen' + (tab === 'trans' ? '' : ' hidden'), children: _jsx(Translate, { toast: toast,} )})
        , _jsx('div', { className: 'screen' + (tab === 'min' ? '' : ' hidden'), children: _jsx(Minutes, { toast: toast,} )})
        , _jsx('div', { className: 'screen' + (tab === 'dwg' ? '' : ' hidden'), children: _jsx(Drawing, { toast: toast,} )})
        , _jsx('div', { className: 'screen' + (tab === 'dict' ? '' : ' hidden'), children: _jsx(Dict, { toast: toast,} )})
        , _jsx('div', { className: 'screen' + (tab === 'site' ? '' : ' hidden'), children: _jsx(Site, { toast: toast,} )})
      ]})
      , _jsx('nav', { className: "tabbar", children: 
        TABS.map(t => (
          _jsxs('button', { className: 'tab' + (tab === t.id ? ' active' : ''), onClick: () => setTab(t.id), children: [
            _jsx('span', { className: "ico", children: t.icon})
            , _jsx('span', { children: t.label})
          ]}, t.id)
        ))
      })
      , toastMsg && _jsx('div', { className: "toast", children: toastMsg.msg}, toastMsg.id)
    ]})
  );
}
