import { useMemo, useState } from 'react';
import { CATEGORIES, TERMS, searchTerms } from '../data/glossary.js';
import { copyText } from '../lib/store.js';

export default function Dict({ toast }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');

  const list = useMemo(() => searchTerms(q, cat), [q, cat]);

  async function copyTerm(t) {
    const line = t.a ? `${t.e} (${t.a}) = ${t.z}` : `${t.e} = ${t.z}`;
    const ok = await copyText(line);
    toast(ok ? '已复制：' + line : '复制失败');
  }

  return (
    <div>
      <div style={{ marginTop: 4 }}>
        <div className="h1" style={{ fontSize: 22 }}>术语</div>
        <div className="sub" style={{ marginBottom: 0 }}>{TERMS.length} 条管系质检中英对照，离线可查</div>
      </div>

      <input className="input" style={{ marginTop: 12 }} placeholder="搜中英文或缩写，如 elbow / 弯头 / PWHT"
        value={q} onChange={e => setQ(e.target.value)} />

      <div className="chips" style={{ marginTop: 10 }}>
        {CATEGORIES.map(c => (
          <button key={c.id} className={'chip' + (cat === c.id ? ' on' : '')} onClick={() => setCat(c.id)}>{c.label}</button>
        ))}
      </div>

      <div className="small muted" style={{ margin: '8px 4px' }}>
        {list.length} 条{list.length === 0 ? ' —— 换个词试试' : '，点一下复制'}
      </div>

      {list.map(t => (
        <div className="list-item" key={t.e + t.z + t.c} onClick={() => copyTerm(t)}>
          <div className="grow">
            <div style={{ fontWeight: 600, fontSize: 14.5 }}>
              {t.e}{t.a ? <span className="tag" style={{ marginLeft: 6 }}>{t.a}</span> : null}
            </div>
            <div style={{ marginTop: 2 }}>{t.z}</div>
            {t.n && <div className="li-d">{t.n}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}
