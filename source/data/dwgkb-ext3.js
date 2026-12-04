// 扩充包 3：成批覆盖。策略是「规则族」——用带捕获组的模式覆盖整族写法，
// 而不是一条条枚举。一个 GB/T \d+ 覆盖几千个标准号，一个 M\d+ 覆盖全部螺纹。

export const STD_NUM = [
  { id: 'st-gb', re: /\bGB\s?\/?\s?T?\s?\d{3,5}(?:\.\d{1,2})?(?:[-—]\d{2,4})?\b/, zh: '国家标准 GB/GB/T', explain: 'GB 强制国标，GB/T 推荐国标，后面是标准号与年份。', why: '图纸引用标准号，等于把要求外包给标准。', qc: '必须查标准原文的版本年份，新旧版要求可能不同。', src: '—' },
  { id: 'st-cb', re: /\bCB\s?\/?\s?T?\s?\d{3,5}(?:[-—]\d{2,4})?\b/, zh: '船舶行业标准 CB/CB/T', explain: '船舶工业行业标准。', why: '船用件优先执行行标。', qc: '查是否为现行版本。', src: '—' },
  { id: 'st-jb', re: /\bJB\s?\/?\s?T?\s?\d{2,5}(?:[-—]\d{2,4})?\b/, zh: '机械行业标准 JB/JB/T', explain: '机械工业行业标准。', why: '通用机械件。', qc: '查现行版本。', src: '—' },
  { id: 'st-hg', re: /\bHG\s?\/?\s?T?\s?\d{3,5}(?:[-—]\d{2,4})?\b/, zh: '化工行业标准 HG/HG/T', explain: '石化管道法兰常用 HG/T 20592 系列。', why: '化工项目法兰垫片标准。', qc: '与项目采用的标准体系一致，不能混 ANSI。', src: '—' },
  { id: 'st-sh', re: /\bSH\s?\/\s?T\s?\d{3,5}(?:[-—]\d{2,4})?\b/, zh: '石化行业标准 SH/SH/T', explain: '石化工程建设标准。', why: '—', qc: '—', src: '—' },
  { id: 'st-astm', re: /\bASTM\s?[A-Z]\d{1,4}(?:[-—]\d{2,4})?\b/, zh: 'ASTM 美国材料标准', explain: 'A 开头是黑色金属（A36/A106/A312），D 是塑料/涂装，E 是试验方法。', why: '国际项目通用。', qc: '查具体牌号的化学成分与力学要求。', src: 'ASTM' },
  { id: 'st-asme', re: /\bASME\s?(?:B|VIII|IX|SEC)[\s.]*\w*/i, zh: 'ASME 美国机械工程师标准', explain: 'B16.5 法兰、B36.10 管径、VIII 压力容器、IX 焊接。', why: '压力容器与管系的国际基准。', qc: 'ASME IX 对应焊工与工艺评定。', src: 'ASME' },
  { id: 'st-api', re: /\bAPI\s?(?:5L|6D|610|650|598|1101)\b/i, zh: 'API 美国石油学会标准', explain: '5L 管线管、610 泵、650 储罐。', why: '油气行业强制。', qc: '—', src: 'API' },
  { id: 'st-iso', re: /\bISO\s?\d{3,5}(?:[-—]\d{1,4})?\b/, zh: 'ISO 国际标准', explain: 'ISO 9606 焊工、5817 焊缝质量、12944 防腐。', why: '国际通用。', qc: '—', src: 'ISO' },
  { id: 'st-en', re: /\bEN\s?\d{3,5}(?:[-—]\d{1,4})?\b/, zh: 'EN 欧洲标准', explain: 'EN 1092 法兰、EN 287 焊工、EN 10204 证书。', why: '欧标项目。', qc: 'EN 与 GB 法兰尺寸不通用。', src: 'EN' },
  { id: 'st-din', re: /\bDIN\s?\d{2,5}\b/, zh: 'DIN 德国标准', explain: '德标。', why: '—', qc: '—', src: 'DIN' },
  { id: 'st-jis', re: /\bJIS\s?[A-Z]\s?\d{3,4}(?:[-—]\d{2,4})?\b/, zh: 'JIS 日本标准', explain: 'G 钢材、B 机械、H 有色金属。', why: '日系项目与日造设备。', qc: 'JIS 牌号与 GB 不能直接代用。', src: 'JIS' },
  { id: 'st-aws', re: /\bAWS\s?D\d(?:\.\d)?\b/i, zh: 'AWS 焊接标准', explain: 'D1.1 钢结构焊接，最常引用。', why: '—', qc: 'PJP/F.P. 定义出自这里。', src: 'AWS' },
  { id: 'st-nace', re: /\bNACE\s?MR\d+|SSPC[- ]SP\d+/i, zh: 'NACE/SSPC 涂装标准', explain: 'SP10/Sa2½ 喷砂除锈等级。', why: '涂层附着力取决于表面处理。', qc: '查除锈等级与粗糙度。', src: 'NACE/SSPC' },
  { id: 'st-nb', re: /\bNB\s?\/?\s?T\s?47013\b/i, zh: 'NB/T 47013 承压设备无损检测', explain: '国内压力容器 NDT 的基准标准。', why: '—', qc: '查检测方法、等级与合格级别。', src: 'NB/T' },
  { id: 'st-gbt47013', re: /\b(?:RT|UT|MT|PT)\s?[ⅠⅡⅢIV1-3]\s?级/, zh: '无损检测技术等级', explain: 'Ⅰ级最严，Ⅲ级最松；另有合格级别（1/2/3 级）。', why: '等级决定缺陷允许尺寸。', qc: '技术等级与合格级别是两个概念，别混。', src: 'NB/T 47013' }
];

