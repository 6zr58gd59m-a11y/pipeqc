// 扩充包 2：WPS 工艺参数、零件加工图、P&ID 设备位号、管系单线图细节
// 这三块是首轮跨图类测试里掉得最狠的（WPS 50%、加工图 68%）

export const WPS_PARAMS = [
  { id: 'wq-root', re: /ROOT\s?GAP|根部间隙/i, zh: '根部间隙', explain: '组对时两板根部的空隙（mm）。', why: '留间隙才能焊到根部。', qc: '超差是最常见的装配缺陷，必须逐条量。', src: '—' },
  { id: 'wq-angle', re: /INCLUDED\s?ANGLE|坡口角|GROOVE\s?ANGLE/i, zh: '坡口角度', explain: 'V/U 形两坡口面的夹角。', why: '决定焊枪能否伸到根部。', qc: '角度小焊不到根部，角度大填充量大变形大。', src: 'GB/T 985.1' },
  { id: 'wq-current', re: /CURRENT\s?[:：]?\s?\d|\d+\s?[-~]\s?\d+\s?A\b|焊接电流/i, zh: '焊接电流（A）', explain: '决定熔深与熔敷率。', why: '电流过大烧穿、过小未熔合。', qc: '现场查电流表读数是否在 WPS 范围内。', src: '—' },
  { id: 'wq-voltage', re: /VOLTAGE|电压|\bV\b(?=\s*$)/i, zh: '电弧电压（V）', explain: '影响弧长与焊缝成形。', why: '电压高＝弧长、熔宽大、易咬边。', qc: '查电压表，与电流配合看。', src: '—' },
  { id: 'wq-speed', re: /TRAVEL\s?SPEED|焊接速度/i, zh: '焊接速度', explain: '单位时间焊缝长度。', why: '影响线能量与熔深。', qc: '过快未熔合，过慢烧穿变形。', src: '—' },
  { id: 'wq-preheat', re: /PREHEAT|预热/i, zh: '预热温度', explain: '焊前把母材加热到指定温度。', why: '降低冷却速度，防氢致冷裂纹（厚板、高强钢必做）。', qc: '现场实测记录，低于要求不得开焊。', src: '—' },
  { id: 'wq-interpass', re: /INTERPASS|层间温度/i, zh: '层间温度', explain: '多层焊时每道之间的温度上限。', why: '过高会降低韧性（尤其高强钢）。', qc: '测温枪实测，超温要停焊冷却。', src: '—' },
  { id: 'wq-gas', re: /SHIELDING\s?GAS|保护气体|\bAr\b|CO2|M21/i, zh: '保护气体', explain: 'Ar 惰性、CO₂ 或混合气活性。', why: '隔绝空气防氧化。', qc: '查气体种类、纯度（如 99.99%）、流量。', src: '—' },
  { id: 'wq-flow', re: /FLOW|流量\s?\d|L\/min/i, zh: '气体流量（L/min）', explain: '保护气出气量。', why: '太小保护不足，太大产生紊流卷入空气。', qc: '查浮子流量计读数。', src: '—' },
  { id: 'wq-passes', re: /PASSES?|道数|层道/i, zh: '焊道数', explain: '分几道焊完。', why: '控制线能量与变形。', qc: '查实际道数与层间清理。', src: '—' },
  { id: 'wq-pwht', re: /PWHT|POST\s?WELD\s?HEAT|焊后热处理/i, zh: '焊后热处理', explain: '焊后加热保温以消除残余应力。', why: '厚板、Cr-Mo 钢必需。', qc: '查温度曲线记录（升温速率、保温时间、降温速率）。', src: '—' },
  { id: 'wq-hard', re: /HARDNESS|硬度\s?HV|HB/i, zh: '硬度要求', explain: 'HV/HB 硬度值上限。', why: '硬度高＝脆、易裂。', qc: '查硬度检测点与报告。', src: '—' },
  { id: 'wq-joint', re: /JOINT\s?DESIGN|接头型式/i, zh: '接头型式', explain: '对接/角接/T 形/搭接。', why: '决定坡口与检测方式。', qc: '与图面对照，不能自行更改。', src: '—' },
  { id: 'wq-filler', re: /FILLER|焊材|ELECTRODE/i, zh: '焊材（填充金属）', explain: '焊条/焊丝/焊剂牌号。', why: '强度与母材匹配。', qc: '查牌号、规格、烘干记录、领用台账。', src: '—' }
];

