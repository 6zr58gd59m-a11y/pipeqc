import {jsxs as _jsxs, jsx as _jsx} from "react/jsx-runtime";import { useMemo, useState } from 'react';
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
    _jsxs('div', { children: [
      _jsxs('div', { style: { marginTop: 4 }, children: [
        _jsx('div', { className: "h1", style: { fontSize: 22 }, children: "术语"})
        , _jsxs('div', { className: "sub", style: { marginBottom: 0 }, children: [TERMS.length, " 条管系质检中英对照，离线可查" ]})
      ]})

      , _jsx('input', { className: "input", style: { marginTop: 12 }, placeholder: "搜中英文或缩写，如 elbow / 弯头 / PWHT"     ,
        value: q, onChange: e => setQ(e.target.value),} )

      , _jsx('div', { className: "chips", style: { marginTop: 10 }, children: 
        CATEGORIES.map(c => (
          _jsx('button', { className: 'chip' + (cat === c.id ? ' on' : ''), onClick: () => setCat(c.id), children: c.label}, c.id)
        ))
      })

      , _jsxs('div', { className: "small muted" , style: { margin: '8px 4px' }, children: [
        list.length, " 条" , list.length === 0 ? ' —— 换个词试试' : '，点一下复制'
      ]})

      , list.map(t => (
        _jsx('div', { className: "list-item", onClick: () => copyTerm(t), children: 
          _jsxs('div', { className: "grow", children: [
            _jsxs('div', { style: { fontWeight: 600, fontSize: 14.5 }, children: [
              t.e, t.a ? _jsx('span', { className: "tag", style: { marginLeft: 6 }, children: t.a}) : null
            ]})
            , _jsx('div', { style: { marginTop: 2 }, children: t.z})
            , t.n && _jsx('div', { className: "li-d", children: t.n})
          ]})
        }, t.e + t.z + t.c)
      ))
    ]})
  );
}
