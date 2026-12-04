// 扩充包 4：CCS 入级规范 / IGC 规则术语（船体主尺度、舱室、结构、试验、检验）
// 这批补的是「有名字但讲不出意思」的术语——之前被词形兜底吞掉的那部分

export const PRINCIPAL = [
  { id: 'pr-loa', re: /总长|L\.?O\.?A\b/i, zh: '总长 LOA', explain: '船首到船尾的最外端距离。', why: '决定码头、船坞、运河的适配。', qc: '与船检证书核对。', src: 'CCS 规范' },
  { id: 'pr-lbp', re: /垂线间长|\bL\.?B\.?P\b/i, zh: '垂线间长 LBP', explain: '首垂线到舵柱/尾垂线的距离，是强度的计算基准。', why: '总纵强度按 LBP 计算。', qc: '与图纸标注区分，别用总长替代。', src: 'CCS 规范' },
  { id: 'pr-breadth', re: /型宽|\bB\s?=\s?\d/i, zh: '型宽 B', explain: '舷侧外板内侧到内侧的最大宽度（不含外板厚度）。', why: '决定舱容与稳性。', qc: '型宽含不含板厚要看清定义。', src: 'CCS 规范' },
  { id: 'pr-depth', re: /型深|\bD\s?=\s?\d/i, zh: '型深 D', explain: '基线到上甲板边线的垂直距离。', why: '决定干舷与舱容。', qc: '与干舷计算关联。', src: 'CCS 规范' },
  { id: 'pr-draft', re: /设计吃水|吃水|DRAFT/i, zh: '吃水', explain: '水线到龙骨底的距离。', why: '决定排水量与载重。', qc: '查水尺标记与证书。', src: 'CCS 规范' },
  { id: 'pr-freeboard', re: /干舷|FREEBOARD/i, zh: '干舷', explain: '型深减设计吃水，即甲板线到水线的距离。', why: '保证储备浮力与抗沉性。', qc: '干舷不足会被船级社拒绝发证。', src: '载重线公约' },
  { id: 'pr-frame', re: /肋距|FRAME\s?SPACE/i, zh: '肋距', explain: '相邻肋骨之间的距离，通常 600~800mm。', why: '决定骨材密度与板厚配比。', qc: '查实际肋距与图纸一致（影响分段对接）。', src: 'CCS 规范' },
  { id: 'pr-sheer', re: /舷弧|SHEER/i, zh: '舷弧', explain: '甲板在首尾向上翘起的曲线。', why: '增加首尾储备浮力、减少上浪。', qc: '查舷弧高度。', src: 'CCS 规范' },
  { id: 'pr-camber', re: /梁拱|CAMBER/i, zh: '梁拱', explain: '甲板横向的拱起（中间高两边低）。', why: '便于排水。', qc: '查拱高（通常 B/50）。', src: 'CCS 规范' },
  { id: 'pr-capacity', re: /舱容|CAPACITY|m3\b|m³/i, zh: '舱容', explain: '舱室容积（m³）。', why: '决定装载量。', qc: '查容积表与实测。', src: '—' },
  { id: 'pr-dwt', re: /载重量|DWT|DEADWEIGHT/i, zh: '载重量 DWT', explain: '满载排水量减空船重量。', why: '营运能力指标。', qc: '—', src: '—' }
];

export const SUBDIV = [
  { id: 'sd-subdiv', re: /分舱|SUBDIVISION/i, zh: '分舱', explain: '用舱壁把船体分成若干水密舱室。', why: '破舱进水时限制进水量，保证不沉。', qc: '查分舱布置与破舱稳性计算书。', src: 'SOLAS' },
  { id: 'sd-damage', re: /破舱稳性|DAMAGE\s?STABILITY/i, zh: '破舱稳性', explain: '某舱破损进水后仍能保持的稳性。', why: '法定要求。', qc: '查计算书与船级社批准。', src: 'SOLAS' }
];