export const MATERIAL_FAMILY = [
  { id: 'mf-astm-a', re: /\bA\s?(36|106|105|516|240|312|182|333|335|350|694)\b/, zh: 'ASTM 材料牌号族', explain: 'A36 碳结钢、A106 高温管、A516 容器板、A312 不锈钢管、A350 低温锻件、A694 高强法兰。', why: '一套编号覆盖板/管/锻/法兰。', qc: '查具体 Gr 等级（如 A106 Gr.B）。', src: 'ASTM' },
  { id: 'mf-jis-ss', re: /\bSS\s?400\b|\bSM\s?400\b|\bSM\s?490\b|\bSUS\s?3\d{2}\b/i, zh: 'JIS 钢材牌号', explain: 'SS400 普通结构、SM490 焊接结构、SUS3xx 不锈钢。', why: '日标。', qc: 'SS400 不保证焊接性，重要焊缝要用 SM 系列。', src: 'JIS' },
  { id: 'mf-al', re: /\b(5\d{3}|6\d{3}|7\d{3})\s?[-T]?\d*\b(?=.*铝|AL)/i, zh: '铝合金牌号（5xxx/6xxx/7xxx）', explain: '5xxx 铝镁（不可热处理强化）、6xxx 铝镁硅（可强化）、7xxx 铝锌。', why: '5083 低温韧性好，是 LNG 罐常用。', qc: '铝焊要惰气保护，与钢接触要绝缘。', src: '—' },
  { id: 'mf-cuni2', re: /\b(90\/10|70\/30)\b/, zh: '铜镍合金比例', explain: '90/10 与 70/30 是铜镍比例，后者更耐蚀更贵。', why: '海水管系。', qc: '焊材要匹配，防铁污染。', src: '—' },
  { id: 'mf-hr', re: /\bHRB\s?\d{3}\b|\bHPB\s?\d{3}\b/, zh: '钢筋牌号', explain: 'HRB 热轧带肋，HPB 光圆；数字是屈服强度。', why: '土建基础配筋。', qc: '查复试报告。', src: 'GB/T 1499' },
  { id: 'mf-conc', re: /\bC\s?(15|20|25|30|35|40|45|50)\b(?=.*混凝土|CONC)/i, zh: '混凝土强度等级', explain: 'C30 表示立方体抗压强度标准值 30MPa。', why: '基础与地坪。', qc: '查试块报告。', src: 'GB/T 50010' }
];

