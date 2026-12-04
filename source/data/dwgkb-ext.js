// 资料库扩充包：焊接位置、材料、型材、管系、船体、形位公差、质量标准
// 与 dwgkb.js 同一套字段：re 匹配 / zh 名称 / explain 含义 / why 为什么 / qc 质检 / src 依据

export const WELD_POS = [
  { id: 'wp-1g', re: /\b1G\b/, zh: '1G 平焊（板）', explain: '板材平位置焊接，熔池最好控。', why: '重力让熔池平稳，是质量最容易保证的位置。', qc: '焊工证须覆盖 1G。', src: 'ISO 9606-1' },
  { id: 'wp-2g', re: /\b2G\b/, zh: '2G 横焊（板）', explain: '板竖立、焊缝横向。', why: '熔池下淌，要控热输入。', qc: '易产生咬边与下坠，重点看成形。', src: 'ISO 9606-1' },
  { id: 'wp-3g', re: /\b3G\b/, zh: '3G 立焊（板）', explain: '板竖立、焊缝竖直。', why: '熔池最难控，常用向上/向下两种走法。', qc: '立焊是焊工技能分水岭，重点查。', src: 'ISO 9606-1' },
  { id: 'wp-4g', re: /\b4G\b/, zh: '4G 仰焊（板）', explain: '板在头顶，仰脸焊。', why: '熔池靠表面张力挂住。', qc: '最难位置，缺陷率高。', src: 'ISO 9606-1' },
  { id: 'wp-5g', re: /\b5G\b/, zh: '5G 水平固定管（横管）', explain: '管子水平固定，焊工绕管转。', why: '一根管上包含全部位置。', qc: '管焊缝常用此资格。', src: 'ISO 9606-1' },
  { id: 'wp-6g', re: /\b6G\b/, zh: '6G 45°固定管', explain: '管子倾斜 45° 固定，最难。', why: '涵盖 1G~4G 全部位置。', qc: '6G 资格覆盖最广，检查焊工证等级。', src: 'ISO 9606-1' },
  { id: 'wp-f', re: /\bF\b(?=\s*位置|position)/i, zh: 'F 平角焊位置', explain: '角焊缝平位置。', why: '角焊缝位置代号。', qc: '—', src: 'ISO 9606' },
  { id: 'wp-h', re: /\bH\b(?=\s*位置)/i, zh: 'H 横角焊位置', explain: '角焊缝横位置。', qc: '—', src: 'ISO 9606' },
  { id: 'wp-v', re: /\bV\b(?=\s*位置)/i, zh: 'V 立角焊位置', explain: '角焊缝立位置。', qc: '—', src: 'ISO 9606' },
  { id: 'wp-o', re: /\bO\b(?=\s*位置)/i, zh: 'O 仰角焊位置', explain: '角焊缝仰位置。', qc: '—', src: 'ISO 9606' }
];

export const WELD_EXTRA = [
  { id: 'wx-arrow', re: /箭头侧|ARROW\s?SIDE/i, zh: '箭头侧 / 非箭头侧', explain: '焊缝符号画在基准线上面或下面，表示焊在箭头所指那一侧还是另一侧。', why: '同一接头两面做法可能不同（如一面全熔透一面封底）。', qc: '符号位置读反＝焊错面，是最常见的读图错误之一。', src: 'GB/T 324-2008' },
  { id: 'wx-len', re: /\b\d+\s?[x×]\s?\d+\b(?=.*焊缝)|焊缝长/i, zh: '焊缝长度', explain: '符号后的数字为焊缝长度（mm）。', why: '断续焊要标段数与长度。', qc: '查实际焊缝长度是否达标。', src: 'GB/T 324-2008' },
  { id: 'wx-inter', re: /交错断续|STAGGERED/i, zh: '交错断续焊', explain: '两面断续焊缝错开布置。', why: '减少变形与应力集中。', qc: '错开距离要按图，做成对称就错了。', src: 'GB/T 324-2008' },
  { id: 'wx-num', re: /(?:焊缝|符号)\s?\d+\s?条|^\d+\s?条$/, zh: '焊缝条数', explain: '符号前数字表示同样焊缝的条数。', why: '—', qc: '按条数逐条查，漏焊不易发现。', src: 'GB/T 324-2008' },
  { id: 'wx-butt', re: /对接焊|BUTT\s?WELD/i, zh: '对接焊缝', explain: '两板端面对接焊。', why: '受力最好，重要接头用。', qc: '查错边与坡口。', src: '—' },
  { id: 'wx-tack', re: /定位焊|TACK\s?WELD/i, zh: '定位焊', explain: '装配时临时固定的小焊缝。', why: '防止装配变形。', qc: '定位焊不能当正式焊缝，且必须清渣后覆盖。', src: '—' }
];

