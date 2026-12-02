import {jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment} from "react/jsx-runtime";import { useEffect, useRef, useState } from 'react';
import { useDictation } from '../lib/speech.js';
import MicButton from '../components/Mic.jsx';
import { TEMPLATES, newMeeting } from '../data/templates.js';
import { load, save, KEYS, copyText, shareText, today } from '../lib/store.js';
import { translateText, detectLang, sleep } from '../lib/translate.js';
import { SiteRecorder, fmtTime, marksToText } from '../lib/recorder.js';

const TARGETS = [
  { code: 'en', label: '英语' },
  { code: 'ja', label: '日语' },
  { code: 'ko', label: '韩语' },
  { code: 'ru', label: '俄语' },
  { code: 'de', label: '德语' }
];

export function buildMinutesText(m, bilingual = true) {
  const en = bilingual ? m.en : null;
  const L = [];
  const put = (cn, ex) => {
    const c = (cn || '').trim();
    if (!c) return;
    const e = (ex || '').trim();
    if (e && e !== c) L.push(c + '\n' + e);
    else L.push(c);
  };
  L.push('会议纪要 / MEETING MINUTES');
  L.push('────────────────────');
  if (m.date) L.push('日期 Date: ' + m.date);
  if (m.project) L.push('项目 / 船号 Project: ' + m.project);
  if (m.place) L.push('地点 Venue: ' + m.place);
  const att = (m.attendees || '').trim();
  if (att) {
    L.push('参会人员 Attendees:');
    L.push(att);
  }
  L.push('');
  m.sections.forEach((s, i) => {
    const es = en && en.sections ? en.sections[i] : null;
    const title = (s.title || '').trim();
    if (title || (s.points || '').trim()) {
      const et = es && es.title ? es.title : '';
      L.push(`${i + 1}. ${title}${et && et !== title ? '  /  ' + et : ''}`);
      if ((s.points || '').trim()) put(s.points, es && es.points);
      L.push('');
    }
  });
  const acts = m.actions.filter(a => (a.text || '').trim());
  if (acts.length) {
    L.push('待办事项 / ACTION ITEMS');
    acts.forEach((a, i) => {
      const ea = en && en.actions ? en.actions[m.actions.indexOf(a)] : null;
      const t = a.text.trim();
      const et = ea && ea.text ? ea.text : '';
      const line = `${i + 1}. ${t}${et && et !== t ? '  /  ' + et : ''}`;
      const meta = [];
      if ((a.owner || '').trim()) meta.push('责任人 Owner: ' + a.owner.trim());
      if (a.due) meta.push('期限 Due: ' + a.due);
      meta.push(a.done ? '已关闭 CLOSED' : '进行中 OPEN');
      L.push(line);
      L.push('   ' + meta.join('   '));
    });
    L.push('');
  }
  if ((m.conclusion || '').trim()) {
    L.push('其他 / 备注 Remarks');
    put(m.conclusion, en && en.conclusion);
    L.push('');
  }
  L.push('────────────────────');
  L.push('记录 Recorded by: 品质保障部 管系 QC');
  return L.join('\n');
}