export const FASTENER = [
  { id: 'fa-metric', re: /\bM\s?\d{1,2}(?:\s?[x×]\s?\d{1,3}(?:\.\d)?)?\b/, zh: '公制螺纹 M（直径×螺距）', explain: 'M 后是公称直径，× 后是螺距（省略为粗牙）。', why: '统一紧固件规格。', qc: '查螺纹规；左旋要标 LH。', src: 'GB/T 196' },
  { id: 'fa-grade', re: /\b(4\.6|4\.8|5\.6|8\.8|10\.9|12\.9)\b/, zh: '螺栓强度等级', explain: '小数点前是抗拉强度 1/100，后是屈强比。10.9 级是高强螺栓。', why: '等级决定预紧力。', qc: '等级与法兰压力等级匹配；高强螺栓要查扭矩记录。', src: 'GB/T 3098' },
  { id: 'fa-hsb', re: /\b10\.9S\b|\bHSFG\b|高强螺栓/i, zh: '高强度螺栓连接副（10.9S）', explain: 'S 表示钢结构用大六角高强螺栓。', why: '摩擦型连接靠预拉力传力。', qc: '查扭矩系数、初拧终拧记录、摩擦面抗滑移系数。', src: 'GB/T 1228' },
  { id: 'fa-washer', re: /垫圈|平垫|弹垫|WASHER/i, zh: '垫圈', explain: '平垫分散压力，弹垫防松。', why: '—', qc: '高强螺栓只能用配套垫圈，且不得重复使用。', src: '—' },
  { id: 'fa-unc', re: /\b\d+\/\d+\s?-\s?\d+\s?(?:UNC|UNF|UN)\b/i, zh: '英制螺纹（UNC/UNF）', explain: 'UNC 粗牙、UNF 细牙，前面是直径-每英寸牙数。', why: '美标设备接口。', qc: '与公制不能互配。', src: 'ASME B1.1' },
  { id: 'fa-ss-bolt', re: /\bA2-?70\b|\bA4-?80\b/i, zh: '不锈钢螺栓等级', explain: 'A2 304 系、A4 316 系，70/80 是抗拉强度等级。', why: '耐蚀场合。', qc: '不锈钢与碳钢接触会电偶腐蚀，要绝缘。', src: 'ISO 3506' }
];

export const FLANGE_FAMILY = [
  { id: 'fl-dn-pn', re: /\bDN\s?\d{1,4}\s?(?:PN|CL)\s?\d{1,4}\b/, zh: '法兰规格（DN+PN/CL）', explain: '通径+压力等级的组合写法。', why: '一次写清两个关键参数。', qc: '通径、压力等级、密封面型式三项都要对。', src: '—' },
  { id: 'fl-jis-k', re: /\b\d{1,2}\s?K\b(?=.*法兰|FLANGE)/i, zh: 'JIS 压力等级（10K/16K/20K）', explain: '日标用 K 表示压力等级。', why: '日系项目。', qc: '10K ≈ PN16 但不完全等价，按尺寸表对。', src: 'JIS B2220' },
  { id: 'fl-face', re: /密封面|RAISED\s?FACE|凸面|凹凸面|榫槽面/i, zh: '密封面型式', explain: '突面 RF、凹凸面 MFM、榫槽面 TG、环连接 RJ。', why: '不同型式配不同垫片。', qc: '垫片与密封面型式必须配对，错配必漏。', src: '—' },
  { id: 'fl-pair', re: /\bWN\b|\bSO\b|\bBL\b|\bLJ\b|\bSW\s?FLANGE|\bTHD\b/, zh: '法兰型式（WN/SO/BL/LJ/SW/THD）', explain: 'WN 带颈对焊、SO 带颈平焊、BL 盲板、LJ 松套、SW 承插、THD 螺纹。', why: '型式决定适用压力与安装方式。', qc: '高压用 WN，SO 只能中低压。', src: 'ASME B16.5' }
];