export const MACHINING = [
  { id: 'mc-flat', re: /FLATNESS|平面度/i, zh: '平面度', explain: '表面相对理想平面的偏差。', why: '密封面与配合面必须平。', qc: '查平板/三坐标实测值。', src: 'GB/T 1182' },
  { id: 'mc-perp', re: /PERPENDICULARITY|垂直度/i, zh: '垂直度', explain: '相对基准的垂直偏差。', why: '装配定位。', qc: '查实测。', src: 'GB/T 1182' },
  { id: 'mc-par', re: /PARALLELISM|平行度/i, zh: '平行度', explain: '相对基准的平行偏差。', qc: '—', why: '—', src: 'GB/T 1182' },
  { id: 'mc-conc', re: /CONCENTRICITY|同轴度/i, zh: '同轴度', explain: '轴线重合程度。', why: '回转件。', qc: '—', src: 'GB/T 1182' },
  { id: 'mc-thru', re: /\bTHRU\b|通孔/i, zh: '通孔（贯穿）', explain: '孔打穿整个零件。', why: '与盲孔区分。', qc: '查深度是否贯穿。', src: '—' },
  { id: 'mc-cbore', re: /CBORE|锪平|沉孔/i, zh: '沉孔（柱形沉头）', explain: '孔口扩出圆柱形台阶，让螺栓头埋进去。', why: '表面平整、防干涉。', qc: '查沉孔直径与深度。', src: '—' },
  { id: 'mc-csink', re: /CSINK|锪锥|锥形沉孔/i, zh: '锥形沉孔', explain: '孔口扩成锥面，配沉头螺钉。', why: '—', qc: '查锥角（通常 90°）与直径。', src: '—' },
  { id: 'mc-chamfer', re: /CHAMFER|倒角|C\s?\d+(\.\d)?$/i, zh: '倒角', explain: '棱边切掉一角，如 1×45°。', why: '去锐边、便于装配、防割手。', qc: '查倒角尺寸与角度。', src: '—' },
  { id: 'mc-fillet', re: /FILLET\s?R|圆角\s?R/i, zh: '圆角 R', explain: '内角做成圆弧。', why: '减小应力集中。', qc: '查半径；应力集中处不可省。', src: '—' },
  { id: 'mc-thread-depth', re: /THREAD\s?DEPTH|螺纹深度/i, zh: '螺纹深度', explain: '螺纹加工到多深。', why: '太浅拧不到底。', qc: '查有效螺纹长度。', src: '—' },
  { id: 'mc-heat', re: /HEAT\s?TREAT|热处理|QUENCH|TEMPER/i, zh: '热处理', explain: '淬火/回火/正火/退火。', why: '改变硬度与韧性。', qc: '查工艺曲线与硬度报告。', src: '—' },
  { id: 'mc-hrc', re: /HRC\s?\d+|HB\s?\d+/i, zh: '硬度值 HRC/HB', explain: '洛氏/布氏硬度。', why: '—', qc: '查实测点与换算。', src: '—' },
  { id: 'mc-plate', re: /ANODIZE|阳极氧化|ZN\s?PLATE|镀锌|PASSIVATE|钝化/i, zh: '表面处理', explain: '阳极氧化/镀锌/钝化。', why: '防腐蚀。', qc: '查膜厚与外观。', src: '—' },
  { id: 'mc-deburr', re: /DEBURR|去毛刺/i, zh: '去毛刺', explain: '清除加工毛刺。', why: '防割伤、防装配干涉。', qc: '手感/目视检查。', src: '—' },
  { id: 'mc-matl', re: /MATL|MATERIAL\s?[:：]|S45C|SUS\s?4\d\d/i, zh: '材料标注', explain: 'MATL 后是材料牌号（如 S45C 中碳钢）。', why: '—', qc: '查材质证书。', src: '—' },
  { id: 'mc-spline', re: /SPLINE|花键/i, zh: '花键', explain: '轴上的多齿连接。', why: '传扭矩且可滑动。', qc: '查齿数、模数、配合。', src: '—' }
];

