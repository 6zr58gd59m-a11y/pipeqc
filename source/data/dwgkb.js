import { KB_EXT_ALL } from './dwgkb-ext.js';
import { KB_EXT2 } from './dwgkb-ext2.js';
import { KB_EXT3 } from './dwgkb-ext3.js';
import { KB_EXT4 } from './dwgkb-ext4.js';
import { KB_EXT5 } from './dwgkb-ext5.js';

// 图纸解读资料库（离线、可审计、可增补）
// 每条：re 匹配 → zh 名称 → explain 什么意思 → why 为什么这么设计 → qc 质检看什么 → src 依据
// 依据只写查证过的：GB/T 324-2008、GB/T 985.1-2008、GB/T 5185、GB/T 4458、船级社规范等

export const WELD_BASIC = [
  { id: 'w-edge', re: /卷边焊/i, zh: '卷边焊缝', explain: '两板端部卷起后熔合，通常不填焊材。', why: '薄板对接时避免烧穿，靠翻边自熔。', qc: '查卷边高度与贴合，翻边不足会未熔透。', src: 'GB/T 324-2008' },
  { id: 'w-i', re: /I\s?形焊|I形坡口/i, zh: 'I 形焊缝（不开坡口）', explain: '两板端面对齐直接焊，不留坡口。', why: '薄板（约 ≤4mm）开坡口反而烧穿，直接对接即可。', qc: '查间隙 b：间隙过大必然未焊透。', src: 'GB/T 324-2008' },
  { id: 'w-v', re: /(?<!单边)(?<!带钝边)V\s?形焊|V形坡口(?!.*钝边)/i, zh: 'V 形焊缝', explain: '单面开 V 形坡口，α 约 60°，两面成型。', why: '中厚板要焊透必须开坡口，V 形是最常用形式，加工简单。', qc: '查坡口角 α、钝边 c、间隙 b 三项，缺一不可。', src: 'GB/T 985.1-2008' },
  { id: 'w-vs', re: /单边V\s?形|单面V形/i, zh: '单边 V 形焊缝', explain: '只在一块板上开坡口。', why: '构件形状受限（如 T 形、角接）时只能单边开。', qc: '箭头必须指向带坡口那一侧，装反就做错。', src: 'GB/T 324-2008' },
  { id: 'w-vr', re: /带钝边V\s?形|钝边V形/i, zh: '带钝边 V 形焊缝', explain: 'V 形坡口底部留直边（钝边 c，一般 2~4mm）。', why: '留钝边防止烧穿，也方便根部清根后补焊。', qc: '钝边过小易烧穿，过大易未熔透，必须量。', src: 'GB/T 985.1-2008' },
  { id: 'w-u', re: /U\s?形焊|U形坡口/i, zh: 'U 形焊缝', explain: '坡口底部为圆弧，β 约 8~12°。', why: '厚板用 U 形比 V 形省焊材、变形小（截面积小）。', qc: '查圆弧半径 R 与钝边，根部易未熔合。', src: 'GB/T 985.1-2008' },
  { id: 'w-j', re: /J\s?形焊|J形坡口/i, zh: 'J 形焊缝', explain: '单边 U 形，即 J 形坡口。', why: '单边受限时的厚板坡口形式。', qc: '同单边 V：箭头指向坡口侧。', src: 'GB/T 985.1-2008' },
  { id: 'w-back', re: /封底焊/i, zh: '封底焊缝', explain: '正面焊完后从背面清根再焊一道。', why: '保证根部熔透、消除根部缺陷。', qc: '这是全熔透的必要工序，必须查清根记录。', src: 'GB/T 324-2008' },
  { id: 'w-fillet', re: /角焊/i, zh: '角焊缝', explain: '两板成角相交，焊缝截面为三角形。', why: 'T 形、角接、搭接都用角焊，靠焊脚传力。', qc: '量焊脚 z 或喉厚 a，看咬边、焊瘤。', src: 'GB/T 324-2008' },
  { id: 'w-plug', re: /塞焊|槽焊/i, zh: '塞焊 / 槽焊缝', explain: '在上板开孔或开槽，把下板焊在一起。', why: '搭接结构不想在边缘焊时用，减少变形。', qc: '查孔径/槽宽与填充是否饱满。', src: 'GB/T 324-2008' },
  { id: 'w-spot', re: /点焊/i, zh: '点焊缝', explain: '电阻点焊，焊点为一小圆。', why: '薄板搭接快速连接。', qc: '查焊点直径与间距、熔核。', src: 'GB/T 324-2008' },
  { id: 'w-seam', re: /缝焊/i, zh: '缝焊缝', explain: '滚焊形成连续焊缝。', why: '要求密封的薄板搭接。', qc: '查气密性、焊透率。', src: 'GB/T 324-2008' }
];

export const WELD_AUX = [
  { id: 'wa-flat', re: /平面符号|焊缝齐平/i, zh: '平面符号（焊缝表面齐平）', explain: '要求焊缝表面与母材平齐，一般需加工。', why: '有配合面或疲劳要求时才要求齐平。', qc: '齐平要打磨/机加工，查余高是否为 0。', src: 'GB/T 324-2008' },
  { id: 'wa-concave', re: /凹面符号/i, zh: '凹面符号', explain: '焊缝表面要求凹陷。', why: '减少应力集中，特定节点才用。', qc: '查凹度，过度凹陷会减薄有效厚度。', src: 'GB/T 324-2008' },
  { id: 'wa-convex', re: /凸面符号/i, zh: '凸面符号', explain: '焊缝表面要求凸起。', why: '补偿根部，或特殊工艺要求。', qc: '查凸度与过渡是否圆滑。', src: 'GB/T 324-2008' }
];

