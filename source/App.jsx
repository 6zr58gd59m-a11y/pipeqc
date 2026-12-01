import { useEffect, useState } from 'react';
import './style.css';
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
      <div className="app">
        <div className="screens"><Diag toast={toast} /></div>
      </div>
    );
  }

  return (
    <div className="app">
      <div className="screens">
        <div className={'screen' + (tab === 'trans' ? '' : ' hidden')}><Translate toast={toast} /></div>
        <div className={'screen' + (tab === 'min' ? '' : ' hidden')}><Minutes toast={toast} /></div>
        <div className={'screen' + (tab === 'dwg' ? '' : ' hidden')}><Drawing toast={toast} /></div>
        <div className={'screen' + (tab === 'dict' ? '' : ' hidden')}><Dict toast={toast} /></div>
        <div className={'screen' + (tab === 'site' ? '' : ' hidden')}><Site toast={toast} /></div>
      </div>
      <nav className="tabbar">
        {TABS.map(t => (
          <button key={t.id} className={'tab' + (tab === t.id ? ' active' : '')} onClick={() => setTab(t.id)}>
            <span className="ico">{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      {toastMsg && <div className="toast" key={toastMsg.id}>{toastMsg.msg}</div>}
    </div>
  );
}