export const SPACES = [
  { id: 'sp-pump', re: /泵舱|PUMP\s?ROOM/i, zh: '泵舱', explain: '布置货泵与管系的舱室。', why: '—', qc: '查通风、气体探测、隔离（防货舱气体窜入）。', src: 'IGC' },
  { id: 'sp-engine', re: /机舱|ENGINE\s?ROOM/i, zh: '机舱', explain: '主机与辅机所在舱。', why: '—', qc: '查防火分隔与逃生通道。', src: 'SOLAS' },
  { id: 'sp-fore', re: /艏尖舱|FORE\s?PEAK/i, zh: '艏尖舱', explain: '首部最前端的舱。', why: '防撞缓冲、调整纵倾。', qc: '查防撞舱壁位置。', src: 'CCS' },
  { id: 'sp-aft', re: /艉尖舱|AFT\s?PEAK/i, zh: '艉尖舱', explain: '尾部最末端的舱。', why: '—', qc: '—', src: 'CCS' },
  { id: 'sp-cofferdam', re: /隔离空舱|隔离舱|COFFERDAM/i, zh: '隔离空舱', explain: '两种不同介质舱室之间的空舱。', why: '防止渗漏互窜，也便于检测泄漏。', qc: '查是否保持空舱、有无探测装置。', src: 'IGC' },
  { id: 'sp-ballast', re: /压载舱|BALLAST\s?TANK/i, zh: '压载舱', explain: '装压载水调整吃水与稳性。', why: '—', qc: '查涂层（PSPC 要求）与舱容。', src: '—' },
  { id: 'sp-cargo', re: /货舱|CARGO\s?HOLD|CARGO\s?TANK/i, zh: '货舱/液货舱', explain: '装货的舱室。', why: '—', qc: '查舱容、涂层/材质、密性。', src: '—' },
  { id: 'sp-sludge', re: /污油水舱|SLUDGE|SLOP/i, zh: '污油水舱', explain: '收集含油污水。', why: '防污染。', qc: '查容积与排放管路。', src: 'MARPOL' },
  { id: 'sp-lo', re: /滑油舱|LUB\.?\s?OIL/i, zh: '滑油舱', explain: '储存润滑油。', why: '—', qc: '查与燃油舱隔离。', src: '—' },
  { id: 'sp-fw', re: /淡水舱|FRESH\s?WATER/i, zh: '淡水舱', explain: '储存淡水。', why: '—', qc: '查涂层（饮用水舱要求无毒涂层）。', src: '—' },
  { id: 'sp-chain', re: /锚链舱|CHAIN\s?LOCKER/i, zh: '锚链舱', explain: '存放锚链。', why: '—', qc: '查排水与通风。', src: '—' },
  { id: 'sp-steering', re: /舵机舱|STEERING\s?GEAR/i, zh: '舵机舱', explain: '布置舵机。', why: '—', qc: '查应急操舵与防火分隔。', src: 'SOLAS' }
];

export const OPENING = [
  { id: 'op-mh', re: /人孔|MANHOLE/i, zh: '人孔', explain: '供人员进出的圆形开口，通常 DN450~600。', why: '检查与检修必须能进人。', qc: '查位置、加强、盖板密封。', src: '—' },
  { id: 'op-hh', re: /手孔|HANDHOLE/i, zh: '手孔', explain: '仅供伸手操作的小开口。', why: '免开大人孔。', qc: '查密封与加强。', src: '—' },
  { id: 'op-vent', re: /透气孔|空气管|AIR\s?PIPE|\bVENT\s?PIPE/i, zh: '空气管/透气孔', explain: '舱柜呼吸用，防止注排时超压或真空。', why: '—', qc: '查管口高度与防火网。', src: '—' },
  { id: 'op-sound', re: /测量管|SOUNDING\s?PIPE/i, zh: '测量管', explain: '测液位的管子。', why: '—', qc: '查位置、封盖、防溢流。', src: '—' },
  { id: 'op-fill', re: /注入管|FILL\s?PIPE/i, zh: '注入管', explain: '向舱内注液。', why: '—', qc: '查与测量管分开设置。', src: '—' },
  { id: 'op-suct', re: /吸口|SUCTION/i, zh: '吸口', explain: '泵的吸入端。', why: '—', qc: '查吸口高度与滤网（防抽空）。', src: '—' },
  { id: 'op-overflow', re: /溢流管|OVERFLOW/i, zh: '溢流管', explain: '液位过高时溢出回流。', why: '防溢舱。', qc: '查溢流口位置与去向。', src: '—' },
  { id: 'op-reinf', re: /开口补强|补强板|INSERT\s?PLATE/i, zh: '开口补强', explain: '开孔处加厚或加板，补回被削弱的截面。', why: '开孔削弱强度，必须补回。', qc: '查补强板尺寸与焊缝；漏补是重大缺陷。', src: 'CCS 规范' }
];

export const FIRE = [
  { id: 'fi-wdoor', re: /水密门|WATERTIGHT\s?DOOR/i, zh: '水密门', explain: '能承受水压不渗漏的门。', why: '破舱时保持舱壁完整性。', qc: '查压紧装置与密性试验。', src: '—' },
  { id: 'fi-div', re: /防火分隔|FIRE\s?DIVISION/i, zh: '防火分隔', explain: '用不燃材料把区域隔开，阻止火势蔓延。', why: '—', qc: '查分隔等级与穿舱件封堵。', src: 'SOLAS' },
  { id: 'fi-a', re: /A\s?-?\s?\d{2}\s?级分隔|A级分隔/i, zh: 'A 级分隔', explain: '钢质、能阻烟阻火 60min 的分隔。', why: '—', qc: '查材料证书与贯穿件。', src: 'SOLAS' },
  { id: 'fi-b', re: /B\s?-?\s?\d{2}\s?级分隔|B级分隔/i, zh: 'B 级分隔', explain: '阻火 30min 的分隔。', why: '—', qc: '查材料与完整性。', src: 'SOLAS' },
  { id: 'fi-escape', re: /逃生通道|脱险通道|ESCAPE/i, zh: '逃生/脱险通道', explain: '紧急时人员撤离路线。', why: '—', qc: '查通道宽度、照明、畅通（不得堆物）。', src: 'SOLAS' }
];

