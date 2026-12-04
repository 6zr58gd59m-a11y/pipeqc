// 扩充包 5：结构（钢结构 / 船体结构 / 节点与装配）
// 用户不只做管系，也做结构，所以结构要作为独立一类

export const ST_SUBJECT = [
  { id: 'sk-beam', re: /梁|BEAM(?!\s*WELD)/i, zh: '梁', explain: '承受弯曲的水平构件。', why: '弯矩沿梁分布，翼板承弯、腹板承剪。', qc: '查翼板与腹板厚度、拼接位置（避开最大弯矩区）。', src: 'GB 50017' },
  { id: 'sk-column', re: /柱|COLUMN/i, zh: '柱', explain: '承受轴压的竖向构件。', why: '失稳往往先于屈服。', qc: '查长细比、垂直度、柱脚连接。', src: 'GB 50017' },
  { id: 'sk-girder', re: /主梁|次梁|格构|GIRDER/i, zh: '主梁 / 次梁', explain: '主梁承次梁传来的荷载。', why: '传力路径分层。', qc: '查主次梁连接做法（铰接/刚接）。', src: '—' },
  { id: 'sk-brace', re: /支撑|BRACE|斜撑/i, zh: '支撑（斜撑）', explain: '提供侧向刚度的斜向构件。', why: '抵抗风与地震。', qc: '查端部连接与长细比。', src: '—' },
  { id: 'sk-truss', re: /桁架|TRUSS/i, zh: '桁架', explain: '由杆件组成的三角形网格结构。', why: '杆件只受轴力，用料省。', qc: '查节点板与杆件偏心。', src: '—' },
  { id: 'sk-purlin', re: /檩条|PURLIN/i, zh: '檩条', explain: '屋面/墙面支承压型板的横向构件。', why: '—', qc: '查规格、间距、与刚架的连接。', src: '—' },
  { id: 'sk-plate-g', re: /节点板|GUSSET/i, zh: '节点板', explain: '连接多根杆件的板。', why: '把汇交杆件的力传开。', qc: '查板厚、螺栓/焊缝布置、是否偏心。', src: '—' },
  { id: 'sk-stiff', re: /加劲肋|STIFFENER/i, zh: '加劲肋', explain: '贴在腹板上的小板，防局部屈曲。', why: '腹板受压区易失稳。', qc: '查间距、与腹板的焊缝（通常角焊）。', src: 'GB 50017' },
  { id: 'sk-webhole', re: /腹板开孔|WEB\s?OPENING/i, zh: '腹板开孔', explain: '为穿管或减重在腹板开洞。', why: '—', qc: '查开孔位置（避开高剪区）与补强。', src: '—' },
  { id: 'sk-corbel', re: /牛腿|CORBEL/i, zh: '牛腿', explain: '柱上挑出的支承构件。', why: '支承吊车梁或平台梁。', qc: '查焊缝（多为全熔透）与加劲。', src: '—' },
  { id: 'sk-base', re: /柱脚|BASE\s?PLATE/i, zh: '柱脚/底板', explain: '柱与基础的连接板。', why: '把柱的轴力与弯矩传给基础。', qc: '查地脚螺栓位置、灌浆、二次浇筑。', src: '—' },
  { id: 'sk-anchor-bolt', re: /地脚螺栓|ANCHOR\s?BOLT/i, zh: '地脚螺栓', explain: '把结构固定在混凝土基础上。', why: '—', qc: '查埋深、垂直度、螺纹保护。', src: '—' }
];

export const ST_CONN = [
  { id: 'sc-weld-conn', re: /焊接连接|WELDED\s?CONN/i, zh: '焊接连接', explain: '构件直接焊死。', why: '刚度大、传力直接。', qc: '查焊缝等级与探伤比例。', src: 'GB 50017' },
  { id: 'sc-bolt-conn', re: /螺栓连接|BOLTED\s?CONN/i, zh: '螺栓连接', explain: '用螺栓连接，可拆装。', why: '现场安装方便。', qc: '查螺栓等级、孔径、终拧扭矩。', src: '—' },
  { id: 'sc-hybrid', re: /栓焊|HYBRID/i, zh: '栓焊混合连接', explain: '同一节点同时用螺栓与焊缝。', why: '兼顾刚度和安装。', qc: '查施工顺序：先栓后焊或先焊后栓，按图要求。', src: '—' },
  { id: 'sc-pin', re: /铰接|PINNED/i, zh: '铰接', explain: '只传力不传弯矩。', why: '允许转动，减少次应力。', qc: '查是否真的只按铰接做法（多焊了会变刚接）。', src: '—' },
  { id: 'sc-rigid', re: /刚接|RIGID/i, zh: '刚接', explain: '同时传力与弯矩。', why: '框架抗侧刚度靠它。', qc: '多为全熔透，查探伤。', src: '—' },
  { id: 'sc-slip', re: /摩擦面|抗滑移|SLIP\s?FACTOR/i, zh: '摩擦面/抗滑移系数', explain: '高强螺栓靠板面摩擦传力，系数取决于表面处理。', why: '—', qc: '查喷砂/除锈处理与抗滑移系数试验报告。', src: 'GB 50205' },
  { id: 'sc-hole', re: /螺栓孔|孔距|HOLE\s?GAGE/i, zh: '螺栓孔/孔距', explain: '孔的间距与边距。', why: '—', qc: '查孔距偏差；错孔不得随意扩孔，需按规定处理。', src: 'GB 50205' }
];

