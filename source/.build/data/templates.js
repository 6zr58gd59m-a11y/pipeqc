// 会议纪要模板：管系质检常见会议
export const TEMPLATES = [
  {
    id: 'weekly',
    label: '质量周例会',
    title: '管系质量周例会',
    sections: ['上次会议遗留事项', '本周检验完成情况', '发现问题与整改', '船东 / 船检意见', '下周计划'],
    hint: '记录本周焊口完成数、报检数、返修数等'
  },
  {
    id: 'preinsp',
    label: '检验前会议',
    title: '管系检验前会议（Pre-inspection Meeting）',
    sections: ['检验范围与依据', 'ITP 与停检点', '报检流程与见证', '文件提交要求', '现场条件与安全'],
    hint: '与船东 / 船检确认检验安排'
  },
  {
    id: 'punch',
    label: '意见关闭会',
    title: '意见关闭会（Punch List & Comment Closure）',
    sections: ['船东意见', '船检意见', '关闭计划与责任人', '遗留争议'],
    hint: '逐条过尾项清单，确认关闭证据'
  },
  {
    id: 'ncr',
    label: 'NCR 专题会',
    title: '不合格品（NCR）处置专题会',
    sections: ['NCR 描述', '原因分析', '处置方案', '纠正与预防措施'],
    hint: '记录 NCR 编号、涉及管线与焊口'
  },
  {
    id: 'prod',
    label: '生产协调会',
    title: '管系生产协调会',
    sections: ['图纸与材料状态', '预制进度', '安装进度', '阻碍与支援需求'],
    hint: '与生产、技术、采购同步'
  },
  {
    id: 'blank',
    label: '空白纪要',
    title: '',
    sections: ['议题一'],
    hint: ''
  }
];

export function newMeeting(tplId) {
  const tpl = TEMPLATES.find(t => t.id === tplId) || TEMPLATES[0];
  const stamp = Date.now().toString(36);
  return {
    id: stamp + Math.random().toString(36).slice(2, 6),
    tpl: tpl.id,
    title: tpl.title,
    date: '',
    project: '',
    place: '',
    attendees: '',
    sections: tpl.sections.map((s, i) => ({ id: stamp + '-s' + i, title: s, points: '' })),
    actions: [{ id: stamp + '-a0', text: '', owner: '', due: '', done: false }],
    conclusion: '',
    en: null,
    enAt: 0,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
}