export const WELD_SUPP = [
  { id: 'ws-backing', re: /带垫板|垫板符号/i, zh: '带垫板符号', explain: '焊缝背面加垫板（钢垫/陶瓷垫）。', why: '防止烧穿、保证根部成型，单面焊双面成型常用。', qc: '查垫板材质、贴合、焊后是否拆除。', src: 'GB/T 324-2008' },
  { id: 'ws-3side', re: /三面焊/i, zh: '三面焊符号', explain: '工件三面都要焊。', why: '构件端部三面围焊保证连接强度。', qc: '按符号数面，漏一面就是缺陷。', src: 'GB/T 324-2008' },
  { id: 'ws-around', re: /周围焊|环绕焊/i, zh: '周围焊缝符号', explain: '沿工件四周整圈焊。', why: '管件、法兰、开孔补强要整圈密封。', qc: '整圈连续，查起弧收弧搭接。', src: 'GB/T 324-2008' },
  { id: 'ws-field', re: /现场焊|工地焊/i, zh: '现场焊接符号', explain: '在现场安装时焊，不在车间焊。', why: '分段运输后再连接，车间焊不了。', qc: '现场条件差，重点查防风、预热、清根。', src: 'GB/T 324-2008' },
  { id: 'ws-tail', re: /尾部符号/i, zh: '尾部符号', explain: '标注工艺方法、焊材等附加信息。', why: '把工艺要求直接写在图面上。', qc: '按尾部注明选焊材与工艺，别用默认。', src: 'GB/T 324-2008' }
];

export const WELD_PROCESS = [
  { id: 'p111', re: /\b111\b/, zh: '111 焊条电弧焊（SMAW）', explain: '手工电弧焊，焊条熔化。', why: '最通用，设备简单，适合现场与全位置。', qc: '查焊条牌号、烘干记录、焊工证。', src: 'GB/T 5185' },
  { id: 'p121', re: /\b121\b/, zh: '121 埋弧焊（SAW）', explain: '焊丝埋在焊剂下燃烧。', why: '长直焊缝效率高、成型好。', qc: '查焊剂烘干、焊丝牌号、道间清渣。', src: 'GB/T 5185' },
  { id: 'p131', re: /\b131\b/, zh: '131 MIG 焊（熔化极惰性气体保护）', explain: '惰性气体保护，适合铝、不锈钢。', why: '铝及不锈钢用惰性气体防氧化。', qc: '查气体纯度、流量。', src: 'GB/T 5185' },
  { id: 'p135', re: /\b135\b/, zh: '135 MAG 焊（熔化极活性气体保护）', explain: 'CO₂ 或混合气体保护，碳钢常用。', why: '比焊条效率高、飞溅小。', qc: '查气体配比、送丝速度。', src: 'GB/T 5185' },
  { id: 'p141', re: /\b141\b/, zh: '141 TIG 焊（钨极氩弧焊）', explain: '钨极不熔化，填丝另加。', why: '打底焊质量高，薄板与管子根部常用。', qc: '查根部成型、背面保护。', src: 'GB/T 5185' },
  { id: 'p15', re: /\b(15|151)\b/, zh: '15 等离子弧焊', explain: '等离子弧作热源，能量密度高。', why: '厚板一次焊透、变形小。', qc: '查小孔效应与背面成型。', src: 'GB/T 5185' },
  { id: 'p311', re: /\b311\b/, zh: '311 氧乙炔气焊', explain: '火焰加热熔化。', why: '薄板、无电场合。', qc: '查火焰性质与变形。', src: 'GB/T 5185' },
  { id: 'p51', re: /\b51\b/, zh: '51 电子束焊', explain: '真空电子束，深宽比大。', why: '厚件一次穿透、热影响区极小。', qc: '查真空度、焊缝位置精度。', src: 'GB/T 5185' },
  { id: 'p52', re: /\b52\b/, zh: '52 激光焊', explain: '激光作热源，热输入小。', why: '精度高、变形小。', qc: '查装配间隙（激光对间隙极敏感）。', src: 'GB/T 5185' },
  { id: 'p21', re: /\b(21|22)\b/, zh: '21/22 电阻点焊 / 缝焊', explain: '通电加压熔化。', why: '薄板批量连接。', qc: '查电极压力、电流、熔核直径。', src: 'GB/T 5185' }
];

export const GROOVES = [
  { id: 'g-alpha', re: /坡口角|α/, zh: '坡口角 α', explain: 'V/U 形坡口两坡口面的夹角，V 形一般 60°（40~60°）。', why: '角度决定焊枪/焊条能否伸到根部。', qc: '角度过小焊不到根部，过大填充量大、变形大。', src: 'GB/T 985.1-2008' },
  { id: 'g-b', re: /间隙\s?b|根部间隙/i, zh: '根部间隙 b', explain: '两板根部的间距。', why: '留间隙让熔敷金属填到根部。', qc: '间隙超差是最常见的装配缺陷，必须量。', src: 'GB/T 985.1-2008' },
  { id: 'g-c', re: /钝边\s?c/i, zh: '钝边 c', explain: '坡口底部保留的直边高度，通常 2~4mm。', why: '防止烧穿，同时保证清根后有足够金属。', qc: '钝边过大→未熔透；过小→烧穿。', src: 'GB/T 985.1-2008' },
  { id: 'g-h', re: /坡口深度\s?h/i, zh: '坡口深度 h', explain: '坡口的加工深度。', why: '与板厚配合决定熔透程度。', qc: '深度不足→熔深不够。', src: 'GB/T 985.1-2008' },
  { id: 'g-doublev', re: /双V形|X形坡口/i, zh: '双 V 形（X 形）坡口', explain: '两面都开 V 形。', why: '厚板双面焊，比单面 V 省一半焊材、变形对称。', qc: '查两面坡口对称性与清根。', src: 'GB/T 985.1-2008' },
  { id: 'g-steep', re: /陡边坡口/i, zh: '陡边坡口', explain: '坡口面角很小（5~20°）的窄坡口。', why: '厚板减少填充量。', qc: '查是否带衬垫。', src: 'GB/T 985.1-2008' }
];