export const VALVE_MODEL = [
  { id: 'vm-code', re: /\b[ZJQDHAGXPYL]\s?\d{1,2}[A-Z]\d{1,2}[A-Z]?\s?-\s?\d{1,3}[A-Z]?\b/, zh: '中国阀门型号编码', explain: '首字母是类型：Z 闸阀、J 截止阀、Q 球阀、D 蝶阀、H 止回阀、A 安全阀、G 隔膜阀、X 旋塞阀、Y 减压阀、P 排污阀；随后数字表示驱动/连接/结构形式；末尾是压力等级与阀体材质（C 碳钢、P 不锈钢、R 铬钼钢）。', why: '一个编码把类型、结构、压力、材质全说清。', qc: '逐位对照：类型错=用错阀；材质 C/P/R 错=介质不兼容。', src: 'GB/T 32808' },
  { id: 'vm-body', re: /\b(?:阀体|BODY)\s?(?:C|P|R|V)\b/, zh: '阀体材质代号', explain: 'C 碳钢、P 铬镍不锈钢、R 铬钼钢、V 铬钼钒钢。', why: '材质决定耐蚀与耐温。', qc: '与介质、温度对照，不能只看压力等级。', src: '—' },
  { id: 'vm-act', re: /气动|电动|液动|手动|PNEUMATIC|ELECTRIC/i, zh: '阀门驱动方式', explain: '手动/气动/电动/液动。', why: '决定控制方式与失效位置。', qc: '气动阀查气开气闭（FO/FC）与气源压力。', src: '—' },
  { id: 'vm-trim', re: /阀座|阀芯|TRIM|SEAT|DISC/i, zh: '阀内件（阀座/阀芯）', explain: '密封与节流的关键零件。', why: '内件材质决定寿命。', qc: '查内件材质与硬化处理。', src: '—' }
];

export const ELEC = [
  { id: 'el-cable', re: /\b(YJV|VV|KVV|YJV22|BV|RVV)\s?-?\s?\d+(?:\.\d+)?\s?\/\s?\d+(?:\.\d+)?\s?kV\b/i, zh: '电缆型号（YJV/VV/KVV + 电压）', explain: 'YJ 交联聚乙烯、V 聚氯乙烯、K 控制电缆；22 表示钢带铠装；后面是电压等级 kV。', why: '型号决定绝缘、护套与适用场合。', qc: '查截面、芯数、阻燃等级；铠装层要接地。', src: 'GB/T 12706' },
  { id: 'el-section', re: /\d{1,3}(?:\.\d)?\s?(?:mm2|mm²|平方)/, zh: '电缆/导线截面（mm²）', explain: '导体截面积，决定载流量。', why: '截面不足会发热甚至起火。', qc: '查实际截面与设计一致（有偷工减料）。', src: '—' },
  { id: 'el-volt', re: /\b(220|380|400|440|690|1000|6000|10000|11000)\s?V\b/, zh: '电压等级', explain: '常见 220/380V 低压，6/10kV 中压。', why: '—', qc: '查设备铭牌与设计一致。', src: '—' },
  { id: 'el-ip', re: /\bIP\s?\d{2}\b/, zh: '防护等级 IP', explain: '第一位防尘（0-6），第二位防水（0-8）。IP65 防尘防喷水。', why: '决定能否用于户外/潮湿处。', qc: '查铭牌与安装环境匹配。', src: 'GB/T 4208' },
  { id: 'el-ex', re: /\bEx\s?[a-z]{1,3}\s?(?:II|I)\s?[A-C]\s?T\d\b|\bExd\b|\bExe\b/i, zh: '防爆等级 Ex', explain: 'd 隔爆、e 增安、i 本安；II 类气体环境；T1-T6 温度组别。', why: '爆炸危险区域必须用防爆设备。', qc: '查防爆证书与区域等级匹配。', src: 'GB 3836' },
  { id: 'el-motor', re: /\b\d+(\.\d+)?\s?kW\b/i, zh: '功率 kW', explain: '电机或设备功率。', why: '—', qc: '查铭牌；启动方式与保护整定要匹配。', src: '—' },
  { id: 'el-tray', re: /桥架|托盘|TRAY|LADDER/i, zh: '电缆桥架', explain: '敷设电缆的支架。', why: '—', qc: '查规格、厚度、接地跨接。', src: '—' },
  { id: 'el-gnd', re: /接地|GROUND|EARTH|PE\b/i, zh: '接地', explain: 'PE 保护接地。', why: '防触电。', qc: '查接地电阻与跨接完整性。', src: '—' }
];