export const SAFETY_DEV = [
  { id: 'sv-breather', re: /呼吸阀|BREATHER/i, zh: '呼吸阀', explain: '维持舱内压力平衡的自动阀。', why: '防超压/真空破坏。', qc: '查开启压力与阻火器。', src: '—' },
  { id: 'sv-vac', re: /真空阀|VACUUM\s?VALVE/i, zh: '真空阀', explain: '舱内出现负压时补气。', why: '防舱体被吸瘪。', qc: '查设定值与动作试验。', src: '—' },
  { id: 'sv-ig', re: /惰性气体|INERT\s?GAS/i, zh: '惰性气体系统', explain: '向舱内充惰气，控制含氧量。', why: '防爆。', qc: '查含氧量与压力联锁。', src: 'IGC' },
  { id: 'sv-gasdet', re: /可燃气体探测|GAS\s?DETECT/i, zh: '可燃气体探测', explain: '监测泄漏。', why: '—', qc: '查探头布置、校验、报警联锁。', src: 'IGC' },
  { id: 'sv-level', re: /液位报警|高液位|HIGH\s?LEVEL/i, zh: '液位报警', explain: '液位到限时报警。', why: '防溢。', qc: '查报警设定与试验记录。', src: '—' },
  { id: 'sv-esd', re: /应急切断|EMERGENCY\s?SHUT/i, zh: '应急切断', explain: '紧急时切断货泵/阀门。', why: '—', qc: '查动作时间与联动范围。', src: 'IGC' },
  { id: 'sv-qcv', re: /速闭阀|QUICK\s?CLOSING/i, zh: '速闭阀', explain: '可从舱外快速关闭的阀。', why: '火灾时切断油路。', qc: '查关闭时间与远操有效性。', src: 'SOLAS' }
];

export const TEST_INSP = [
  { id: 'ti-tight', re: /密性试验|TIGHTNESS/i, zh: '密性试验', explain: '检验舱室/焊缝是否渗漏。', why: '—', qc: '查方法（水压/气密/冲水/淋水）、压力、保压时间。', src: 'CCS 规范' },
  { id: 'ti-strength', re: /强度试验|STRENGTH\s?TEST/i, zh: '强度试验', explain: '加压检验结构强度。', why: '—', qc: '查压力（通常 1.25~1.5 倍设计压力）与变形观测。', src: '—' },
  { id: 'ti-water', re: /水密试验|WATERTIGHT\s?TEST/i, zh: '水密试验', explain: '用水压或冲水检验水密性。', why: '—', qc: '查试验压力与渗漏点记录。', src: '—' },
  { id: 'ti-air', re: /气密试验|AIR\s?TIGHT/i, zh: '气密试验', explain: '充气检漏，比水压敏感。', why: '—', qc: '查发泡剂或压降法记录。', src: '—' },
  { id: 'ti-hose', re: /冲水试验|HOSE\s?TEST/i, zh: '冲水试验', explain: '用消防水枪冲焊缝查渗漏。', why: '—', qc: '查水压与距离。', src: '—' },
  { id: 'ti-spray', re: /淋水试验|SPRAY\s?TEST/i, zh: '淋水试验', explain: '模拟雨水检验风雨密。', why: '—', qc: '查喷淋时间与内侧观察。', src: '—' },
  { id: 'ti-wpq', re: /焊接工艺认可|WPQ|工艺评定/i, zh: '焊接工艺认可/评定', explain: '验证工艺可行性的试验。', why: 'WPS 必须有评定支撑。', qc: '查评定覆盖的材质/厚度/位置范围。', src: 'CCS 规范' },
  { id: 'ti-prod', re: /产品检验|PRODUCT\s?TEST/i, zh: '产品检验', explain: '对船用产品逐件或抽批检验。', why: '—', qc: '查产品证书与实物标记。', src: '—' },
  { id: 'ti-type', re: /型式认可|TYPE\s?APPROVAL/i, zh: '型式认可', explain: '对产品型号的设计认可。', why: '批量生产前提。', qc: '查认可证书有效期。', src: '—' },
  { id: 'ti-cert', re: /船用产品证书|入级证书|CLASS\s?CERT/i, zh: '船用产品证书/入级证书', explain: '船级社签发的合规证明。', why: '无证不得装船。', qc: '查证书编号与实物一致、在有效期内。', src: '—' },
  { id: 'ti-survey', re: /法定检验|年度检验|特别检验|SURVEY/i, zh: '法定检验/年度/特别检验', explain: '船级社按周期做的检验。', why: '维持船级。', qc: '查检验项目清单与遗留项。', src: '—' }
];