export const PID_EQUIP = [
  { id: 'pe-vessel', re: /\bV-?\d{2,4}\b|VESSEL|容器|罐\b/i, zh: '容器/罐 V-xxx', explain: 'V 开头是容器位号。', why: '设备位号统一编码，便于全厂对照。', qc: '位号与设备台账、铭牌三者一致。', src: '—' },
  { id: 'pe-pump', re: /\bP-?\d{2,4}\b|PUMP|泵\b/i, zh: '泵 P-xxx', explain: 'P 开头是泵位号。', why: '—', qc: '查流量扬程、转向、联轴器对中。', src: '—' },
  { id: 'pe-exch', re: /\bE-?\d{2,4}\b|EXCHANGER|换热器/i, zh: '换热器 E-xxx', explain: 'E 开头是换热器位号。', why: '—', qc: '查管程壳程压力等级、试压记录。', src: '—' },
  { id: 'pe-comp', re: /\bK-?\d{2,4}\b|COMPRESSOR|压缩机/i, zh: '压缩机 K-xxx', explain: 'K 开头是压缩机位号。', why: '—', qc: '查喘振保护、润滑油系统。', src: '—' },
  { id: 'pe-filter', re: /FILTER|STRAINER|过滤器|滤网/i, zh: '过滤器/滤网', explain: '拦截杂质。', why: '保护下游设备。', qc: '查滤网目数与安装方向（进出口不能反）。', src: '—' },
  { id: 'pe-sep', re: /SEPARATOR|分离器/i, zh: '分离器', explain: '气液分离。', why: '—', qc: '查液位控制与排污。', src: '—' },
  { id: 'pe-flare', re: /FLARE|火炬/i, zh: '火炬系统', explain: '安全泄放燃烧。', why: '—', qc: '查阻火器与水封。', src: '—' },
  { id: 'pe-util', re: /UTILITY|公用工程|CW\s?(SUPPLY|RETURN)|冷却水|LP\s?STEAM|HP\s?STEAM|N2|FUEL\s?GAS/i, zh: '公用工程介质', explain: '冷却水/蒸汽/氮气/燃料气等。', why: '—', qc: '查介质代号与管道等级对应。', src: '—' },
  { id: 'pe-dcs', re: /DCS|PLC|ESD|SIS|联锁|INTERLOCK/i, zh: '控制系统/联锁', explain: 'DCS 集散控制、ESD 紧急停车、SIS 安全仪表。', why: '—', qc: '查联锁逻辑与旁路管理。', src: '—' },
  { id: 'pe-sdv', re: /SDV|BDV|XV-?\d+/i, zh: '开关阀 SDV/BDV/XV', explain: 'SDV 关断阀、BDV 泄放阀、XV 切断阀。', why: '安全切断。', qc: '查失效位置（FO/FC/FL）与动作时间。', src: '—' }
];