export const INST = [
  { id: 'in-tag', re: /^(?:FT|PT|TT|LT|AT|DT|ST|VT|ZT|XT|KT|ET|GT|HT|MT|RT|WT|YT|FI|PI|TI|LI|AI|DI|SI|VI|ZI|FV|PV|TV|LV|AV|XV|SV|PSV|PRV|SDV|BDV|MOV|CV|HV|FT|FIC|PIC|TIC|LIC|AIC)\s?-?\s?\d{2,4}\b/, zh: '仪表位号（功能字母+回路号）', explain: '第一位是被测变量（F 流量、P 压力、T 温度、L 液位、A 分析），后续字母是功能（T 变送、I 指示、C 控制、V 阀、S 开关、A 报警）。', why: '一套字母规则覆盖全厂仪表。', qc: '位号与仪表台账、回路图一致；功能字母错=理解错用途。', src: 'ISA-5.1' },
  { id: 'in-signal', re: /4\s?[-~]\s?20\s?mA|HART|MODBUS|PROFIBUS/i, zh: '信号制式（4-20mA/HART/总线）', explain: '4-20mA 模拟量，HART 在模拟量上叠数字信号。', why: '统一信号便于接入 DCS。', qc: '查回路供电方式（两线制/四线制）。', src: '—' },
  { id: 'in-range', re: /量程|RANGE\s?\d|\d+\s?[-~]\s?\d+\s?(?:kPa|MPa|bar|℃|°C|m3\/h)/i, zh: '量程', explain: '仪表可测范围。', why: '量程选小了测不到，选大了精度差。', qc: '查量程与工艺参数匹配，且工作点在 30~70% 区间最佳。', src: '—' },
  { id: 'in-accuracy', re: /精度\s?\d(\.\d)?\s?级|ACCURACY/i, zh: '精度等级', explain: '0.5 级表示误差 ±0.5%。', why: '—', qc: '查检定证书与精度等级。', src: '—' },
  { id: 'in-loop', re: /回路|LOOP\s?NO/i, zh: '回路号', explain: '一个控制回路的编号。', why: '—', qc: '查回路图与接线一致。', src: '—' }
];

export const COATING = [
  { id: 'co-sa', re: /\bSa\s?2\.?5\b|\bSa\s?3\b|\bSa\s?2\b/, zh: '喷砂除锈等级 Sa', explain: 'Sa3 最高（近白），Sa2½ 很彻底（常用），Sa2 彻底。', why: '涂层寿命一半取决于表面处理。', qc: '查除锈等级与粗糙度（通常 40~75μm）。', src: 'ISO 8501' },
  { id: 'co-dft', re: /\bDFT\b|干膜厚度|\d{2,3}\s?μm/i, zh: '干膜厚度 DFT', explain: '涂层固化后的厚度（μm）。', why: '太薄防腐不够，太厚易开裂。', qc: '按 80-20 规则测点，记录每道漆厚度。', src: '—' },
  { id: 'co-system', re: /底漆|中间漆|面漆|PRIMER|TOPCOAT|\d+\s?[x×]\s?\d{2,3}\s?μm/, zh: '涂层体系（底/中/面）', explain: '如 2×75μm 表示两道各 75μm。', why: '分层功能不同：底漆防锈、面漆耐候。', qc: '查道数、间隔时间、配套性。', src: '—' },
  { id: 'co-ral', re: /\bRAL\s?\d{4}\b|\bN\d(\.\d)?\b(?=.*色)/, zh: '颜色代号 RAL', explain: 'RAL 工业色卡编号。', why: '统一外观。', qc: '查色卡比对，色差要在允许范围。', src: 'RAL' },
  { id: 'co-adh', re: /附着力|ADHESION|拉拔/i, zh: '附着力', explain: '涂层与基材的结合强度。', why: '—', qc: '查拉拔试验值（MPa）。', src: '—' }
];