export const CORROSION = [
  { id: 'co-cp', re: /阴极保护|CATHODIC/i, zh: '阴极保护', explain: '用电化学方法防腐蚀（外加电流或牺牲阳极）。', why: '压载舱/船体外板防蚀。', qc: '查电位测量记录（保护电位范围）。', src: '—' },
  { id: 'co-anode', re: /牺牲阳极|SACRIFICIAL/i, zh: '牺牲阳极', explain: '用更活泼的金属（锌/铝）代替钢腐蚀。', why: '免维护。', qc: '查数量、布置、剩余寿命。', src: '—' },
  { id: 'co-coat', re: /涂层系统|COATING\s?SYSTEM/i, zh: '涂层系统', explain: '底漆+中间漆+面漆的组合。', why: '—', qc: '查体系配套性与道数。', src: '—' },
  { id: 'co-pspc', re: /PSPC|压载舱涂层/i, zh: 'PSPC 压载舱涂层性能标准', explain: 'IMO 对压载舱涂装的强制标准。', why: '延长舱室寿命。', qc: '查三方检验记录与涂层检查报告。', src: 'IMO PSPC' }
];

export const STRENGTH = [
  { id: 'sg-long', re: /总纵强度|LONGITUDINAL\s?STRENGTH/i, zh: '总纵强度', explain: '船体像一根梁，抵抗整体弯曲的能力。', why: '波浪中拱中垂是主要载荷。', qc: '查剖面模数与许用应力。', src: 'CCS' },
  { id: 'sg-trans', re: /横向强度|TRANSVERSE\s?STRENGTH/i, zh: '横向强度', explain: '抵抗横剖面变形的能力。', why: '—', qc: '查强框架与舱壁布置。', src: 'CCS' },
  { id: 'sg-fatigue', re: /疲劳强度|FATIGUE/i, zh: '疲劳强度', explain: '反复载荷下抗裂纹萌生的能力。', why: '节点细节决定寿命。', qc: '查热点应力与节点型式（疲劳等级）。', src: 'CCS' },
  { id: 'sg-buckling', re: /屈曲强度|BUCKLING/i, zh: '屈曲强度', explain: '受压板格失稳的临界能力。', why: '薄板受压先屈曲而非屈服。', qc: '查板格尺寸与加筋间距。', src: 'CCS' },
  { id: 'sg-corrug', re: /槽型舱壁|CORRUGATED/i, zh: '槽型舱壁', explain: '压成波纹状的舱壁，省去扶强材。', why: '自重轻、清洁方便（散货船常用）。', qc: '查槽深与板厚。', src: '—' },
  { id: 'sg-flat', re: /平面舱壁|FLAT\s?BHD/i, zh: '平面舱壁', explain: '平板加扶强材。', why: '—', qc: '查扶强材间距与端部连接。', src: '—' },
  { id: 'sg-bilge', re: /舭部|BILGE/i, zh: '舭部', explain: '船底与舷侧的过渡圆弧区。', why: '应力集中区。', qc: '查该区板厚与加强。', src: '—' },
  { id: 'sg-sheer2', re: /舷顶|GUNWALE/i, zh: '舷顶', explain: '舷侧与甲板的交接处。', why: '总纵弯曲应力最大处之一。', qc: '查舷顶列板材质与焊缝。', src: '—' },
  { id: 'sg-deckstring', re: /甲板边板|DECK\s?STRINGER/i, zh: '甲板边板', explain: '甲板最外一列板。', why: '与舷顶列板共同承受总纵弯曲。', qc: '查板厚。', src: '—' },
  { id: 'sg-longitud', re: /纵骨|LONGITUDINAL\s?STIFFENER/i, zh: '纵骨', explain: '纵向小骨材。', why: '支撑外板、参与总纵强度。', qc: '查型号、间距、穿越处的开孔补强。', src: '—' },
  { id: 'sg-webframe', re: /强框架|WEB\s?FRAME/i, zh: '强框架', explain: '横向的强力框架（强肋骨+强横梁）。', why: '维持横剖面形状。', qc: '查腹板高度与面板。', src: '—' }
];

export const KB_EXT4 = [
  ...PRINCIPAL, ...SUBDIV, ...SPACES, ...OPENING, ...FIRE,
  ...SAFETY_DEV, ...TEST_INSP, ...CORROSION, ...STRENGTH
];