export const PIPE_ISO = [
  { id: 'is-slope', re: /SLOPE|坡度|1\s?:\s?\d{2}/i, zh: '坡度', explain: '管道倾斜比例，如 1:100。', why: '保证排空或排气。', qc: '查坡向与坡度值，反坡会积液。', src: '—' },
  { id: 'is-low', re: /LOW\s?POINT|低点/i, zh: '低点（排液）', explain: '管道最低处，设排液口。', why: '停工时排空。', qc: '查排液阀与盲板。', src: '—' },
  { id: 'is-high', re: /HIGH\s?POINT|高点/i, zh: '高点（排气）', explain: '最高处设放空。', why: '防气阻。', qc: '查放空阀位置。', src: '—' },
  { id: 'is-drain', re: /DRAIN|排液|放净/i, zh: '排液口', explain: '低点排液。', qc: '查是否有盲板/丝堵。', why: '—', src: '—' },
  { id: 'is-vent', re: /\bVENT\b|放空|排气/i, zh: '放空口', explain: '高点排气。', qc: '查是否畅通。', why: '—', src: '—' },
  { id: 'is-trap', re: /TRAP|疏水阀/i, zh: '疏水阀', explain: '自动排出凝结水、阻住蒸汽。', why: '蒸汽系统必需。', qc: '查型式与安装方向。', src: '—' },
  { id: 'is-flex', re: /FLEX|膨胀节|软管/i, zh: '膨胀节/软管', explain: '吸收热胀与振动。', why: '防管道应力过大。', qc: '查安装方向与预拉伸。', src: '—' },
  { id: 'is-shoe', re: /SHOE|管托|管架/i, zh: '管托/管架', explain: '管道支撑件。', why: '承重与导向。', qc: '查型式（滑动/固定/导向）与间距。', src: '—' },
  { id: 'is-anchor', re: /ANCHOR|固定点|锚固/i, zh: '固定支架（锚固点）', explain: '完全约束位移的点。', why: '分配热胀位移。', qc: '查位置与结构强度。', src: '—' },
  { id: 'is-guide', re: /GUIDE|导向/i, zh: '导向支架', explain: '只允许轴向位移。', why: '防侧向失稳。', qc: '查间隙与方向。', src: '—' },
  { id: 'is-bw', re: /\bBW\b|对焊/i, zh: 'BW 对焊连接', explain: 'Butt Weld，坡口对焊。', why: '强度高、密封好。', qc: '查坡口与探伤比例。', src: '—' },
  { id: 'is-sw', re: /\bSW\b|承插焊/i, zh: 'SW 承插焊', explain: 'Socket Weld，管插入管件焊接。', why: '小口径方便。', qc: '查插入深度与间隙（留膨胀缝）。', src: '—' },
  { id: 'is-thr', re: /\bTHR\b|螺纹连接|SCREWED/i, zh: '螺纹连接', explain: '丝扣连接。', why: '小口径、低压。', qc: '查生料带/密封胶与拧入深度。', src: '—' },
  { id: 'is-weldno', re: /WELD\s?NO|焊口号|焊口编号/i, zh: '焊口编号', explain: '每个焊口一个号，用于探伤与追溯。', why: '大批焊口必须编号管理。', qc: '编号与台账、探伤报告三者对应。', src: '—' },
  { id: 'is-iso', re: /ISO\s?DWG|单线图|轴测图/i, zh: '管系单线图（轴测）', explain: '一根管的三维走向画在一张图上。', why: '现场预制与安装的主要依据。', qc: '按管线号逐根核对，注意阀件方向与标高。', src: '—' }
];

export const GDT_GENERAL = [
  { id: 'gd-all', re: /GD&T|形位公差|GEOMETRIC\s?TOLERANCE/i, zh: 'GD&T 形位公差', explain: '几何尺寸与公差的统称：形状公差（平面度/圆度/直线度）+ 位置公差（垂直度/平行度/位置度/跳动）。', why: '控制零件的几何误差，光有尺寸公差不够。', qc: '逐个查公差框：符号+数值+基准，三项缺一不可。', src: 'GB/T 1182' }
];

export const KB_EXT2 = [...WPS_PARAMS, ...MACHINING, ...PID_EQUIP, ...PIPE_ISO, ...GDT_GENERAL];