export default function Minutes({ toast }) {
  const [meetings, setMeetings] = useState(() => load(KEYS.meetings, []));
  const [editingId, setEditingId] = useState(null);
  const [sheet, setSheet] = useState(false);

  // ── 现场记录（嘈杂环境：录音 + 打点，不靠识别）──
  const recRef = useRef(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [marks, setMarks] = useState([]);
  const [markText, setMarkText] = useState('');
  const [markTag, setMarkTag] = useState('问题');
  const [recResult, setRecResult] = useState(null);

  async function startRec() {
    try {
      const r = new SiteRecorder();
      await r.start(s2 => setElapsed(s2));
      recRef.current = r;
      setRecording(true); setMarks([]); setRecResult(null); setElapsed(0);
    } catch (e) {
      toast(e.message || '无法开始录音（检查麦克风权限）');
    }
  }

  function addMark() {
    const r = recRef.current;
    if (!r) return;
    const m = r.mark(markText, markTag);
    setMarks(r.marks.slice());
    setMarkText('');
    toast('已打点 ' + fmtTime(m.t));
  }

  async function stopRec() {
    const r = recRef.current;
    if (!r) return;
    const res = await r.stop();
    recRef.current = null;
    setRecording(false);
    if (res && res.blob) {
      setRecResult({ url: URL.createObjectURL(res.blob), type: res.type, duration: res.duration });
      setMarks(res.marks || []);
    }
  }

  function discardRec() {
    try { if (recResult && recResult.url) URL.revokeObjectURL(recResult.url); } catch (e) {}
    setRecResult(null); setMarks([]); setElapsed(0);
    toast('已删除');
  }

  async function exportAudio() {
    if (!recResult) return;
    const ext = /mp4|aac/.test(recResult.type) ? 'm4a' : 'webm';
    const a = document.createElement('a');
    a.href = recResult.url;
    a.download = '现场记录-' + new Date().toISOString().slice(0, 10) + '.' + ext;
    document.body.appendChild(a); a.click(); a.remove();
    toast('已导出音频（可在「文件」App 里找到）');
  }

  async function copyMarks() {
    const ok = await copyText(marksToText(marks, '现场记录 ' + new Date().toLocaleString('zh-CN')));
    toast(ok ? '打点清单已复制' : '复制失败');
  }

  useEffect(() => { save(KEYS.meetings, meetings); }, [meetings]);

  const current = meetings.find(m => m.id === editingId) || null;

  function create(tplId) {
    const m = newMeeting(tplId);
    m.date = today();
    setMeetings(prev => [m, ...prev]);
    setEditingId(m.id);
    setSheet(false);
  }

  function patch(id, fn) {
    setMeetings(prev => prev.map(m => m.id === id ? Object.assign({}, fn(m), { updatedAt: Date.now() }) : m));
  }

  function remove(id) {
    if (!confirm('删除这份会议纪要？')) return;
    setMeetings(prev => prev.filter(m => m.id !== id));
    if (editingId === id) setEditingId(null);
  }

  if (current) {
    return _jsx(MeetingEditor, { meeting: current, patch: fn => patch(current.id, fn), onBack: () => setEditingId(null),
      onDelete: () => remove(current.id), toast: toast,} );
  }

  return (
    _jsxs('div', { children: [
      _jsxs('div', { className: "row between" , style: { marginTop: 4 }, children: [
        _jsxs('div', { children: [
          _jsx('div', { className: "h1", style: { fontSize: 22 }, children: "会议纪要"})
          , _jsx('div', { className: "sub", style: { marginBottom: 0 }, children: "中文记录，一键出双语稿"})
        ]})
        , _jsx('button', { className: "btn primary sm"  , onClick: () => setSheet(true), children: "＋ 新建" })
      ]})

      , _jsxs('div', { className: "card", style: { marginTop: 12, borderColor: recording ? 'var(--danger)' : 'var(--line)' }, children: [
        _jsxs('div', { className: "row between" , children: [
          _jsxs('div', { children: [
            _jsx('strong', { style: { fontSize: 15 }, children: "🎙 现场记录" })
            , _jsx('div', { className: "small muted" , style: { marginTop: 2 }, children: 
              recording ? '录音中 ' + fmtTime(elapsed) : '嘈杂环境用：录音 + 打点，会后回听'
            })
          ]})
          , recording
            ? _jsx('button', { className: "btn sm danger"  , onClick: stopRec, children: "■ 停止" })
            : _jsx('button', { className: "btn sm primary"  , onClick: startRec, children: "开始录音"})
        ]})

        , recording && (
          _jsxs('div', { style: { marginTop: 12 }, children: [
            _jsx('div', { className: "chips", style: { marginBottom: 8 }, children: 
              ['问题', '整改', '材料', '进度', '船东/船检', '其他'].map(t => (
                _jsx('button', { className: 'chip' + (markTag === t ? ' on' : ''), onClick: () => setMarkTag(t), children: t}, t)
              ))
            })
            , _jsxs('div', { className: "row", children: [
              _jsx('input', { className: "input grow" , value: markText, placeholder: "一句话（可留空，只记时间点）",
                onChange: e => setMarkText(e.target.value),
                onKeyDown: e => { if (e.key === 'Enter') addMark(); },} )
              , _jsx('button', { className: "btn sm primary"  , onClick: addMark, children: "打点"})
            ]})
          ]})
        )

        , marks.length > 0 && (
          _jsxs(_Fragment, { children: [
            _jsx('div', { className: "divider",} )
            , marks.map((m, i) => (
              _jsxs('div', { className: "row", style: { padding: '5px 0', alignItems: 'flex-start' }, children: [
                _jsx('span', { className: "mono small" , style: { color: 'var(--accent)', flex: 'none' }, children: fmtTime(m.t)})
                , _jsxs('span', { className: "small", style: { marginLeft: 8 }, children: [
                  m.tag && _jsx('span', { className: "tag", children: m.tag}), m.text
                ]})
              ]}, i)
            ))
            , _jsxs('div', { className: "row wrap" , style: { marginTop: 10 }, children: [
              _jsx('button', { className: "btn sm ghost"  , onClick: copyMarks, children: "复制打点清单"})
              , recResult && _jsx('button', { className: "btn sm primary"  , onClick: exportAudio, children: "导出音频"})
              , recResult && _jsx('button', { className: "btn sm plain"  , onClick: discardRec, children: "删除"})
            ]})
          ]})
        )

        , !recording && !marks.length && (
          _jsx('div', { className: "hint", style: { marginTop: 8 }, children: "噪声下喊话转文字不可靠，所以这里保留完整录音 + 时间点标记：按「打点」记下这一刻的问题，会后按时间回听定位。音频只存本机。"

          })
        )
      ]})

      , meetings.length === 0 && (
        _jsxs('div', { className: "empty-state", children: [
          _jsx('span', { className: "big", children: "📝"}), "还没有纪要。"
          , _jsx('br', {} ), "选一个模板开始，比如「质量周例会」或「检验前会议」。"
          , _jsx('br', {} ), _jsx('br', {} )
          , _jsx('span', { style: { fontSize: 12 }, children: "开会时点议题下面的「🎤 语音」，边说边记，中文记录最快。" })
        ]})
      )

      , meetings.map(m => {
        const open = m.actions.filter(a => a.text.trim() && !a.done).length;
        const total = m.actions.filter(a => a.text.trim()).length;
        return (
          _jsxs('div', { className: "card meeting-card" , onClick: () => setEditingId(m.id), children: [
            _jsxs('div', { className: "row between" , style: { alignItems: 'flex-start' }, children: [
              _jsxs('div', { className: "grow", children: [
                _jsx('div', { style: { fontWeight: 600, fontSize: 15.5 }, children: m.title || '（未命名纪要）'})
                , _jsxs('div', { className: "small muted" , style: { marginTop: 3 }, children: [
                  m.date || '无日期', m.project ? ' · ' + m.project : ''
                ]})
              ]})
              , m.en && _jsx('span', { className: "tag ok" , children: "有外文版"})
            ]})
            , _jsxs('div', { style: { marginTop: 8 }, children: [
              total > 0
                ? _jsxs('span', { className: 'tag ' + (open ? 'warn' : 'ok'), children: ["待办 " , open, "/", total, " 未关闭" ]})
                : _jsx('span', { className: "tag gray" , children: "无待办"})
              , _jsxs('span', { className: "tag gray" , children: [m.sections.length, " 个议题" ]})
            ]})
          ]}, m.id)
        );
      })

      , _jsx('div', { className: "hint", style: { marginTop: 16 }, children: "纪要只存在这台手机上。需要发邮件时，打开纪要点「复制双语稿」，粘贴到邮件里即可。"

      })

      , sheet && (
        _jsx('div', { className: "sheet-scrim", onClick: () => setSheet(false), children: 
          _jsxs('div', { className: "sheet", onClick: e => e.stopPropagation(), children: [
            _jsx('h3', { children: "选择模板"})
            , TEMPLATES.map(t => (
              _jsx('button', { className: "list-item", style: { width: '100%', textAlign: 'left', font: 'inherit', color: 'inherit' },
                onClick: () => create(t.id), children: 
                _jsxs('div', { className: "grow", children: [
                  _jsx('div', { className: "li-t", children: t.label})
                  , t.hint && _jsx('div', { className: "li-d", children: t.hint})
                ]})
              }, t.id)
            ))
          ]})
        })
      )
    ]})
  );
}

function MeetingEditor({ meeting: m, patch, onBack, onDelete, toast }) {
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [showEn, setShowEn] = useState(true);
  const [dictLang, setDictLang] = useState('zh-CN');
  const [target, setTarget] = useState(null); // {kind:'section'|'action', i}
  const targetRef = useRef(null);
  targetRef.current = target;
  const pointRefs = useRef({});

  // 键盘话筒：聚焦到该议题的要点框，用键盘上的 🎤 说话（不需要任何授权）
  function useKeyboardMic(i) {
    const el = pointRefs.current[i];
    if (!el) return;
    el.focus();
    try { const n = el.value.length; el.setSelectionRange(n, n); } catch (e) {}
    toast('点键盘右下角的 🎤 说话');
  }

  // 口述内容通常没有换行，按句号拆成一行一条
  function splitIntoLines(i) {
    patch(x => {
      const sections = x.sections.map((s, j) => {
        if (j !== i) return s;
        const txt = (s.points || '').replace(/([。！？!?；;])\s*/g, '$1\n');
        const lines = txt.split('\n').map(t => t.trim()).filter(Boolean);
        return Object.assign({}, s, { points: lines.join('\n') });
      });
      return Object.assign({}, x, { sections });
    });
    toast('已按句分行');
  }

  const dict = useDictation({
    lang: dictLang,
    onFinal: t => {
      const tg = targetRef.current;
      if (!tg) return;
      const sep = (cur) => (cur && !/\n$/.test(cur) ? (cur.trim() ? '\n' : '') : '');
      if (tg.kind === 'section') {
        patch(x => {
          const sections = x.sections.map((s, j) => j === tg.i
            ? Object.assign({}, s, { points: (s.points || '') + sep(s.points || '') + t })
            : s);
          return Object.assign({}, x, { sections });
        });
      } else if (tg.kind === 'action') {
        patch(x => {
          const actions = x.actions.map((a, j) => j === tg.i
            ? Object.assign({}, a, { text: (a.text ? a.text + ' ' : '') + t })
            : a);
          return Object.assign({}, x, { actions });
        });
      }
    }
  });

  function micFor(kind, i) {
    const on = dict.listening && target && target.kind === kind && target.i === i;
    return {
      active: on,
      onClick: () => {
        if (on) { dict.stop(); return; }
        setTarget({ kind, i });
        targetRef.current = { kind, i };
        dict.start();
      },
      text: '语音'
    };
  }

  function set(field, value) { patch(x => Object.assign({}, x, { [field]: value })); }

  function setSection(i, field, value) {
    patch(x => {
      const sections = x.sections.map((s, j) => j === i ? Object.assign({}, s, { [field]: value }) : s);
      return Object.assign({}, x, { sections });
    });
  }
  function addSection() {
    patch(x => Object.assign({}, x, {
      sections: x.sections.concat([{ id: Date.now().toString(36) + 's', title: '', points: '' }])
    }));
  }
  function removeSection(i) {
    patch(x => Object.assign({}, x, { sections: x.sections.filter((_, j) => j !== i) }));
  }
  function setAction(i, field, value) {
    patch(x => {
      const actions = x.actions.map((a, j) => j === i ? Object.assign({}, a, { [field]: value }) : a);
      return Object.assign({}, x, { actions });
    });
  }
  function addAction() {
    patch(x => Object.assign({}, x, {
      actions: x.actions.concat([{ id: Date.now().toString(36) + 'a', text: '', owner: '', due: '', done: false }])
    }));
  }
  function removeAction(i) {
    patch(x => Object.assign({}, x, { actions: x.actions.filter((_, j) => j !== i) }));
  }

  async function translateOne(text, target) {
    const t = (text || '').trim();
    if (!t) return '';
    const from = detectLang(t);
    if (from === target) return t;
    const r = await translateText(t, from, target, { gap: 100 });
    return r.text;
  }

  async function generate() {
    const target = m.lang || 'en';
    const jobs = [];
    const out = {
      title: '', sections: m.sections.map(() => ({ title: '', points: '' })),
      actions: m.actions.map(() => ({ text: '' })), conclusion: '', lang: target, at: 0
    };
    if ((m.title || '').trim()) jobs.push({ text: m.title, apply: v => { out.title = v; } });
    m.sections.forEach((s, i) => {
      if ((s.title || '').trim()) jobs.push({ text: s.title, apply: v => { out.sections[i].title = v; } });
      const lines = (s.points || '').split('\n');
      const has = lines.some(l => l.trim());
      if (has) jobs.push({ lines, apply: v => { out.sections[i].points = v; } });
    });
    m.actions.forEach((a, i) => {
      if ((a.text || '').trim()) jobs.push({ text: a.text, apply: v => { out.actions[i].text = v; } });
    });
    if ((m.conclusion || '').trim()) jobs.push({ text: m.conclusion, apply: v => { out.conclusion = v; } });

    if (!jobs.length) { toast('先写点内容再翻译'); return; }
    setBusy(true); setPct(0);
    let done = 0;
    try {
      for (const job of jobs) {
        if (job.lines) {
          const res = [];
          for (const ln of job.lines) {
            if (!ln.trim()) { res.push(''); continue; }
            res.push(await translateOne(ln, target));
          }
          job.apply(res.join('\n'));
        } else {
          job.apply(await translateOne(job.text, target));
        }
        done++;
        setPct(Math.round((done / jobs.length) * 100));
        await sleep(60);
      }
      out.at = Date.now();
      patch(x => Object.assign({}, x, { en: out, enAt: Date.now(), lang: target }));
      toast('外文版已生成');
    } catch (e) {
      if (e.name === 'QuotaError') toast('今日在线翻译额度用完，明天再试');
      else toast(e.message || '翻译失败');
    } finally {
      setBusy(false); setPct(0);
    }
  }

  async function copyBilingual() {
    const txt = buildMinutesText(m, !!(m.en && m.en.sections));
    const ok = await copyText(txt);
    toast(ok ? '双语稿已复制，可粘贴到邮件' : '复制失败');
  }
  async function copyChinese() {
    const txt = buildMinutesText(m, false);
    const ok = await copyText(txt);
    toast(ok ? '中文稿已复制' : '复制失败');
  }
  async function doShare() {
    const txt = buildMinutesText(m, !!(m.en && m.en.sections));
    const ok = await shareText(txt, m.title || '会议纪要');
    if (!ok) toast('当前环境不支持分享，请用复制');
  }

  const stale = m.en && m.enAt && m.updatedAt > m.enAt + 1500;

  return (
    _jsxs('div', { children: [
      _jsxs('div', { className: "row between" , style: { marginTop: 4 }, children: [
        _jsx('button', { className: "btn sm plain"  , onClick: onBack, children: "‹ 返回" })
        , _jsx('button', { className: "btn sm plain"  , onClick: onDelete, children: "删除"})
      ]})

      , _jsxs('div', { className: "card", style: { marginTop: 8 }, children: [
        _jsxs('div', { className: "field-block", children: [
          _jsx('span', { className: "label", children: "标题"})
          , _jsx('input', { className: "input", value: m.title, placeholder: "例：管系质量周例会",
            onChange: e => set('title', e.target.value),} )
        ]})
        , _jsxs('div', { className: "grid2", children: [
          _jsxs('div', { children: [
            _jsx('span', { className: "label", children: "日期"})
            , _jsx('input', { className: "input", type: "date", value: m.date, onChange: e => set('date', e.target.value),} )
          ]})
          , _jsxs('div', { children: [
            _jsx('span', { className: "label", children: "项目 / 船号"  })
            , _jsx('input', { className: "input", value: m.project, placeholder: "例：N1049",
              onChange: e => set('project', e.target.value),} )
          ]})
        ]})
        , _jsxs('div', { className: "field-block", style: { marginTop: 10 }, children: [
          _jsx('span', { className: "label", children: "地点 / 会议形式"  })
          , _jsx('input', { className: "input", value: m.place, placeholder: "例：3 号会议室 / 现场"   ,
            onChange: e => set('place', e.target.value),} )
        ]})
        , _jsxs('div', { className: "field-block", style: { marginBottom: 0 }, children: [
          _jsx('span', { className: "label", children: "参会人员（每行一位，注明单位）"})
          , _jsx('textarea', { className: "textarea", rows: 3, style: { minHeight: 70 }, value: m.attendees,
            placeholder: '我方：张三（管系 QC）\n船东：Mr. Smith\n船检：BV — Mr. Dupont',
            onChange: e => set('attendees', e.target.value),} )
        ]})
      ]})

      , _jsxs('div', { className: "row between" , style: { marginTop: 4 }, children: [
        _jsx('div', { className: "section-title", style: { margin: '10px 4px 0' }, children: "会议内容"})
        , _jsxs('div', { className: "seg", children: [
          _jsx('button', { className: 'seg-item' + (dictLang === 'zh-CN' ? ' on' : ''), onClick: () => setDictLang('zh-CN'), children: "中"})
          , _jsx('button', { className: 'seg-item' + (dictLang === 'en-US' ? ' on' : ''), onClick: () => setDictLang('en-US'), children: "EN"})
        ]})
      ]})
      , dict.listening && (
        _jsxs('div', { className: "interim", style: { margin: '6px 4px 8px' }, children: ["🎤 正在听"
           , dictLang === 'zh-CN' ? '（中文）' : '（English）', "，说话内容会记到「"
          , target && target.kind === 'section' ? '第 ' + (target.i + 1) + ' 个议题' : '待办', "」"
          , dict.interim ? '：' + dict.interim : '…'
        ]})
      )
      , dict.error && _jsx('div', { className: "small", style: { color: 'var(--danger)', margin: '6px 4px 8px' }, children: dict.error})
      , m.sections.map((s, i) => (
        _jsxs('div', { className: "card", children: [
          _jsxs('div', { className: "sec-head", children: [
            _jsx('span', { className: "sec-n", children: i + 1})
            , _jsx('input', { className: "input", value: s.title, placeholder: "议题标题",
              onChange: e => setSection(i, 'title', e.target.value),} )
            , _jsx('button', { className: "btn sm plain"  , onClick: () => removeSection(i), children: "✕"})
          ]})
          , _jsx('textarea', { ref: el => { pointRefs.current[i] = el; }, className: "textarea", rows: 3, style: { minHeight: 78 },
            value: s.points, placeholder: "讨论要点，一行一条；可点下面「⌨️ 键盘话筒」用嘴说" ,
            onChange: e => setSection(i, 'points', e.target.value),} )
          , dict.listening && target && target.kind === 'section' && target.i === i && (
            _jsx('div', { className: "interim", children: dict.interim ? dict.interim : '在听…'})
          )
          , _jsxs('div', { className: "row wrap" , style: { marginTop: 8 }, children: [
            dict.supported && _jsx(MicButton, { ...micFor('section', i),} )
            , _jsx('button', { className: "btn sm ghost"  , onClick: () => useKeyboardMic(i), children: "⌨️ 键盘话筒" })
            , /[^\n]/.test((s.points || '').trim()) && /\.|。|！|？/.test(s.points) &&
              _jsx('button', { className: "btn sm plain"  , onClick: () => splitIntoLines(i), children: "分行"})
          ]})
        ]}, s.id)
      ))
      , _jsx('button', { className: "btn ghost block"  , onClick: addSection, children: "＋ 添加议题" })

      , _jsx('div', { className: "section-title", children: "待办事项"})
      , m.actions.map((a, i) => (
        _jsxs('div', { className: "card", children: [
          _jsxs('div', { className: "row", children: [
            _jsx('input', { className: "input grow" , value: a.text, placeholder: "要做什么",
              onChange: e => setAction(i, 'text', e.target.value),} )
            , dict.supported && _jsx(MicButton, { ...micFor('action', i), text: "说",} )
            , _jsx('button', { className: "btn sm plain"  , onClick: () => removeAction(i), children: "✕"})
          ]})
          , _jsxs('div', { className: "grid2", style: { marginTop: 8 }, children: [
            _jsx('input', { className: "input", value: a.owner, placeholder: "责任人",
              onChange: e => setAction(i, 'owner', e.target.value),} )
            , _jsx('input', { className: "input", type: "date", value: a.due,
              onChange: e => setAction(i, 'due', e.target.value),} )
          ]})
          , _jsxs('label', { className: "row small" , style: { marginTop: 10, color: 'var(--muted)' }, children: [
            _jsx('input', { type: "checkbox", checked: !!a.done, style: { width: 20, height: 20 },
              onChange: e => setAction(i, 'done', e.target.checked),} ), "已关闭"

          ]})
        ]}, a.id)
      ))
      , _jsx('button', { className: "btn ghost block"  , onClick: addAction, children: "＋ 添加待办" })

      , _jsx('div', { className: "section-title", children: "其他 / 备注"  })
      , _jsx('textarea', { className: "textarea", rows: 3, value: m.conclusion, placeholder: "其他需要记录的内容",
        onChange: e => set('conclusion', e.target.value),} )

      , _jsx('div', { className: "section-title", children: "外文版"})
      , _jsxs('div', { className: "card", children: [
        _jsxs('div', { className: "row", style: { alignItems: 'center' }, children: [
          _jsx('span', { className: "small muted grow"  , children: "输出语言"})
          , _jsx('select', { className: "select", style: { width: 120 }, value: m.lang || 'en',
            onChange: e => set('lang', e.target.value), children: 
            TARGETS.map(t => _jsx('option', { value: t.code, children: t.label}, t.code))
          })
        ]})
        , _jsx('button', { className: "btn primary block"  , style: { marginTop: 12 }, onClick: generate, disabled: busy, children: 
          busy ? _jsxs(_Fragment, { children: [_jsx('span', { className: "spin",} ), " 翻译中 "  , pct, "%"]}) : (m.en ? '重新生成外文版' : '生成外文版')
        })
        , busy && _jsx('div', { className: "progress", style: { marginTop: 10 }, children: _jsx('i', { style: { width: pct + '%' },} )})
        , stale && _jsx('div', { className: "hint", style: { marginTop: 8, color: 'var(--warn)' }, children: "内容有改动，建议重新生成外文版。"})
        , m.en && !stale && _jsx('div', { className: "hint", style: { marginTop: 8, color: 'var(--ok)' }, children: "外文版已生成，复制的双语稿里会带上。"})

        , _jsxs('div', { className: "row wrap" , style: { marginTop: 14 }, children: [
          _jsx('button', { className: "btn sm" , onClick: copyBilingual, children: "复制双语稿"})
          , _jsx('button', { className: "btn sm ghost"  , onClick: copyChinese, children: "复制中文稿"})
          , _jsx('button', { className: "btn sm ghost"  , onClick: doShare, children: "分享"})
        ]})
      ]})

      , m.en && showEn && (
        _jsxs(_Fragment, { children: [
          _jsxs('div', { className: "row between" , children: [
            _jsx('div', { className: "section-title", style: { margin: 0 }, children: "预览"})
            , _jsx('button', { className: "btn sm plain"  , onClick: () => setShowEn(false), children: "收起"})
          ]})
          , _jsx('pre', { className: "card mono" , style: { whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 12.5, lineHeight: 1.6 }, children: 
            buildMinutesText(m, true)
          })
        ]})
      )
    ]})
  );
}