export const MATERIAL_EXTRA = [
  { id: 'me-q235', re: /\bQ\s?(235|345|390|420)\b/i, zh: '碳素/低合金结构钢 Q235/Q345/Q390', explain: 'Q 后数字是屈服强度（MPa）。Q235 最普通，Q345 常用。', why: '强度等级决定许用应力与焊接工艺。', qc: '查质证书；Q345 以上要控热输入。', src: 'GB/T 700 / GB/T 1591' },
  { id: 'me-9ni', re: /\b9\s?Ni\b|9Ni钢/i, zh: '9Ni 低温钢', explain: '含镍 9%，用于 -196℃ 的 LNG 储罐。', why: '低温韧性极好，是 LNG 罐主力材料。', qc: '焊接必须用镍基焊材，热输入与层间温度严格控制。', src: 'GB/T 24510' },
  { id: 'me-invar', re: /INVAR|殷瓦|因瓦/i, zh: '殷瓦钢 Invar 36', explain: '含镍 36%，热膨胀系数极低。', why: 'NO96 薄膜围护系统的膜材，温度剧变也不伸缩。', qc: '0.7mm 薄板手工焊，对清洁度与变形极敏感。', src: 'GTT NO96' },
  { id: 'me-09mn', re: /09MnNiDR|16MnDR|低温钢/i, zh: '低温压力容器钢', explain: 'DR = 低温容器用钢。', why: '-40~-70℃ 工况。', qc: '查冲击试验温度与合格值。', src: 'GB/T 3531' },
  { id: 'me-ti', re: /\bTA\d\b|\bTC\d\b|钛合金|TITANIUM/i, zh: '钛及钛合金', explain: '耐蚀、轻。', why: '海水系统、特殊介质。', qc: '焊接需惰性气体全程保护，禁与钢接触。', src: '—' },
  { id: 'me-al5083', re: /5083|5052|6061|6082|铝镁/i, zh: '铝及铝合金', explain: '5083 铝镁系，LNG/低温常用。', why: '低温韧性好、轻。', qc: 'MIG/TIG 惰气保护；与钢接触处要绝缘防电偶腐蚀。', src: 'GB/T 3190' },
  { id: 'me-cuni', re: /B10|B30|CuNi|铜镍/i, zh: '铜镍合金管', explain: '90/10、70/30 耐海水。', why: '海水管系。', qc: '专用焊丝，防铁污染。', src: '—' },
  { id: 'me-rod', re: /E\d{4}|ER\d{2}S?-?\d|焊条|焊丝/i, zh: '焊材牌号（E7018 / ER50-6 等）', explain: 'E 开头是焊条，ER 开头是焊丝，数字表示强度与药皮类型。', why: '焊材强度要与母材匹配。', qc: '查焊材牌号、烘干记录、领用台账；代用必须走变更。', src: 'GB/T 5117' },
  { id: 'me-cert', re: /材质证书|MTC|CMTR|质证书/i, zh: '材质证明书', explain: '材料的化学成分与力学性能证明。', why: '材料追溯。', qc: '炉批号必须与实物钢印一一对应。', src: '—' }
];