export const JOINTS = [
  { id: 'j-butt', re: /对接接头|butt\s?joint/i, zh: '对接接头', explain: '两板在同一平面端面对接。', why: '受力最均匀，重要结构优先用。', qc: '查错边量、间隙、坡口。', src: 'GB/T 3375' },
  { id: 'j-tee', re: /T\s?形接头|T型接头/i, zh: 'T 形接头', explain: '一板垂直焊在另一板面上。', why: '加筋、支撑、隔板的标准连接。', qc: '根部是未熔合高发区，全熔透要清根。', src: 'GB/T 3375' },
  { id: 'j-lap', re: /搭接接头/i, zh: '搭接接头', explain: '两板部分重叠，边缘角焊。', why: '装配容差大，薄板常用。', qc: '查搭接宽度与边缘焊脚。', src: 'GB/T 3375' },
  { id: 'j-corner', re: /角接接头/i, zh: '角接接头', explain: '两板成直角在端部连接。', why: '箱形结构、围壁常用。', qc: '查是否全熔透、有无垫板。', src: 'GB/T 3375' }
];

export const STEEL = [
  { id: 's-normal', re: /\b(A|B|D|E)\s?(32|36|40)\b/, zh: '一般强度/高强度船体结构钢', explain: '字母 A/B/D/E 是冲击韧性等级（对应试验温度 20/0/-20/-40℃），数字是屈服强度级别（315/355/390 MPa 量级）。例 AH36 = 高强度、0℃冲击、屈服 355 级。', why: '低温冲击等级决定能不能用在低温部位，用错就是安全隐患。', qc: '查材质证书的等级字母，A 级钢不能替代 D/E 级用于低温区。', src: 'GB/T 712 / 船级社规范' },
  { id: 's-h', re: /\b[A-E]H\s?(32|36|40)\b/, zh: '高强度船体钢（H = Higher strength）', explain: 'H 表示高强度，屈服强度比普通钢高一档。', why: '减轻结构重量。', qc: '高强度钢焊接要专用焊材与预热，不能按普通钢工艺。', src: '船级社规范' },
  { id: 's-sus', re: /SUS\s?(304|316|321|316L)|304L?\b|316L?\b/, zh: '奥氏体不锈钢', explain: '304 通用耐蚀；316 含钼，耐氯离子；L 表示低碳。', why: 'LNG/化学品罐与管系防腐蚀。', qc: '不能用碳钢焊材；层间温度要控，防敏化。', src: 'JIS/GB' },
  { id: 's-al', re: /\b(5083|6082|5052|6061)\b/, zh: '铝合金牌号', explain: '5083 是铝镁系，LNG 罐常用；6082 可热处理强化。', why: '低温韧性好、重量轻，适合低温储罐。', qc: '铝焊要惰性气体保护，禁止钢铝直接接触（电偶腐蚀）。', src: 'GB/T 3190' },
  { id: 's-cuni', re: /CuNi|铜镍|B10|B30|90\/10|70\/30/, zh: '铜镍合金（90/10、70/30）', explain: '耐海水腐蚀的管材。', why: '海水管系标准材料。', qc: '焊接要专用焊丝，防铁污染。', src: '—' },
  { id: 's-duplex', re: /2205|S31803|双相钢/i, zh: '双相不锈钢', explain: '奥氏体+铁素体双相组织，强度与耐蚀都高。', why: '高氯环境管系。', qc: '热输入要严格控制，否则析出有害相。', src: '—' }
];

export const SECTIONS = [
  { id: 'sec-fb', re: /^FB\s?(\d{2,4})\s?[xX×]\s?(\d{1,3})$/, zh: '扁钢 Flat Bar（宽×厚）', explain: 'FB 后两个数是宽度和厚度（mm），不是材料号。', why: '扁钢按宽面方向受力，方向装反强度差很多。', qc: '核对宽、厚与朝向；宽面朝里朝外是最常见错。', src: 'GB/T 704' },
  { id: 'sec-pl', re: /^PL\s?(\d{1,3})$/, zh: '钢板 Plate（厚度）', explain: 'PL 后数字是板厚（mm）。', why: '板厚决定承载与焊接工艺。', qc: '查板厚与材质证书。', src: 'GB/T 709' },
  { id: 'sec-l', re: /^L\s?(\d{2,3})\s?[xX×]\s?(\d{2,3})\s?[xX×]\s?(\d{1,2})$/, zh: '等边角钢（肢宽×肢宽×厚）', explain: 'L 后三数是两肢宽和厚度。', why: '小构件、加强、支架常用。', qc: '查肢宽、厚度、朝向。', src: 'GB/T 706' },
  { id: 'sec-hp', re: /\bHP\s?\d{2,3}\s?[xX×]\s?\d{1,3}/, zh: '球扁钢 HP（船用）', explain: 'HP 是球扁钢，船体骨材常用（比角钢抗扭好）。', why: '同样重量下惯性矩大，船体骨架首选。', qc: '查型号与球头方向。', src: 'GB/T 9945' },
  { id: 'sec-h', re: /^H\s?\d{2,4}\s?[xX×]/, zh: 'H 型钢（高×宽×腹板×翼板）', explain: 'H 型钢，标法通常为四个数。', why: '大跨度梁柱。', qc: '查截面与朝向。', src: 'GB/T 11263' },
  { id: 'sec-tube', re: /[ØΦφ]\s?\d+\s?[xX×]\s?\d+(\.\d+)?/, zh: '圆管（外径×壁厚）', explain: 'Ø 后是外径，× 后是壁厚。', why: '管系、支撑。', qc: '查外径、壁厚、材质三者。', src: '—' }
];