export const WELD_DEFECT = [
  { id: 'wd-porosity', re: /气孔|POROSITY/i, zh: '气孔', explain: '焊缝内部的气体孔洞，多因潮湿、油污、保护不良。', why: '减少有效截面、成为裂纹源。', qc: 'RT/UT 可查；超标按标准判废。', src: 'ISO 6520' },
  { id: 'wd-slag', re: /夹渣|SLAG/i, zh: '夹渣', explain: '熔渣未清干净被包在焊缝里。', why: '多层焊层间清理不到位。', qc: 'RT 可见；查层间清渣记录。', src: '—' },
  { id: 'wd-lof', re: /未熔合|LACK\s?OF\s?FUSION/i, zh: '未熔合', explain: '焊道与母材或焊道之间没熔透。', why: '电流小、速度快、坡口脏。', qc: 'UT 最敏感；全熔透节点的头号缺陷。', src: '—' },
  { id: 'wd-lop', re: /未焊透|LACK\s?OF\s?PENETRATION/i, zh: '未焊透', explain: '根部没焊到。', why: '间隙小、钝边大、电流不足。', qc: 'RT 可见；全熔透要求下为致命缺陷。', src: '—' },
  { id: 'wd-under', re: /咬边|UNDERCUT/i, zh: '咬边', explain: '焊缝边缘母材被电弧挖出的沟槽。', why: '电流大、角度不对。', qc: '量深度；超标削弱截面。', src: '—' },
  { id: 'wd-crack', re: /裂纹|CRACK/i, zh: '裂纹', explain: '最危险的缺陷，分热裂纹与冷裂纹（氢致）。', why: '冷裂纹有延迟性，焊后数小时才出现。', qc: '任何裂纹都判废，必须刨除重焊；查预热与氢源。', src: '—' },
  { id: 'wd-overlap', re: /焊瘤|OVERLAP/i, zh: '焊瘤', explain: '熔敷金属溢出到母材外。', why: '—', qc: '影响外观与应力集中，需打磨。', src: '—' },
  { id: 'wd-spatter', re: /飞溅|SPATTER/i, zh: '飞溅', explain: '焊接时溅出的金属颗粒。', why: '—', qc: '不锈钢表面飞溅会引起点蚀，必须清除。', src: '—' }
];

export const TEST_PRESS = [
  { id: 'tp-design', re: /设计压力|DESIGN\s?PRESSURE/i, zh: '设计压力', explain: '容器/管道设计的基准压力。', why: '所有强度计算都按它。', qc: '查与工艺条件一致，且不低于最高工作压力。', src: '—' },
  { id: 'tp-test', re: /试验压力|TEST\s?PRESSURE/i, zh: '试验压力', explain: '通常为设计压力的 1.25~1.5 倍。', why: '验证强度与密封。', qc: '查压力表精度、保压时间、有无渗漏。', src: '—' },
  { id: 'tp-leak', re: /泄漏试验|LEAK\s?TEST|气密/i, zh: '泄漏试验', explain: '查密封性。', why: '—', qc: '查试验介质、压力、方法（发泡/压降/氦检）。', src: '—' },
  { id: 'tp-vac', re: /真空试验|VACUUM\s?TEST/i, zh: '真空试验', explain: '抽真空检漏。', why: '—', qc: '查真空度与保持时间。', src: '—' },
  { id: 'tp-mpa', re: /\b\d+(\.\d+)?\s?(?:MPa|kPa|bar|psi)\b/i, zh: '压力值', explain: 'MPa/kPa/bar/psi 单位。1 bar≈0.1MPa≈14.5psi。', why: '—', qc: '注意单位换算，图纸与仪表单位要对上。', src: '—' }
];