export const SECTION_EXTRA = [
  { id: 'se-c', re: /^\[\s?\d{1,3}|槽钢/i, zh: '槽钢 [', explain: 'C 形截面，标法为高度。', why: '轻型结构、支架。', qc: '查型号与朝向。', src: 'GB/T 706' },
  { id: 'se-i', re: /^I\s?\d{2,3}|工字钢/i, zh: '工字钢 I', explain: '工字形截面。', why: '受弯构件。', qc: '查型号；翼缘朝向影响受力。', src: 'GB/T 706' },
  { id: 'se-rhs', re: /RHS|SHS|方管|矩形管/i, zh: '方管 / 矩形管', explain: 'RHS 矩形空心型材，SHS 方形。', why: '抗扭好、外形整齐。', qc: '查壁厚与端部封堵（防内部腐蚀）。', src: 'GB/T 6728' },
  { id: 'se-round', re: /^[ØΦφ]?\s?\d{1,3}\s?圆钢|圆钢/i, zh: '圆钢', explain: '实心圆截面。', why: '拉杆、销轴。', qc: '查直径与材质。', src: 'GB/T 702' },
  { id: 'se-bulb', re: /球扁钢|HP\s?\d/i, zh: '球扁钢 HP', explain: '带球头的扁钢，船体骨材专用。', why: '同重量下抗扭与抗弯都优于角钢。', qc: '查型号与球头朝向。', src: 'GB/T 9945' },
  { id: 'se-checker', re: /花纹板|防滑板/i, zh: '花纹钢板', explain: '表面带凸纹的防滑板。', why: '平台、通道防滑。', qc: '查花纹型式与板厚（含花纹高度）。', src: 'GB/T 3277' },
  { id: 'se-cast', re: /铸钢|CAST\s?STEEL/i, zh: '铸钢件', explain: '铸造而成，可做复杂形状。', why: '首尾柱、舵承等。', qc: '查铸造缺陷（缩孔、夹砂）与探伤。', src: '—' }
];

export const PIPE_EXTRA = [
  { id: 'px-rf', re: /\bRF\b|突面/i, zh: 'RF 突面法兰', explain: '密封面凸起，最常用。', why: '通用密封形式。', qc: '查突面高度与垫片匹配。', src: 'ASME B16.5' },
  { id: 'px-ff', re: /\bFF\b|全平面/i, zh: 'FF 全平面法兰', explain: '密封面平整。', why: '低压、铸铁阀。', qc: '不能用高压场合。', src: 'ASME B16.5' },
  { id: 'px-rj', re: /\bRJ\b|环连接|RTJ/i, zh: 'RJ 环连接面', explain: '梯形槽 + 金属环垫。', why: '高压高温。', qc: '环垫必须与槽型匹配，且不能重复使用。', src: 'ASME B16.5' },
  { id: 'px-gasket', re: /缠绕垫|石墨垫|金属垫|GASKET/i, zh: '垫片', explain: '螺旋缠绕垫（通用）、金属环垫（高压）、非石棉垫（低压）。', why: '密封靠垫片。', qc: '垫片材质与介质、温度、压力等级三者必须匹配。', src: '—' },
  { id: 'px-bolt', re: /螺栓|BOLT|B7|8\.8|10\.9/i, zh: '螺栓及等级', explain: '8.8/10.9 是强度等级，B7 是美标合金钢螺栓。', why: '法兰连接的紧固件。', qc: '螺栓等级要与法兰等级匹配；必须按对角顺序、规定扭矩紧固。', src: '—' },
  { id: 'px-support', re: /支吊架|支架|吊架|HANGER|SUPPORT/i, zh: '支吊架', explain: '支撑或吊挂管道。', why: '承重、限位、防振。', qc: '查型式（固定/滑动/导向/弹簧）、间距、焊缝。', src: '—' },
  { id: 'px-insul', re: /保温|保冷|INSULATION/i, zh: '保温/保冷层', explain: '外包绝热材料。', why: '防热损、防结露。', qc: '查厚度、材质、外护层完整性；保冷还要防潮层。', src: '—' },
  { id: 'px-class', re: /管道等级|PIPE\s?CLASS|等级代号/i, zh: '管道等级（如 A1A、1A1）', explain: '一串字母数字代表材质+压力等级+腐蚀余量组合。', why: '一个代号定死整条管的规格。', qc: '等级代号与材料表逐字对，错一个字母就是错材质。', src: '—' },
  { id: 'px-flange-std', re: /GB\/T\s?9119|HG\/T\s?20592|JIS\s?10K|ANSI\s?150/i, zh: '法兰标准号', explain: '不同标准的法兰尺寸不通用。', why: '跨国项目混用标准很常见。', qc: '法兰、垫片、螺栓必须同一标准体系，混用装不上或密封失效。', src: '—' }
];

export const HULL_EXTRA = [
  { id: 'hx-side', re: /舷侧|SIDE\s?SHELL/i, zh: '舷侧外板', explain: '船体两侧的外板。', why: '承受水压与总纵弯曲。', qc: '查板厚与碰撞区加强。', src: '—' },
  { id: 'hx-dbottom', re: /双层底|DOUBLE\s?BOTTOM/i, zh: '双层底', explain: '底板与内底板之间的空间。', why: '提高抗沉性与强度，兼作压载舱。', qc: '查水密试验与涂层。', src: '—' },
  { id: 'hx-inner', re: /内底板|INNER\s?BOTTOM/i, zh: '内底板', explain: '货舱/机舱的地板。', why: '承受货物载荷。', qc: '查板厚与磨损余量。', src: '—' },
  { id: 'hx-hopper', re: /底边舱|顶边舱|HOPPER|TOP\s?SIDE/i, zh: '底边舱 / 顶边舱', explain: '散货船两侧的三角舱。', why: '便于货物滑落、增加强度。', qc: '查与内底、舷侧的连接节点。', src: '—' },
  { id: 'hx-bhd-t', re: /横舱壁|TRANSVERSE\s?BHD/i, zh: '横舱壁', explain: '横向分隔舱室的壁。', why: '保证破舱稳性、分隔货种。', qc: '水密舱壁必做密性试验；查舱壁板厚与扶强材。', src: '—' },
  { id: 'hx-bhd-l', re: /纵舱壁|LONGITUDINAL\s?BHD/i, zh: '纵舱壁', explain: '纵向分隔。', why: '减少自由液面、增加总纵强度。', qc: '查与双层底的连接。', src: '—' },
  { id: 'hx-coaming', re: /舱口围|HATCH\s?COAMING/i, zh: '舱口围板', explain: '舱口四周的立板。', why: '保证舱口强度与风雨密。', qc: '查围板高度、厚度、与甲板的连接焊缝（多为全熔透）。', src: '—' },
  { id: 'hx-frame', re: /肋骨|FRAME/i, zh: '肋骨', explain: '舷侧的横向骨材。', why: '支撑外板、承受水压。', qc: '查型号、间距、端部连接。', src: '—' },
  { id: 'hx-web-frame', re: /强肋骨|WEB\s?FRAME/i, zh: '强肋骨', explain: '加大的肋骨。', why: '局部加强。', qc: '查腹板高度与面板。', src: '—' },
  { id: 'hx-stringer', re: /舷顶列板|SHEER\s?STRAKE/i, zh: '舷顶列板', explain: '舷侧最上一列板。', why: '承受总纵弯曲最大应力。', qc: '高强度钢常用此列，查材质与焊缝。', src: '—' },
  { id: 'hx-keel', re: /平板龙骨|FLAT\s?KEEL/i, zh: '平板龙骨', explain: '船底中央最厚的一列板。', why: '坐坞、搁浅时受力。', qc: '查板厚（最厚）与坞墩区加强。', src: '—' },
  { id: 'hx-bilge', re: /舭龙骨|BILGE\s?KEEL/i, zh: '舭龙骨', explain: '舭部外伸的减摇板。', why: '减小横摇。', qc: '查与外板的连接（多为间断焊，防撕裂）。', src: '—' },
  { id: 'hx-stem', re: /首柱|尾柱|STEM|STERN\s?FRAME/i, zh: '首柱 / 尾柱', explain: '船首尾的纵向强力构件。', why: '承受撞击与舵桨载荷。', qc: '多为铸锻件，查探伤报告。', src: '—' },
  { id: 'hx-bulb', re: /球鼻艏|BULBOUS\s?BOW/i, zh: '球鼻艏', explain: '船首水下前伸的球体。', why: '减小兴波阻力。', qc: '查外板形状与内部结构。', src: '—' }
];

export const LNG_EXTRA = [
  { id: 'lx-pump', re: /泵塔|PUMP\s?TOWER|潜液泵/i, zh: '泵塔 / 潜液泵', explain: '罐内抽液装置，泵浸在液货里。', why: 'LNG 不能从顶部抽，必须浸没泵送。', qc: '查泵塔垂直度、支撑与管系连接。', src: '—' },
  { id: 'lx-well', re: /积液井|SUMP|吸口井/i, zh: '积液井', explain: '罐底局部凹下的集液坑。', why: '保证泵能抽到最后一滴。', qc: '查深度、位置与底板焊缝。', src: '—' },
  { id: 'lx-dome', re: /气室|DOME|穹顶/i, zh: '气室 / 穹顶', explain: '罐顶凸起部分，集中布置管系与仪表。', why: '汇集蒸发气与管线接口。', qc: '查开孔补强与密性。', src: '—' },
  { id: 'lx-inert', re: /惰化|INERTING|惰性气体/i, zh: '惰化', explain: '用惰性气体置换，控制含氧量。', why: '防爆。', qc: '查含氧量记录（一般 <5%）。', src: 'IGC 规则' },
  { id: 'lx-dry', re: /干隔舱|COFFERDAM/i, zh: '干隔舱', explain: '两个液舱之间的空舱。', why: '隔离不同介质、监测泄漏。', qc: '查空舱是否保持干燥、有无泄漏报警。', src: '—' },
  { id: 'lx-hydro', re: /水压试验|HYDRO\s?TEST/i, zh: '水压试验', explain: '充水加压检验强度与密性。', why: '强度验证的最终手段。', qc: '查试验压力（通常 1.25~1.5 倍设计压力）、保压时间、记录。', src: '—' },
  { id: 'lx-air', re: /气密试验|AIR\s?TEST|气压试验/i, zh: '气密试验', explain: '充气检漏。', why: '比水压敏感，查微小泄漏。', qc: '查试验压力、发泡剂检漏或压降法记录。', src: '—' },
  { id: 'lx-vacbox', re: /真空箱|VACUUM\s?BOX/i, zh: '真空箱试验', explain: '焊缝贴真空盒，看是否吸肥皂水。', why: '查角焊缝密性，比气密更直观。', qc: '逐段做，记录不合格点与修补。', src: '—' },
  { id: 'lx-bor', re: /\bBOR\b|蒸发率|BOIL-?OFF/i, zh: 'BOR 蒸发率', explain: '每天蒸发的液货占比。', why: '衡量绝热性能的核心指标。', qc: '查绝热层完整性与 BOR 实测。', src: '—' },
  { id: 'lx-ig', re: /\bIG\b|惰性气体系统/i, zh: 'IG 惰性气体系统', explain: '产生并输送惰气。', why: '防爆。', qc: '查氧含量分析仪与联锁。', src: '—' }
];

export const GD_T = [
  { id: 'gd-perp', re: /⊥/, zh: '垂直度 ⊥', explain: '面/线相对基准的垂直偏差。', why: '装配定位的几何约束。', qc: '用角尺或三坐标测；超差影响装配。', src: 'GB/T 1182' },
  { id: 'gd-par', re: /∥/, zh: '平行度 ∥', explain: '相对基准的平行偏差。', qc: '—', why: '—', src: 'GB/T 1182' },
  { id: 'gd-flat', re: /⏥|平面度/i, zh: '平面度', explain: '表面相对理想平面的偏差。', why: '密封面必须平整。', qc: '查密封面平面度（影响垫片贴合）。', src: 'GB/T 1182' },
  { id: 'gd-circ', re: /○\s?\d|圆度/i, zh: '圆度 ○', explain: '截面接近理想圆的程度。', why: '回转件与密封。', qc: '—', src: 'GB/T 1182' },
  { id: 'gd-pos', re: /⌖|位置度/i, zh: '位置度 ⌖', explain: '要素相对理论位置的偏差。', why: '孔组定位。', qc: '查孔位，偏差大＝装不上。', src: 'GB/T 1182' },
  { id: 'gd-runout', re: /↗|跳动/i, zh: '跳动', explain: '回转一周的偏差。', why: '回转精度。', qc: '—', src: 'GB/T 1182' },
  { id: 'gd-datum', re: /基准\s?[A-Z]|\bDATUM\b/i, zh: '基准（A/B/C）', explain: '测量与加工的参照要素。', why: '所有公差都相对基准。', qc: '先确认基准在哪，再量。', src: 'GB/T 1182' },
  { id: 'gd-ra', re: /Ra\s?\d|粗糙度/i, zh: '表面粗糙度 Ra', explain: '轮廓算术平均偏差（μm）。Ra 越小越光。', why: '影响密封、疲劳、涂层附着。', qc: '查 Ra 值与加工方式是否匹配。', src: 'GB/T 1031' },
  { id: 'gd-fit', re: /\b[Hh]\d{1,2}\/?[a-z]{1,2}\d{1,2}\b|配合/i, zh: '配合代号（H7/h6 等）', explain: '孔用大写 H，轴用小写 h；数字是公差等级。', why: '决定过盈/间隙。', qc: '查配合性质：H7/h6 是间隙配合，装反了会松或装不进。', src: 'GB/T 1800' },
  { id: 'gd-thread', re: /\bM\d{1,3}(?:[x×]\d(?:\.\d)?)?\b|螺纹/i, zh: '螺纹 M（公制）', explain: 'M 后为公称直径，× 后为螺距。', why: '紧固连接。', qc: '查螺纹规格与旋向（左旋要标注 LH）。', src: 'GB/T 196' },
  { id: 'gd-npt', re: /\bNPT\b|\bG\s?\d\/?\d?\b|管螺纹/i, zh: '管螺纹 NPT / G', explain: 'NPT 锥管螺纹（美标），G 圆柱管螺纹（欧标）。', why: '密封连接。', qc: 'NPT 与 G 不能互配，混用必漏。', src: 'GB/T 7307' },
  { id: 'gd-key', re: /键槽|KEYWAY/i, zh: '键槽', explain: '轴上装键的槽。', why: '传递扭矩。', qc: '查槽宽、深与对称度。', src: '—' }
];

export const QC_MORE = [
  { id: 'qm-cert', re: /焊工证|ISO\s?9606|EN\s?287|ASME\s?IX/i, zh: '焊工资格（ISO 9606 / ASME IX）', explain: '证明焊工能焊某种材料、位置、厚度的证书。', why: '资格覆盖不到就是无证焊接。', qc: '逐人核对：材料组别、厚度范围、位置、焊接方法四项都要覆盖。', src: 'ISO 9606 / ASME IX' },
  { id: 'qm-ratio', re: /检测比例|\d{1,3}\s?%\s?(?:RT|UT|MT|PT)/i, zh: '无损检测比例', explain: '按焊缝长度抽检的百分比。', why: '成本与风险的平衡。', qc: '比例不足＝漏检；且抽检点要覆盖不同焊工与位置。', src: '—' },
  { id: 'qm-repair', re: /返修|REPAIR/i, zh: '返修', explain: '不合格焊缝的修补。', why: '—', qc: '同一处返修超过 2 次通常要换板；返修后必须重新探伤。', src: '—' },
  { id: 'qm-trace', re: /追溯|TRACEABILITY/i, zh: '可追溯性', explain: '材料、焊工、工艺、检验记录能对应到具体焊缝。', why: '出问题能查到根。', qc: '查焊工代号是否打在焊缝附近、记录是否闭合。', src: '—' },
  { id: 'qm-punch', re: /尾项|PUNCH\s?LIST|遗留项/i, zh: '尾项清单', explain: '待完成/待整改项。', why: '交船前清零。', qc: '逐条关闭并留影像。', src: '—' },
  { id: 'qm-itp2', re: /停检点|H\s?点|W\s?点|R\s?点/i, zh: '停检点 H / 见证点 W / 文件审查 R', explain: 'H 点必须等检验方到场才能继续；W 点通知即可；R 点只查文件。', why: '控制关键工序。', qc: 'H 点未通知就施工＝返工，无法补做。', src: '—' },
  { id: 'qm-ndt-time', re: /焊后\s?\d+\s?小时|24\s?h/i, zh: '探伤时机（焊后 24 小时）', explain: '低合金钢/厚板要等氢扩散后再探伤。', why: '延迟裂纹有滞后性，早探伤会漏。', qc: '查探伤时间记录，早于规定无效。', src: '—' }
];

export const CONV = [
  { id: 'cv-proj1', re: /第一角|FIRST\s?ANGLE/i, zh: '第一角投影', explain: '中国/欧洲常用：视图放在物体后面。', why: '决定视图摆放关系。', qc: '投影法看错会把左右/上下弄反。', src: 'GB/T 14692' },
  { id: 'cv-proj3', re: /第三角|THIRD\s?ANGLE/i, zh: '第三角投影', explain: '美/日常用：视图放在物体前面。', why: '同上。', qc: '进口图纸常见，注意区分。', src: '—' },
  { id: 'cv-sheet', re: /\bA[0-4]\b(?=\s*(?:[x×]\s*\d|\s*幅面|\s*号图纸|\s*图纸))/, zh: '图幅 A0~A4', explain: 'A0 最大（1189×841），每降一号面积减半。', why: '决定内容密度与读图所需分辨率。', qc: 'A1/A0 整张拍字会很小，需分块。', src: 'GB/T 14689' },
  { id: 'cv-bom2', re: /明细栏|明细表/i, zh: '明细栏', explain: '标题栏上方的零件清单。', why: '—', qc: '与球标逐一对账。', src: '—' },
  { id: 'cv-note', re: /技术要求|NOTE[S]?\s*[:：]/i, zh: '技术要求 / 注释', explain: '图纸右下或左侧的文字条款。', why: '装不下的要求都写这里。', qc: '技术要求常被忽略，但材料、热处理、检验比例都在里面。', src: '—' },
  { id: 'cv-rev-tri', re: /△|变更标记|修改标记/i, zh: '变更标记', explain: '修改处用三角或云线标出。', why: '提示与旧版差异。', qc: '按变更单核对修改处，别按旧版施工。', src: '—' }
];

export const KB_EXT_ALL = [
  ...WELD_POS, ...WELD_EXTRA, ...MATERIAL_EXTRA, ...SECTION_EXTRA, ...PIPE_EXTRA,
  ...HULL_EXTRA, ...LNG_EXTRA, ...GD_T, ...QC_MORE, ...CONV
];