export const ST_TOL = [
  { id: 'st-vert', re: /垂直度偏差|柱垂直度/i, zh: '柱垂直度允许偏差', explain: '柱轴线偏离铅垂的允许值。', why: '倾斜会造成附加弯矩。', qc: '用经纬仪测，按规范逐根验收。', src: 'GB 50205' },
  { id: 'st-elev', re: /标高偏差|ELEVATION\s?TOL/i, zh: '标高允许偏差', explain: '安装标高的允许误差。', why: '影响后续设备就位。', qc: '用水准仪测。', src: 'GB 50205' },
  { id: 'st-span', re: /跨距|SPAN\s?TOL/i, zh: '跨距偏差', explain: '柱距/跨度的允许误差。', why: '—', qc: '查尺量记录。', src: 'GB 50205' },
  { id: 'st-straight', re: /直线度|弯曲矢高|STRAIGHTNESS/i, zh: '直线度/弯曲矢高', explain: '构件轴线的弯曲量。', why: '初始弯曲降低承载力。', qc: '查构件出厂验收与安装前复检。', src: '—' },
  { id: 'st-fit', re: /错边|对口错边|MISALIGNMENT/i, zh: '错边', explain: '两板对接时的错开量。', why: '错边造成应力集中。', qc: '查错边量（一般 ≤10% 板厚且 ≤3mm）。', src: '—' },
  { id: 'st-gap', re: /间隙|GAP\s?\d/i, zh: '装配间隙', explain: '构件对接时的缝隙。', why: '影响焊接质量。', qc: '逐处量，超差要修配不得强行组装。', src: '—' }
];

export const ST_FAB = [
  { id: 'sf-jig', re: /胎架|JIG|胎位/i, zh: '胎架', explain: '制作时支撑构件的定型支架。', why: '保证形状与尺寸一致。', qc: '查胎架刚度与精度，长期使用会变形。', src: '—' },
  { id: 'sf-dog', re: /马脚|卡马|DOG/i, zh: '马脚/卡马', explain: '临时焊上的定位铁件。', why: '固定装配位置。', qc: '完工必须割除并打磨补焊，残留＝缺陷。', src: '—' },
  { id: 'sf-allow', re: /余量|补偿量|ALLOWANCE/i, zh: '余量/补偿量', explain: '预留的加工量，抵焊接收缩。', why: '—', qc: '查下料单与工艺是否一致。', src: '—' },
  { id: 'sf-correct', re: /矫正|火工|FLAME\s?CORRECT/i, zh: '矫正（火焰/机械）', explain: '用加热或机械力把变形拉回。', why: '—', qc: '火焰矫正温度与冷却方式要按工艺，超温会改材质。', src: '—' },
  { id: 'sf-seq', re: /焊接顺序|WELD\s?SEQUENCE/i, zh: '焊接顺序', explain: '多道焊缝的施焊次序。', why: '顺序错＝变形大、残余应力高。', qc: '查工艺交底与现场执行（对称、分段退焊）。', src: '—' },
  { id: 'sf-assy', re: /预装|预拼装|TRIAL\s?ASSEMBLY/i, zh: '预装/预拼装', explain: '出厂前先装一遍验证。', why: '避免现场装不上。', qc: '查预装记录与问题闭环。', src: '—' },
  { id: 'sf-lift', re: /吊装|LIFTING|翻身/i, zh: '吊装/翻身', explain: '起吊与翻转作业。', why: '—', qc: '查吊点、吊耳规格、吊装方案与受力核算。', src: '—' }
];

export const KB_EXT5 = [...ST_SUBJECT, ...ST_CONN, ...ST_TOL, ...ST_FAB];