export const HULL_EXTRA2 = [
  { id: 'hx-block', re: /总段|分段|片体|BLOCK\s?[A-Z0-9]/i, zh: '总段/分段/片体', explain: '船体建造的分级：片体→分段→总段。', why: '分级预制再合拢。', qc: '查分段名与吊装方案、合拢口余量。', src: '—' },
  { id: 'hx-lug', re: /吊马|吊耳|LIFTING\s?LUG/i, zh: '吊耳/吊马', explain: '焊在构件上用于起吊的附件。', why: '—', qc: '查规格、焊接、探伤；用后割除要补焊打磨。', src: '—' },
  { id: 'hx-temp', re: /马板|加强材|TEMP\s?STRONG|临时加强/i, zh: '临时加强/马板', explain: '施工期临时加的固定件。', why: '防变形。', qc: '完工必须割除并修补，残留就是缺陷。', src: '—' },
  { id: 'hx-fit', re: /余量|ALLOWANCE|补偿量/i, zh: '余量/补偿量', explain: '下料时预留的加工余量。', why: '焊接收缩要补偿。', qc: '查余量是否按工艺留、切割后是否修整。', src: '—' },
  { id: 'hx-distort', re: /变形|DISTORTION|矫正/i, zh: '变形与矫正', explain: '焊接引起的角变形/弯曲。', why: '—', qc: '查矫正方式（火焰/机械），火焰矫正温度不得超限。', src: '—' }
];

export const DRAW_FIELD = [
  { id: 'df-drawn', re: /DRAWN|制图|设计/i, zh: '制图/设计栏', explain: '谁画的、谁设计的。', why: '责任追溯。', qc: '有问题找对人。', src: '—' },
  { id: 'df-check', re: /CHECKED|校对|审核/i, zh: '校对/审核栏', explain: '谁校核的。', why: '—', qc: '—', src: '—' },
  { id: 'df-appr', re: /APPROVED|批准|审定/i, zh: '批准栏', explain: '谁批准的。', why: '—', qc: '—', src: '—' },
  { id: 'df-date', re: /DATE|日期|\d{4}[-\/.]\d{1,2}[-\/.]\d{1,2}/, zh: '日期', explain: '出图或修改日期。', why: '确认版本时效。', qc: '与变更单日期对照。', src: '—' },
  { id: 'df-weight', re: /WEIGHT|重量|\d+(\.\d+)?\s?kg/i, zh: '重量', explain: '构件或总重。', why: '吊装与运输核算。', qc: '实际称重与图纸偏差大要通知技术。', src: '—' },
  { id: 'df-ecn', re: /\bECN\b|\bECR\b|变更单|修改单/i, zh: '变更单号 ECN/ECR', explain: '工程变更通知。', why: '图纸修改的依据。', qc: '查变更单是否已落实到当前版次。', src: '—' },
  { id: 'df-qty', re: /QTY|数量|件数/i, zh: '数量', explain: '件数。', why: '备料依据。', qc: '与明细栏、实际到货对账。', src: '—' }
];

export const KB_EXT3 = [
  ...STD_NUM, ...MATERIAL_FAMILY, ...FASTENER, ...FLANGE_FAMILY, ...VALVE_MODEL,
  ...ELEC, ...INST, ...COATING, ...WELD_DEFECT, ...TEST_PRESS, ...HULL_EXTRA2, ...DRAW_FIELD
];