export const PIPING = [
  { id: 'pi-dn', re: /\bDN\s?(\d{1,4})\b/, zh: 'DN 公称通径', explain: '公称直径（近似内径，mm），是尺寸系列代号不是实测值。', why: '统一管件、阀门的接口尺寸。', qc: 'DN 与 NPS 不能简单等值换算，按标准表对。', src: 'GB/T 1047' },
  { id: 'pi-nps', re: /\bNPS\s?(\d+(\.\d+)?)/, zh: 'NPS 英制公称尺寸', explain: '英制通径（英寸）。NPS 2 ≈ DN50，但不等值。', why: '国际项目用英制。', qc: '查标准对照表，别直接乘 25。', src: 'ASME B36.10M' },
  { id: 'pi-sch', re: /\bSCH\s?(\d{1,3})|SCH\s?(STD|XS|XXS)/, zh: 'SCH 壁厚等级', explain: 'Schedule 壁厚系列号，同一 DN 下 SCH 越大壁越厚。', why: '用系列号统一壁厚，避免逐个标数值。', qc: '查壁厚对照表，SCH 数不等于 mm。', src: 'ASME B36.10M' },
  { id: 'pi-cl', re: /\bCL\s?(150|300|600|900|1500|2500)\b|\bPN\s?(\d{1,3})\b/, zh: '压力等级 CL/PN', explain: 'CL 是美标 Class（磅级），PN 是欧标（bar 级）。', why: '决定法兰厚度、垫片、螺栓等级。', qc: '法兰、垫片、螺栓三者等级必须一致，混用是最常见错。', src: 'ASME B16.5 / EN 1092' },
  { id: 'pi-line', re: /\b\d{1,2}"\s?[-–—]\s?[A-Z]/, zh: '管线号', explain: '典型格式：尺寸-介质代号-管道等级-序号。', why: '一条管线一个号，用于全流程追溯。', qc: '管线号与 P&ID 必须一致，错号会导致装错管。', src: '—' },
  { id: 'pi-elbow', re: /ELBOW|弯头/i, zh: '弯头', explain: '90°/45° 弯头，分长半径（LR）短半径（SR）。', why: '改变流向，长半径阻力小。', qc: '查角度、半径类型、壁厚等级。', src: 'ASME B16.9' },
  { id: 'pi-tee', re: /\bTEE\b|三通/i, zh: '三通', explain: '等径/异径三通，分支连接。', why: '分支不能直接开孔焊，要用三通保证强度。', qc: '查等径/异径与等级。', src: 'ASME B16.9' },
  { id: 'pi-red', re: /REDUCER|异径管|大小头/i, zh: '异径管', explain: '同心/偏心异径，变径用。', why: '偏心用于保持管底平齐（防积液）。', qc: '查同心/偏心与方向（偏心要"顶平"或"底平"）。', src: 'ASME B16.9' }
];

export const VALVES = [
  { id: 'v-gv', re: /\bGV\b|\bGATE\b|闸阀/i, zh: '闸阀 GV', explain: '闸板升降启闭，全开全关用。', why: '流阻小，不用于节流。', qc: '查开关行程、填料渗漏。', src: '—' },
  { id: 'v-bv', re: /\bBV\b|\bBALL\b|球阀/i, zh: '球阀 BV', explain: '球体旋转启闭，快速开关。', why: '密封好、操作快。', qc: '查球体与阀座密封。', src: '—' },
  { id: 'v-bfv', re: /\bBFV\b|蝶阀|蝶形阀/i, zh: '蝶阀 BFV', explain: '蝶板旋转，体积小。', why: '大管径省空间。', qc: '查蝶板开度指示与密封面。', src: '—' },
  { id: 'v-ckv', re: /\bCKV\b|\bNRV\b|止回阀/i, zh: '止回阀 CKV', explain: '单向流通，防倒流。', why: '保护泵与设备。', qc: '查安装方向（箭头与流向一致）。', src: '—' },
  { id: 'v-psv', re: /\bPSV\b|\bPRV\b|安全阀/i, zh: '安全阀 PSV/PRV', explain: '超压自动泄放。', why: '压力容器强制要求。', qc: '查整定压力、铅封、校验报告（最重要）。', src: '—' },
  { id: 'v-cv', re: /\bCV\b|\bHV\b|\bMOV\b|调节阀/i, zh: '调节阀 CV/HV/MOV', explain: 'CV 调节流量，HV 手动，MOV 电动。', why: '工艺参数控制。', qc: '查气开/气闭失效位置、行程。', src: '—' }
];

export const INSTR = [
  { id: 'i-pi', re: /\bPI\b|\bPG\b/, zh: '压力表 PI/PG', explain: '就地压力指示。', why: '运行监视。', qc: '查量程、精度等级、检定有效期。', src: '—' },
  { id: 'i-ti', re: /\bTI\b|\bTG\b/, zh: '温度计 TI/TG', explain: '就地温度指示。', why: '—', qc: '查量程与插入深度。', src: '—' },
  { id: 'i-ft', re: /\bFT\b|\bFI\b/, zh: '流量变送/指示 FT/FI', explain: '流量测量。', why: '—', qc: '查直管段长度要求。', src: '—' },
  { id: 'i-pt', re: /\bPT\b/, zh: '压力变送器 PT', explain: '压力信号远传。', why: '—', qc: '查取压点位置与隔离。', src: '—' },
  { id: 'i-lt', re: /\bLT\b|\bLG\b/, zh: '液位变送/玻璃板 LT/LG', explain: '液位测量。', why: '—', qc: '查量程与零点。', src: '—' },
  { id: 'i-ai', re: /\bAI\b/, zh: '分析仪表 AI', explain: '气体/液体成分分析。', why: '—', qc: '查取样与标定。', src: '—' }
];

export const HULL = [
  { id: 'h-shell', re: /SHELL|壳体|外板/i, zh: '壳体 / 外板', explain: '船体或罐体的主体板，是全图的基准面。', why: '既承力又是密封边界，不能随意开孔。', qc: '曲率部位构件要预弯，直板硬装会咬边。', src: '—' },
  { id: 'h-deck', re: /DECK|甲板/i, zh: '甲板', explain: '水平分隔板，分主甲板与各层甲板。', why: '提供水平强度与作业面。', qc: '查板厚、开口补强。', src: '—' },
  { id: 'h-bhd', re: /BHD|BULKHEAD|舱壁|隔舱/i, zh: '舱壁', explain: '垂直分隔，分水密/油密/非密。', why: '分隔舱室、保证破舱稳性。', qc: '水密舱壁查密性试验记录。', src: '—' },
  { id: 'h-long', re: /LONGITUDINAL|纵桁|纵骨/i, zh: '纵桁 / 纵骨', explain: '纵向骨材，沿船长方向。', why: '承担总纵弯曲。', qc: '查连续性，中断处要有过渡。', src: '—' },
  { id: 'h-floor', re: /FLOOR|肋板/i, zh: '肋板', explain: '横向构件，在双层底内。', why: '支撑底板、传递横向载荷。', qc: '查开孔位置与补强。', src: '—' },
  { id: 'h-web', re: /WEB|腹板/i, zh: '腹板', explain: '梁的竖向板，承剪。', why: '厚度不足先屈曲。', qc: '查厚度、加筋间距。', src: '—' },
  { id: 'h-face', re: /FACE\s?PLATE|面板|翼板/i, zh: '面板 / 翼板', explain: '梁的横向板，承弯。', why: '提供抗弯惯性矩。', qc: '查板厚与拼接位置（避开最大弯矩区）。', src: '—' },
  { id: 'h-strut', re: /STRUT|支柱/i, zh: '支柱', explain: '竖向支撑构件。', why: '把上层载荷传到下层。', qc: '查垂直度与端部连接。', src: '—' },
  { id: 'h-bracket', re: /BRACKET|肘板|筋板/i, zh: '肘板 / 筋板', explain: '加强用小块板，连接两构件。', why: '降低应力集中、缩短无支撑跨度。', qc: '查组号、数量、朝向；漏装不影响外观但影响强度。', src: '—' }
];

export const LNG = [
  { id: 'l-tank', re: /液货舱|CARGO\s?TANK|液罐/i, zh: '液货舱 / 液罐', explain: '装液化气体的容器，分薄膜型与独立型。', why: 'LNG 需 -163℃ 保温。', qc: '查保温层完整性、密性试验。', src: 'IGC 规则' },
  { id: 'l-membrane', re: /薄膜型|MEMBRANE|NO96|MARK\s?III/i, zh: '薄膜型围护系统', explain: 'NO96（殷瓦钢+胶合板绝热箱）、Mark III（不锈钢波纹膜+增强聚氨酯）。', why: '舱容利用率高。', qc: '薄膜波纹板焊缝是核心（殷瓦钢手焊），查密性。', src: 'GTT 技术' },
  { id: 'l-moss', re: /MOSS|球形罐|球罐/i, zh: 'Moss 独立球罐', explain: '铝合金球形独立舱，外覆绝热。', why: '结构独立、抗晃荡。', qc: '查球壳板拼焊与赤道环焊缝。', src: '—' },
  { id: 'l-secondary', re: /次屏壁|SECONDARY\s?BARRIER/i, zh: '次屏壁', explain: '主屏壁失效时的第二道屏障。', why: '双壳保险，防泄漏到船体。', qc: '次屏壁完整性是验船重点。', src: 'IGC 规则' },
  { id: 'l-insul', re: /绝热|INSULATION|保温/i, zh: '绝热层', explain: '保温箱/喷涂聚氨酯等。', why: '减少蒸发率（BOG）。', qc: '查厚度、含水率、密性。', src: '—' },
  { id: 'l-support', re: /SUPPORT\s?RING|支撑环|固定加强环/i, zh: '支撑环 / 固定加强环', explain: '沿罐壁一圈的加强结构，把罐体载荷传到船体。', why: '罐体与船体之间要传力又要允许温度变形。', qc: '查环的同心度、与壳体贴合、全熔透节点。', src: '—' },
  { id: 'l-antiroll', re: /ANTI-?\s?ROLLING|防横摇|止摇/i, zh: '防横摇装置', explain: '限制罐体横向晃动的结构。', why: '船舶横摇时保护罐体与管系。', qc: '查止挡间隙、支座螺栓/焊接。', src: '—' },
  { id: 'l-vacuum', re: /真空环|VACUUM\s?RING/i, zh: '真空环（环段编号）', explain: '罐体分段/环缝的编号段。', why: '便于分段预制与合拢对位。', qc: '分段号装错会导致合拢错边。', src: '—' },
  { id: 'l-bog', re: /\bBOG\b|蒸发气/i, zh: 'BOG 蒸发气', explain: 'LNG 蒸发产生的气体，需回收或烧掉。', why: '控制舱压。', qc: '查 BOG 管系与压缩机。', src: '—' }
];

export const MARKS = [
  { id: 'm-detail', re: /DETAIL|详图/i, zh: '详图（局部放大）', explain: '局部放大图，编号 A1/A2…', why: '主视图比例画不出焊缝细节。', qc: '节点做法只看详图。', src: 'GB/T 4458' },
  { id: 'm-section', re: /SECTION|剖面/i, zh: '剖面图', explain: '沿剖切线切开后的截面。', why: '厚度、坡口只有切开才看得见。', qc: '剖面里才有板厚与焊缝形式。', src: 'GB/T 4458' },
  { id: 'm-view', re: /VIEW|视图/i, zh: '视图（辅助投影）', explain: '另一个方向的投影。', why: '补充被遮挡的形状。', qc: '注意视向标注，否则左右装反。', src: 'GB/T 4458' },
  { id: 'm-acc', re: /ACC\.?\s*DETAIL/i, zh: '详见详图', explain: '此处做法见指定详图编号。', why: '避免主视图塞满细节。', qc: '必须翻到对应详图，不能按默认做法。', src: '—' },
  { id: 'm-looking', re: /LOOKING\s?(FORE|AFT|UP|DOWN|PORT|STBD)/i, zh: '视向（向船首/尾/上/下/左/右）', explain: '说明视图朝哪个方向看。', why: '决定镜像关系。', qc: '视向搞错＝左右装反，返工代价最大。', src: '—' },
  { id: 'm-sym', re: /左右对称|SYMMETRICAL/i, zh: '对称件', explain: '只画一半，另一半镜像。', why: '省图面。', qc: '镜像件下料注意翻面，别割两块一样的。', src: '—' },
  { id: 'm-typ', re: /\bTYP\b|\bTYPICAL\b/i, zh: 'TYP 典型（同类型均如此）', explain: '表示"其余同类做法相同"。', why: '减少重复标注。', qc: '别只做一个，要按数量全做。', src: '—' },
  { id: 'm-nts', re: /\bNTS\b|NOT\s?TO\s?SCALE/i, zh: 'NTS 不按比例', explain: '图面尺寸不代表实际比例。', why: '示意为主。', qc: '严禁在图上量尺寸，只认标注数字。', src: '—' },
  { id: 'm-ref', re: /\bREF\b|参考/i, zh: 'REF 参考尺寸', explain: '供参考，不作验收依据。', why: '方便读图。', qc: '验收不按 REF 尺寸判，按主尺寸与公差。', src: '—' },
  { id: 'm-cl', re: /\bCL\b(?!\s?\d)|\bC\.L\.|中心线/i, zh: '中心线 CL', explain: '理论中心位置。', why: '对称与定位基准。', qc: '所有对称尺寸都从 CL 量。', src: '—' },
  { id: 'm-elev', re: /\bEL[\.\s:]*[+-]?\d+|\bELEV\b|标高/i, zh: '标高 EL', explain: '相对基准的高度。', why: '统一高度基准。', qc: '先确认基准面（基线/甲板面）。', src: '—' },
  { id: 'm-page', re: /共\s?\d+\s?页|PAGE\s?\d|SHEET\s?\d/i, zh: '页数与页码', explain: '整套图共几页。', why: '一套图是完整信息集。', qc: '必须凑齐，材料表在别页。', src: '—' },
  { id: 'm-rev', re: /\bREV\b|版次|REVISION/i, zh: '版次 REV', explain: '图纸修改版本号。', why: '施工必须用最新版。', qc: '开工前先确认版次，用旧版是重大事故。', src: '—' },
  { id: 'm-scale', re: /\bSCALE\b|比例/i, zh: '比例', explain: '图面长度与实际长度之比。', why: '—', qc: '比例仅供估算，验收认标注尺寸。', src: '—' }
];

export const DIMRULES = [
  { id: 'd-r', re: /^R\s?\d+(\.\d+)?$/, zh: '半径 R', explain: 'R 后是圆弧半径（mm）。', why: '曲面构件的成型依据。', qc: '贴该圆弧的板必须预弯。', src: 'GB/T 4458.4' },
  { id: 'd-sr', re: /^SR\s?\d+/, zh: '球面半径 SR', explain: '球面半径。', why: '球罐/封头。', qc: '查球面度。', src: 'GB/T 4458.4' },
  { id: 'd-dia', re: /^[ØΦφ]\s?\d+(\.\d+)?/, zh: '直径 Ø', explain: '孔或圆的直径。', why: '配合尺寸。', qc: '查孔径与位置度。', src: 'GB/T 4458.4' },
  { id: 'd-sq', re: /^□\s?\d+/, zh: '正方形 □', explain: '方形截面边长。', why: '方管/方钢。', qc: '查边长与圆角。', src: 'GB/T 4458.4' },
  { id: 'd-tol', re: /±\s?\d/, zh: '公差 ±', explain: '允许偏差。', why: '加工必然有误差。', qc: '超差即不合格，别按"差不多"处理。', src: 'GB/T 1804' },
  { id: 'd-angle', re: /^\d{1,3}(\.\d+)?°(\s?\d{1,2}'?)?$/, zh: '角度（度/分）', explain: '分段角或坡口角。', why: '分块下料与拼装依据。', qc: '角度错→整圈合不拢，且累积。', src: 'GB/T 4458.4' },
  { id: 'd-thk', re: /^[tT]\s?=?\s?\d{1,3}(\.\d)?$/, zh: '厚度 t', explain: '板厚标记。', why: '与规格表对应。', qc: '查实测厚度。', src: '—' }
];

export const QC_ABBR = [
  { id: 'q-wps', re: /\bWPS\b/, zh: 'WPS 焊接工艺规程', explain: '规定坡口、焊材、电流、预热等参数的文件。', why: '保证焊接质量可重复。', qc: '现场必须按 WPS 执行，参数不符即停工。', src: '—' },
  { id: 'q-pqr', re: /\bPQR\b/, zh: 'PQR 焊接工艺评定报告', explain: '验证 WPS 可行性的试验报告。', why: 'WPS 必须有 PQR 支撑。', qc: '查 PQR 覆盖的板厚/材质范围。', src: '—' },
  { id: 'q-ndt', re: /\bNDT\b|\bNDE\b/, zh: 'NDT 无损检测', explain: '不破坏的检测总称。', why: '查内部缺陷。', qc: '查比例、部位、时间（焊后 24h 才做 UT）。', src: '—' },
  { id: 'q-rt', re: /\bRT\b|射线/i, zh: 'RT 射线检测', explain: 'X/γ 射线成像，看内部气孔夹渣。', why: '对接全熔透常用。', qc: '查胶片等级与评片标准。', src: '—' },
  { id: 'q-ut', re: /\bUT\b|超声/i, zh: 'UT 超声波检测', explain: '超声查内部缺陷，对裂纹敏感。', why: '厚板与 T 形全熔透必用。', qc: '查探头角度与扫查覆盖率。', src: '—' },
  { id: 'q-mt', re: /\bMT\b|磁粉/i, zh: 'MT 磁粉检测', explain: '查表面/近表面缺陷，仅限铁磁材料。', why: '角焊缝表面裂纹。', qc: '查磁化方向（两个方向都要）。', src: '—' },
  { id: 'q-pt', re: /\bPT\b|渗透/i, zh: 'PT 渗透检测', explain: '查表面开口缺陷，任何材料都行。', why: '不锈钢角焊缝。', qc: '查清洗与显像时间。', src: '—' },
  { id: 'q-itp', re: /\bITP\b/, zh: 'ITP 检验试验计划', explain: '列出各工序检验点（H/W/R 点）。', why: '业主/船检参与节点。', qc: 'H 点（停检点）未通知就施工＝返工。', src: '—' },
  { id: 'q-ncr', re: /\bNCR\b/, zh: 'NCR 不合格品报告', explain: '记录不符合项及处置。', why: '闭环管理。', qc: 'NCR 未关闭不能进入下道工序。', src: '—' },
  { id: 'q-mtc', re: /\bMTC\b|\bCMTR\b/, zh: 'MTC 材质证明书', explain: '材料化学成分与力学性能证明。', why: '追溯材料。', qc: '查炉批号与实物钢印是否对应。', src: '—' },
  { id: 'q-bom', re: /\bBOM\b|材料表/i, zh: 'BOM 材料表', explain: '列出所有零件、规格、数量、材质。', why: '备料与对账依据。', qc: '球标号须在 BOM 有对应条目，缺项＝漏件。', src: '—' },
  { id: 'q-spool', re: /\bSPOOL\b|管段/i, zh: 'SPOOL 管段', explain: '预制管段，现场只做接口焊。', why: '车间预制质量高。', qc: '查管段号与安装位置对应。', src: '—' }
];


export const WELD_SIZE = [
  { id: 'ws-z', re: /^z\s?\d{1,2}$/i, zh: 'z + 数字 = 角焊缝焊脚', explain: 'z 后面的数字是焊脚长度（mm），不是熔深、不是焊缝长度。上下各标一次＝双面角焊。', why: '角焊缝靠焊脚截面传力，焊脚直接决定承载能力，所以按焊脚验收而不是按焊了几道。', qc: '用焊脚尺逐条量：标 z13 就是 13mm，实测偏小即不合格。', src: 'GB/T 324-2008' },
  { id: 'ws-a', re: /^a\s?\d{1,2}$/, zh: 'a + 数字 = 角焊缝喉厚', explain: 'a 是焊缝的计算喉厚（mm），等于焊脚 × 0.7 左右。', why: '按喉厚计算强度更接近实际受力截面。', qc: 'a 与 z 是两种标法，别混：图上一旦用 a，就按喉厚验收。', src: 'GB/T 324-2008' },
  { id: 'ws-pjp', re: /\bPJP\b/i, zh: 'PJP 部分熔透', explain: 'Partial Joint Penetration：开坡口但只要求焊到一定深度，不要求熔透到根部。', why: '该节点受力不需要焊透，全熔透反而热输入大、变形大、成本高。', qc: '不要按全熔透标准查。按图纸给的坡口深度/熔深验收，NDT 比例也不同。', src: 'AWS D1.1 / 船级社规范' },
  { id: 'ws-fp', re: /\bF\.?P\.?\b(?!\s*T)/i, zh: 'F.P. 全熔透', explain: 'Full Penetration：要求焊透到根部。', why: '受拉、疲劳关键节点必须全熔透，否则根部缺口成为裂纹源。', qc: '与 PJP 是两个等级，混做即重大偏差。查 UT/RT 比例。', src: 'AWS D1.1' },
  { id: 'ws-fpt', re: /F\.?P\.?\s*T-?\s*WELD|全熔透焊/i, zh: 'F.P. T-WELD 全熔透 T 型接头', explain: '两块板成 T 形相交，要求熔透到根部。', why: 'T 型接头根部是未熔合高发区，必须明确要求全熔透并配合清根。', qc: '查坡口型式、清根记录、UT 比例。', src: 'AWS D1.1' },
  { id: 'ws-gouge', re: /电弧刨削|碳弧气刨|清根|back\s?goug/i, zh: '背面碳弧气刨清根', explain: '全熔透焊接前，从背面把根部清到见金属再焊。', why: '不清根＝根部残留氧化皮与夹渣，超声探伤必出缺陷。', qc: '工序必检项，必须有清根记录。漏了就是重大缺陷。', src: '船厂焊接工艺惯例' },
  { id: 'ws-noscale', re: /NO\s?SCALLOPS?/i, zh: 'NO SCALLOPS 不开放角', explain: '型材穿越处不开扇形切口，直接贴合焊接。', why: '开扇形切口会削弱母材截面。', qc: '开了就是不符图。', src: '图面注明' },
  { id: 'ws-wno', re: /^W\s?\d{1,2}$/, zh: 'W + 数字 = 焊口号', explain: '标识某一道焊缝，对应 WPS 与焊工代号。', why: '焊缝要能追溯到工艺卡和焊工。', qc: 'W 开头是焊缝，不是零件，别按零件报料。', src: '船厂惯例' }
];

export const STRUCT_EXTRA = [
  { id: 'h-doubling', re: /DOUBLING|重叠板|重砲板|覆板/i, zh: '重叠板 / 覆板（DOUBLING）', explain: '垫在构件与壳体之间的板，把集中载荷摊开。', why: '构件把力集中传到薄壳上，薄壳会被局部拉裂；垫板扩大受力面积，降低局部应力。', qc: '与壳体必须密贴，间隙超标会导致焊不透、应力集中。', src: '船体结构通用做法' },
  { id: 'h-stopper', re: /STOPPER|止挡/i, zh: '止挡板', explain: '限制构件位移的挡块。', why: '限制行程，防止撞坏主体。', qc: '查位置与预留间隙。', src: '—' },
  { id: 'h-flange2', re: /\bFLANGE\b|加强圈/i, zh: '法兰 / 加强圈', explain: '管法兰，或结构上的加强圈（看上下文）。', why: '环向构件受压会椭圆化，加强圈维持截面形状。', qc: '管法兰查标准号与压力等级；加强圈查焊缝连续性。', src: '—' }
];

export const NUM_RULES = [
  { id: 'n-page', re: /^第\s?\d+\s?页$|^PAGE\s?\d+$/i, zh: '页码', explain: '这是第几页。配合"共 N 页"确认是否齐全。', why: '一套图是完整信息集。', qc: '缺页就不能开工，材料表常在别页。', src: '—' },
  { id: 'n-plate', re: /^(1[0-9]|2[0-9]|3[0-9]|4[0-9]|5[0-9]|6[0-9])(\.\d)?$/, zh: '可能是板厚（10~70mm 区间的单独数字）', explain: '图纸上单独出现的两位数常是板厚 t（mm），但也可能是间距、数量或编号尾数。', why: '板厚是最常被单独标注的参数。', qc: '不要只看数字猜，看它引出线指向哪：指向板边＝板厚，指向两线之间＝间距。', src: '—' },
  { id: 'n-dims', re: /^\d{3,5}$/, zh: '大尺寸（mm）', explain: '三到五位的整数一般是长度/间距/坐标尺寸（mm）。', why: '结构总尺寸都是毫米级。', qc: '注意单位：国内图纸默认 mm，英制图纸会另标 inch 或 "。', src: '—' },
  { id: 'n-dec', re: /^\d{1,3}\.\d$/, zh: '带一位小数的尺寸', explain: '多为板厚（如 25.3、27.1）或标高。', why: '船体板厚按规格系列取值，常带小数。', qc: '与规格表核对，别取整。', src: '—' },
  { id: 'n-code', re: /^[A-Z]{1,4}\d{2,4}$/, zh: '构件/分区编号（字母+数字）', explain: '如 SHO2、SH24：字母段是类别，数字是序号。', why: '大批构件要编号才能预制、对位、报验。', qc: '编号与分段表/材料表逐条对，错号＝装错位置。', src: '—' }
];


export const MISC = [
  { id: 'x-letter', re: /^(?:[A-Z]|[A-Z]-[A-Z]|[A-Z]\d{1,2})$/, zh: '剖切/详图代号（A、A-A、A1 等）', explain: '图上单独的字母或 A-A、A1 是剖切线/详图代号，对应 SECTION A-A、DETAIL A1。不是图幅，也不是焊脚。', why: '一张图有多个剖切位置，用字母区分，避免混淆。', qc: '顺着同名剖切线找对应剖面，找不到就是引用断裂（图有错）。', src: 'GB/T 4458' },
  { id: 'x-num1', re: /^\d$/, zh: '单个数字', explain: '常为页号、序号、视图编号或零件号尾数。', why: '—', qc: '结合位置判断，别当尺寸。', src: '—' },
  { id: 'x-stuck', re: /^[A-Z]{2}\d{4,6}\.?\d*$/, zh: '疑似两个标注被粘在一起', explain: '形如 SH1825.3，很可能是 SH18 与 25.3 两个相邻标注被识别成一块。', why: '字距太近时 OCR 会把两个框合并。', qc: '这类要人工核对原图，别直接采用。', src: '—' },
  { id: 'x-unit-mm', re: /^(mm|MM|毫米)$/, zh: '单位 mm', explain: '图纸默认单位是毫米。', why: '中国图纸不加单位也默认 mm。', qc: '英制图纸会另标 inch/"，注意区分。', src: 'GB/T 4458.4' }
];

export const KB_ALL = [
  ...WELD_BASIC, ...WELD_AUX, ...WELD_SUPP, ...WELD_PROCESS, ...GROOVES, ...JOINTS,
  ...STEEL, ...SECTIONS, ...PIPING, ...VALVES, ...INSTR, ...HULL, ...LNG, ...MARKS,
  ...DIMRULES, ...QC_ABBR, ...WELD_SIZE, ...STRUCT_EXTRA, ...NUM_RULES,
  ...KB_EXT_ALL, ...KB_EXT2, ...KB_EXT3, ...KB_EXT4, ...KB_EXT5, ...MISC
];
