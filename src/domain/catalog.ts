import { useEffect, useSyncExternalStore } from 'react';
import { fetchBackendCatalogAssets, type RemoteCatalogAssetDto } from '../api/catalogClient';
import type { NodeKind } from '../data/topology';

export type StudioCategoryId =
  | 'gas-transport'
  | 'gas-meter'
  | 'zenner-meters'
  | 'manufacturing'
  | 'alarm-safety'
  | 'water'
  | 'energy'
  | 'pipe-infra';

export type CatalogKind =
  | NodeKind
  | 'PIPE'
  | 'PIPE_ELBOW'
  | 'FLANGE'
  | 'INSTR'
  | 'TANK'
  | 'TEXT'
  | 'PCS'
  | 'TRANSFORMER'
  | 'BESS'
  | 'DIST_ROOM'
  | 'TURBOJET'
  | 'HENG_GUANG_SKID'
  // 燃气表、燃气表制作工艺、报警监控、水务、基建扩展
  | 'METER_MEMBRANE'
  | 'METER_ROOTS'
  | 'CALIBRATION_RIG'
  | 'CONVEYOR_LINE'
  | 'LEAK_TEST_BENCH'
  | 'ROBOT_STATION'
  | 'LASER_MARKER'
  | 'GAS_DETECTOR'
  | 'ALARM_TOWER'
  | 'EXPLOSION_PANEL'
  | 'WATER_PUMP'
  | 'DOSING_TANK'
  | 'MAG_METER'
  | 'HEAT_EXCHANGER'
  | 'SIGHT_GLASS'
  | 'BASE_PAD'
  | 'FLOOR_SLAB'
  | 'PLATFORM_RAIL'
  | 'ZENNER_SMART_378'
  | 'ZENNER_ULTRASONIC_379'
  | 'ZENNER_COMM_VALVE_207'
  | 'ZENNER_DETECTOR_610'
  | 'ZENNER_BASE_WIDE_197'
  | 'ZENNER_BASE_COMPACT_198'
  | 'ZENNER_BASE_TEMP_199'
  | 'ZENNER_BASE_ALU_243'
  | 'ZENNER_SMART_NBIOT_233'
  | 'ZENNER_SMART_IGSM_203'
  | 'ZENNER_SMART_UPGRADE_256'
  | 'ZENNER_SMART_GPRS_202'
  | 'ZENNER_SMART_LORA_204'
  | 'ZENNER_SMART_IC_205'
  | 'ZENNER_ULTRA_COMM_380'
  | 'ZENNER_COMM_IOT_206'
  | 'ZENNER_COMM_WIDE_208'
  | 'ZENNER_PIPE_PVC_686'
  | 'ZENNER_PIPE_PE_685'
  | 'ZENNER_PIPE_COIL_684'
  | 'ZENNER_PIPE_HD_683';

export type PortSpec = {
  id: string;
  localPos: [number, number, number];
  normal: [number, number, number];
};

export type StudioCatalogItem = {
  kind: CatalogKind;
  category: StudioCategoryId;
  labelZh: string;
  description: string;
  tagPrefix: string;
  defaultSection: string;
  defaultColor: string;
  placeY: number;
  accentBg: string;
  glyph: string;
  glbUrl?: string | null;
  sortOrder?: number;
  isBuiltin?: boolean;
  enabled?: boolean;
  ports?: PortSpec[];
};

export const STUDIO_CATEGORIES: readonly { id: StudioCategoryId; labelZh: string }[] = [
  { id: 'gas-transport', labelZh: '燃气输配' },
  { id: 'gas-meter', labelZh: '燃气表与标定' },
  { id: 'zenner-meters', labelZh: '真兰燃气表' },
  { id: 'manufacturing', labelZh: '燃气表工艺线' },
  { id: 'alarm-safety', labelZh: '报警监控' },
  { id: 'water', labelZh: '水务工艺' },
  { id: 'energy', labelZh: '能源与特种' },
  { id: 'pipe-infra', labelZh: '管件与基建' },
];

export const STUDIO_CATALOG: readonly StudioCatalogItem[] = [
  // 1. 燃气输配与调压
  {
    kind: 'HENG_GUANG_SKID',
    category: 'gas-transport',
    labelZh: '调压计量撬',
    description: '双路燃气过滤调压计量整装撬块',
    tagPrefix: 'SKID',
    defaultSection: '调压计量区',
    defaultColor: '#38bdf8',
    placeY: 0,
    accentBg: '#0284c7',
    glyph: '撬',
  },
  {
    kind: 'FS',
    category: 'gas-transport',
    labelZh: '旋风分离过滤器',
    description: '立式燃气除尘除液分离过滤器',
    tagPrefix: 'FS',
    defaultSection: '过滤分离区',
    defaultColor: '#94a3b8',
    placeY: 0.35,
    accentBg: '#475569',
    glyph: 'FS',
    ports: [
      { id: 'in', localPos: [-0.32, 0.05, 0], normal: [-1, 0, 0] },
      { id: 'out', localPos: [0.32, 0.05, 0], normal: [1, 0, 0] },
    ],
  },
  {
    kind: 'TANK',
    category: 'gas-transport',
    labelZh: '缓冲储罐',
    description: '立式稳压缓冲储气罐',
    tagPrefix: 'TK',
    defaultSection: '稳压储气区',
    defaultColor: '#64748b',
    placeY: 0,
    accentBg: '#475569',
    glyph: 'TK',
  },
  {
    kind: 'HOV',
    category: 'gas-transport',
    labelZh: '手动球阀',
    description: 'DN100 法兰式手动截断球阀',
    tagPrefix: 'HOV',
    defaultSection: '工艺管网',
    defaultColor: '#eab308',
    placeY: 0.4,
    accentBg: '#ca8a04',
    glyph: 'HV',
  },
  {
    kind: 'MOV',
    category: 'gas-transport',
    labelZh: '电动调节阀',
    description: '带智能电动执行器工艺调节阀',
    tagPrefix: 'MOV',
    defaultSection: '工艺管网',
    defaultColor: '#f59e0b',
    placeY: 0.4,
    accentBg: '#d97706',
    glyph: 'MV',
  },
  {
    kind: 'SSV',
    category: 'gas-transport',
    labelZh: '安全切断阀',
    description: '超压紧急联锁安全切断阀 (SSV)',
    tagPrefix: 'SSV',
    defaultSection: '安全保护区',
    defaultColor: '#ef4444',
    placeY: 0.4,
    accentBg: '#dc2626',
    glyph: 'SSV',
  },
  {
    kind: 'PCV',
    category: 'gas-transport',
    labelZh: '先导调压阀',
    description: '自力式先导膜片燃气调压器',
    tagPrefix: 'PCV',
    defaultSection: '调压区',
    defaultColor: '#22d3ee',
    placeY: 0.4,
    accentBg: '#0891b2',
    glyph: 'PCV',
  },
  {
    kind: 'PV',
    category: 'gas-transport',
    labelZh: '安全放散阀',
    description: '弹簧式超压放散安全阀',
    tagPrefix: 'PV',
    defaultSection: '安全保护区',
    defaultColor: '#f87171',
    placeY: 0.4,
    accentBg: '#b91c1c',
    glyph: 'PV',
  },

  // 2. 燃气表与标定
  {
    kind: 'METER_MEMBRANE',
    category: 'gas-meter',
    labelZh: '膜式燃气表',
    description: '工商业 G16/G25 智能膜式燃气表',
    tagPrefix: 'GM',
    defaultSection: '燃气计量区',
    defaultColor: '#cbd5e1',
    placeY: 0,
    accentBg: '#0ea5e9',
    glyph: '膜表',
  },
  {
    kind: 'METER_ROOTS',
    category: 'gas-meter',
    labelZh: '罗茨燃气表',
    description: '高精度腰轮罗茨流量计（带温压补偿）',
    tagPrefix: 'RM',
    defaultSection: '燃气计量区',
    defaultColor: '#38bdf8',
    placeY: 0,
    accentBg: '#0369a1',
    glyph: '罗茨',
  },
  {
    kind: 'UF',
    category: 'gas-meter',
    labelZh: '超声波燃气表',
    description: '双声道高精度超声波燃气流量计',
    tagPrefix: 'UF',
    defaultSection: '燃气计量区',
    defaultColor: '#0ea5e9',
    placeY: 0,
    accentBg: '#0284c7',
    glyph: 'UF',
  },
  {
    kind: 'CALIBRATION_RIG',
    category: 'gas-meter',
    labelZh: '音速喷嘴标定台',
    description: '燃气表多表位音速喷嘴自动校验装置',
    tagPrefix: 'CAL',
    defaultSection: '计量检定区',
    defaultColor: '#38bdf8',
    placeY: 0,
    accentBg: '#0369a1',
    glyph: '标定',
  },
  {
    kind: 'INSTR',
    category: 'gas-meter',
    labelZh: '温压变送器',
    description: '就地数字显示压力/温度变送仪表',
    tagPrefix: 'PT',
    defaultSection: '监测仪表',
    defaultColor: '#a78bfa',
    placeY: 0.45,
    accentBg: '#7c3aed',
    glyph: 'PI',
  },

  // 3. 燃气表制作工艺产线
  {
    kind: 'CONVEYOR_LINE',
    category: 'manufacturing',
    labelZh: '滚筒装配线',
    description: '燃气表自动化装配倍速链/滚筒输送线',
    tagPrefix: 'LINE',
    defaultSection: '总装车间',
    defaultColor: '#64748b',
    placeY: 0,
    accentBg: '#334155',
    glyph: '输送',
  },
  {
    kind: 'ROBOT_STATION',
    category: 'manufacturing',
    labelZh: '自动装配机械臂',
    description: '表壳合盖与自动锁螺丝六轴工位',
    tagPrefix: 'ROB',
    defaultSection: '总装车间',
    defaultColor: '#f59e0b',
    placeY: 0,
    accentBg: '#d97706',
    glyph: '机械臂',
  },
  {
    kind: 'LEAK_TEST_BENCH',
    category: 'manufacturing',
    labelZh: '气密性检漏台',
    description: '燃气表整机差压/氦质谱气密性检测台',
    tagPrefix: 'LEAK',
    defaultSection: '质检工序',
    defaultColor: '#22d3ee',
    placeY: 0,
    accentBg: '#0891b2',
    glyph: '检漏',
  },
  {
    kind: 'LASER_MARKER',
    category: 'manufacturing',
    labelZh: '激光打标工位',
    description: '表体条码与铭牌激光打标视觉检测台',
    tagPrefix: 'LSR',
    defaultSection: '包装追溯区',
    defaultColor: '#818cf8',
    placeY: 0,
    accentBg: '#4f46e5',
    glyph: '打标',
  },

  // 4. 报警监控与安防
  {
    kind: 'GAS_DETECTOR',
    category: 'alarm-safety',
    labelZh: '可燃气体探测器',
    description: '防爆催化燃烧/激光甲烷泄漏报警探头',
    tagPrefix: 'GD',
    defaultSection: '安防监控区',
    defaultColor: '#f97316',
    placeY: 0,
    accentBg: '#ea580c',
    glyph: 'GD',
  },
  {
    kind: 'ALARM_TOWER',
    category: 'alarm-safety',
    labelZh: '声光报警灯柱',
    description: '防爆区域三色声光报警警示柱',
    tagPrefix: 'ALM',
    defaultSection: '安防监控区',
    defaultColor: '#ef4444',
    placeY: 0,
    accentBg: '#dc2626',
    glyph: '报警',
  },
  {
    kind: 'EXPLOSION_PANEL',
    category: 'alarm-safety',
    labelZh: '防爆报警控制箱',
    description: '气体报警联动紧急切断 PLC 控制箱',
    tagPrefix: 'FCP',
    defaultSection: '安防监控区',
    defaultColor: '#475569',
    placeY: 0,
    accentBg: '#334155',
    glyph: '防爆箱',
  },

  // 5. 水务工艺
  {
    kind: 'WATER_PUMP',
    category: 'water',
    labelZh: '变频离心泵组',
    description: '卧式变频恒压供水/循环离心泵撬',
    tagPrefix: 'PUMP',
    defaultSection: '水务泵房',
    defaultColor: '#0ea5e9',
    placeY: 0,
    accentBg: '#0284c7',
    glyph: '水泵',
  },
  {
    kind: 'DOSING_TANK',
    category: 'water',
    labelZh: '加药反应罐',
    description: '带顶部搅拌机与液位计的 PE/不锈钢加药罐',
    tagPrefix: 'DOS',
    defaultSection: '水处理区',
    defaultColor: '#10b981',
    placeY: 0,
    accentBg: '#059669',
    glyph: '加药',
  },
  {
    kind: 'MAG_METER',
    category: 'water',
    labelZh: '电磁流量计',
    description: '工业给排水管道衬胶电磁流量计',
    tagPrefix: 'FE',
    defaultSection: '水务管网',
    defaultColor: '#1555b0',
    placeY: 0,
    accentBg: '#1555b0',
    glyph: 'FE',
  },
  {
    kind: 'HEAT_EXCHANGER',
    category: 'water',
    labelZh: '板式换热器',
    description: '工业钴蓝框架+波纹不锈钢板片组可拆式板换',
    tagPrefix: 'HX',
    defaultSection: '换热温控区',
    defaultColor: '#1555b0',
    placeY: 0,
    accentBg: '#1555b0',
    glyph: '板换',
  },

  // 6. 能源与特种装备
  {
    kind: 'PCS',
    category: 'energy',
    labelZh: 'PCS 变流器',
    description: '户外储能双向变流器柜',
    tagPrefix: 'PCS',
    defaultSection: '能源站区',
    defaultColor: '#38bdf8',
    placeY: 0,
    accentBg: '#0284c7',
    glyph: 'PCS',
  },
  {
    kind: 'BESS',
    category: 'energy',
    labelZh: '液冷储能柜',
    description: '工业园区磷酸铁锂液冷储能电池柜',
    tagPrefix: 'BESS',
    defaultSection: '能源站区',
    defaultColor: '#64748b',
    placeY: 0,
    accentBg: '#475569',
    glyph: '储能',
  },
  {
    kind: 'TRANSFORMER',
    category: 'energy',
    labelZh: '配电变压器',
    description: '10kV 油浸式/干式电力变压器',
    tagPrefix: 'TR',
    defaultSection: '配电区',
    defaultColor: '#4ade80',
    placeY: 0,
    accentBg: '#16a34a',
    glyph: '变',
  },
  {
    kind: 'DIST_ROOM',
    category: 'energy',
    labelZh: '配电房',
    description: '预制舱式高压配电室',
    tagPrefix: 'ROOM',
    defaultSection: '配电区',
    defaultColor: '#94a3b8',
    placeY: 0,
    accentBg: '#475569',
    glyph: '配电',
  },
  {
    kind: 'TURBOJET',
    category: 'energy',
    labelZh: '涡喷透平（演示）',
    description: '支持旋转/爆炸视图/剖切的精密轴流总成',
    tagPrefix: 'TJ',
    defaultSection: '特种设备区',
    defaultColor: '#b45309',
    placeY: 0.6,
    accentBg: '#b45309',
    glyph: 'TJ',
  },

  // 7. 管件与厂区基建
  {
    kind: 'PIPE',
    category: 'pipe-infra',
    labelZh: '标准直管段',
    description: '1 米 DN100 法兰连接直管段',
    tagPrefix: 'PIPE',
    defaultSection: '管廊管网',
    defaultColor: '#eab308',
    placeY: 0.4,
    accentBg: '#ca8a04',
    glyph: '──',
  },
  {
    kind: 'PIPE_ELBOW',
    category: 'pipe-infra',
    labelZh: '90° 弯头',
    description: 'DN100 法兰 90° 转角弯管',
    tagPrefix: 'ELB',
    defaultSection: '管廊管网',
    defaultColor: '#ca8a04',
    placeY: 0.4,
    accentBg: '#a16207',
    glyph: '⌞',
  },
  {
    kind: 'FLANGE',
    category: 'pipe-infra',
    labelZh: '法兰盘组件',
    description: 'PN16 带颈对焊法兰',
    tagPrefix: 'FLG',
    defaultSection: '管廊管网',
    defaultColor: '#cbd5e1',
    placeY: 0.4,
    accentBg: '#64748b',
    glyph: '◎',
  },
  {
    kind: 'SIGHT_GLASS',
    category: 'pipe-infra',
    labelZh: '管道流动视镜',
    description: '带护杆高透玻璃观察腔与可配置动态流体芯（支持测点联动）',
    tagPrefix: 'SG',
    defaultSection: '管廊管网',
    defaultColor: '#38bdf8',
    placeY: 0,
    accentBg: '#0284c7',
    glyph: '视镜',
  },
  {
    kind: 'FLOOR_SLAB',
    category: 'pipe-infra',
    labelZh: '工业地坪组件',
    description: '可配置材质/尺寸的厂房混凝土地坪或环氧防静电地坪块',
    tagPrefix: 'FLR',
    defaultSection: '土建基建',
    defaultColor: '#374151',
    placeY: 0,
    accentBg: '#374151',
    glyph: '地坪',
  },
  {
    kind: 'BASE_PAD',
    category: 'pipe-infra',
    labelZh: '混凝土基座',
    description: '带倒角边缘、不锈钢地脚压板与螺栓的重工业设备基础台',
    tagPrefix: 'PAD',
    defaultSection: '土建基建',
    defaultColor: '#6b7280',
    placeY: 0,
    accentBg: '#4b5563',
    glyph: '基座',
  },
  {
    kind: 'PLATFORM_RAIL',
    category: 'pipe-infra',
    labelZh: '检修平台护栏',
    description: '防滑花纹钢格栅检修平台与黄漆安全栏杆',
    tagPrefix: 'PLT',
    defaultSection: '土建基建',
    defaultColor: '#eab308',
    placeY: 0,
    accentBg: '#ca8a04',
    glyph: '平台',
  },
  {
    kind: 'TEXT',
    category: 'pipe-infra',
    labelZh: '3D 工艺标牌',
    description: '重工业双柱立式双面工段铭牌（支持自定义文案）',
    tagPrefix: 'LBL',
    defaultSection: '标识系统',
    defaultColor: '#1555b0',
    placeY: 0,
    accentBg: '#1555b0',
    glyph: 'Aa',
  },
  // 8. 真兰燃气表原型设备资产
  {
    kind: 'ZENNER_SMART_378',
    category: 'zenner-meters',
    labelZh: '模块化智能膜式燃气表',
    description: '真兰 IG1.6S~IWG4S 模块化物联网膜式燃气表（2.5×展示比例，中心距130mm）',
    tagPrefix: 'ZSM',
    defaultSection: '计量表具区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#0e48b5',
    glyph: '表S',
    glbUrl: '/assets/studio/zenner-smart-378.glb',
    sortOrder: 38,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.1625, 0.565, -0.015], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.1625, 0.565, -0.015], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_ULTRASONIC_379',
    category: 'zenner-meters',
    labelZh: '民用超声波燃气表',
    description: '真兰 UGL65-NB(III) NB-IoT 全电子民用超声波燃气表（2.5×展示比例）',
    tagPrefix: 'ZUS',
    defaultSection: '计量表具区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#0284c7',
    glyph: '超声',
    glbUrl: '/assets/studio/zenner-ultrasonic-379.glb',
    sortOrder: 39,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.178, 0.33, -0.052], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.147, 0.33, -0.052], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_COMM_VALVE_207',
    category: 'zenner-meters',
    labelZh: '工商业IC卡膜式燃气表',
    description: '真兰 G25 外挂立式阀控器双体构型工商业 IC 卡膜式燃气表（1.5×展示比例）',
    tagPrefix: 'ZIC',
    defaultSection: '商业计量区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#1d4ed8',
    glyph: 'IC表',
    glbUrl: '/assets/studio/zenner-comm-valve-207.glb',
    sortOrder: 40,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.368, 0.744, -0.03], normal: [-1, 0, 0] },
      { id: 'out', localPos: [0.225, 0.656, -0.03], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_DETECTOR_610',
    category: 'zenner-meters',
    labelZh: '家用可燃气体探测器',
    description: '真兰 JT-ZL 型蓝白双色家用可燃气体报警探测器（2.5×展示比例）',
    tagPrefix: 'ZGD',
    defaultSection: '报警监控区',
    defaultColor: '#0d55d6',
    placeY: 0,
    accentBg: '#0d55d6',
    glyph: '探头',
    glbUrl: '/assets/studio/zenner-detector-610.glb',
    sortOrder: 41,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.1075, 0.1075, 0], normal: [-1, 0, 0] },
      { id: 'out', localPos: [0.1075, 0.1075, 0], normal: [1, 0, 0] },
    ],
  },
  // 8.2 真兰其余 17 款全系列设备资产
  {
    kind: 'ZENNER_BASE_WIDE_197',
    category: 'zenner-meters',
    labelZh: '宽量程膜式燃气表',
    description: '真兰 G1.6S~WG4S 宽量程钢壳膜式燃气基表（2.5×展示比例，中心距130mm）',
    tagPrefix: 'ZBW',
    defaultSection: '计量表具区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#1d4ed8',
    glyph: '基表',
    glbUrl: '/assets/studio/zenner-base-wide-197.glb',
    sortOrder: 42,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.1625, 0.57, -0.018], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.1625, 0.57, -0.018], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_BASE_COMPACT_198',
    category: 'zenner-meters',
    labelZh: 'SM紧凑钢壳燃气表',
    description: '真兰 G1.6SM/G2.5SM 紧凑矮身钢壳膜式燃气表（2.5×展示比例）',
    tagPrefix: 'ZBC',
    defaultSection: '计量表具区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#2563eb',
    glyph: 'SM',
    glbUrl: '/assets/studio/zenner-base-compact-198.glb',
    sortOrder: 43,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.1625, 0.4875, -0.018], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.1625, 0.4875, -0.018], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_BASE_TEMP_199',
    category: 'zenner-meters',
    labelZh: '机械温补膜式燃气表',
    description: '真兰 G1.6S-JT~G4S-JT 机械式温度补偿膜式燃气表（2.5×展示比例）',
    tagPrefix: 'ZBT',
    defaultSection: '计量表具区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#1e40af',
    glyph: '温补',
    glbUrl: '/assets/studio/zenner-base-temp-199.glb',
    sortOrder: 44,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.1625, 0.596, -0.018], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.1625, 0.596, -0.018], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_BASE_ALU_243',
    category: 'zenner-meters',
    labelZh: 'AM铝壳膜式燃气表',
    description: '真兰 G1.6AM/G2.5AM 压铸全铝合金双耳锯齿法兰膜式燃气表（2.5×展示比例）',
    tagPrefix: 'ZBA',
    defaultSection: '计量表具区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#0369a1',
    glyph: '铝壳',
    glbUrl: '/assets/studio/zenner-base-alu-243.glb',
    sortOrder: 45,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.1625, 0.4888, -0.018], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.1625, 0.4888, -0.018], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_SMART_NBIOT_233',
    category: 'zenner-meters',
    labelZh: 'NB-IoT物联网燃气表',
    description: '真兰 IG1.6S~IWG4S 浅灰一体化面罩+紫色触发键 NB-IoT 物联网表（2.5×）',
    tagPrefix: 'ZNB',
    defaultSection: '计量表具区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#6d28d9',
    glyph: 'NB表',
    glbUrl: '/assets/studio/zenner-nbiot-233.glb',
    sortOrder: 46,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.1625, 0.565, -0.015], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.1625, 0.565, -0.015], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_SMART_IGSM_203',
    category: 'zenner-meters',
    labelZh: 'IG物联网膜式燃气表',
    description: '真兰 IG1.6SM/AM~IG2.5SM/AM 紧凑双色前挂智能膜式燃气表（2.5×）',
    tagPrefix: 'ZIG',
    defaultSection: '计量表具区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#1d4ed8',
    glyph: 'IG',
    glbUrl: '/assets/studio/zenner-smart-203.glb',
    sortOrder: 47,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.1625, 0.4875, -0.015], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.1625, 0.4875, -0.015], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_SMART_UPGRADE_256',
    category: 'zenner-meters',
    labelZh: '外挂物联网升级燃气表',
    description: '真兰基表升级 ZR-AMR-N01 右侧外挂立式天线物联网模组（2.5×）',
    tagPrefix: 'ZUP',
    defaultSection: '计量表具区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#0284c7',
    glyph: '天线',
    glbUrl: '/assets/studio/zenner-upgrade-256.glb',
    sortOrder: 48,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.1625, 0.565, -0.018], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.1625, 0.565, -0.018], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_SMART_GPRS_202',
    category: 'zenner-meters',
    labelZh: 'GPRS物联网燃气表',
    description: '真兰 IG1.6S-GI~IWG2.5S-GI 蓝白面罩+绿色按键 GPRS 物联网表（2.5×）',
    tagPrefix: 'ZGP',
    defaultSection: '计量表具区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#15803d',
    glyph: 'GPRS',
    glbUrl: '/assets/studio/zenner-gprs-202.glb',
    sortOrder: 49,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.1625, 0.565, -0.015], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.1625, 0.565, -0.015], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_SMART_LORA_204',
    category: 'zenner-meters',
    labelZh: 'LoRa无线远传燃气表',
    description: '真兰 LoRaWAN/扩频 蓝黄撞色翻盖无线远传燃气表（2.5×）',
    tagPrefix: 'ZLR',
    defaultSection: '计量表具区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#ca8a04',
    glyph: 'LoRa',
    glbUrl: '/assets/studio/zenner-lora-204.glb',
    sortOrder: 50,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.1625, 0.565, -0.015], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.1625, 0.565, -0.015], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_SMART_IC_205',
    category: 'zenner-meters',
    labelZh: '民用IC(CPU)卡燃气表',
    description: '真兰 IG1.6~IWG2.5S 前挂插卡槽式民用 IC/CPU 卡智能燃气表（2.5×）',
    tagPrefix: 'ZCP',
    defaultSection: '计量表具区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#1d4ed8',
    glyph: 'CPU卡',
    glbUrl: '/assets/studio/zenner-ic-205.glb',
    sortOrder: 51,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.1625, 0.565, -0.015], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.1625, 0.565, -0.015], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_ULTRA_COMM_380',
    category: 'zenner-meters',
    labelZh: '工商业超声波燃气表',
    description: '真兰 UG6S~UG40S 跑道双电池门+黄铜大管嘴测压口工商业超声波表（1.5×）',
    tagPrefix: 'ZUC',
    defaultSection: '商业计量区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#0369a1',
    glyph: '工超',
    glbUrl: '/assets/studio/zenner-ultra-comm-380.glb',
    sortOrder: 52,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.165, 0.369, -0.024], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.165, 0.369, -0.024], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_COMM_IOT_206',
    category: 'zenner-meters',
    labelZh: '工商业物联网燃气表',
    description: '真兰 IG6SM~IWG25S(II) 宽大钢柜+前挂智能控制模块工商业表（1.5×）',
    tagPrefix: 'ZCI',
    defaultSection: '商业计量区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#1e40af',
    glyph: '工智',
    glbUrl: '/assets/studio/zenner-comm-iot-206.glb',
    sortOrder: 53,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.21, 0.564, -0.03], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.21, 0.564, -0.03], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_COMM_WIDE_208',
    category: 'zenner-meters',
    labelZh: '宽量程工商业基表',
    description: '真兰 WG6SM~WG25S(II) 超宽钢壳工商业宽量程机械基表（1.5×）',
    tagPrefix: 'ZCW',
    defaultSection: '商业计量区',
    defaultColor: '#3472c4',
    placeY: 0,
    accentBg: '#1d4ed8',
    glyph: '工基',
    glbUrl: '/assets/studio/zenner-comm-wide-208.glb',
    sortOrder: 54,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.251, 0.6555, -0.03], normal: [0, 1, 0] },
      { id: 'out', localPos: [0.251, 0.6555, -0.03], normal: [0, 1, 0] },
    ],
  },
  {
    kind: 'ZENNER_PIPE_PVC_686',
    category: 'zenner-meters',
    labelZh: 'PVC阻燃波纹软管',
    description: '真兰 DN10/DN13 黄皮丝印 CJ/T 197 不锈钢波纹连接软管（PVC阻燃）',
    tagPrefix: 'ZPV',
    defaultSection: '管廊管网',
    defaultColor: '#f8ca15',
    placeY: 0,
    accentBg: '#ca8a04',
    glyph: 'PVC管',
    glbUrl: '/assets/studio/zenner-pipe-pvc-686.glb',
    sortOrder: 55,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.36, 0.044, 0], normal: [-1, 0, 0] },
      { id: 'out', localPos: [0.36, 0.044, 0], normal: [1, 0, 0] },
    ],
  },
  {
    kind: 'ZENNER_PIPE_PE_685',
    category: 'zenner-meters',
    labelZh: 'PE阻燃剥皮波纹管',
    description: '真兰 PE 阻燃护套剥露亮不锈钢环波纹连接软管组件',
    tagPrefix: 'ZPE',
    defaultSection: '管廊管网',
    defaultColor: '#f8ca15',
    placeY: 0,
    accentBg: '#eab308',
    glyph: 'PE管',
    glbUrl: '/assets/studio/zenner-pipe-pe-685.glb',
    sortOrder: 56,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.36, 0.044, 0], normal: [-1, 0, 0] },
      { id: 'out', localPos: [0.36, 0.044, 0], normal: [1, 0, 0] },
    ],
  },
  {
    kind: 'ZENNER_PIPE_COIL_684',
    category: 'zenner-meters',
    labelZh: '输送用不锈钢波纹盘管',
    description: '真兰 RSB-10~DN32 橙黄阻燃大盘卷工程输气波纹管（含白捆扎带）',
    tagPrefix: 'ZCL',
    defaultSection: '管廊管网',
    defaultColor: '#f59e0b',
    placeY: 0,
    accentBg: '#d97706',
    glyph: '盘管',
    glbUrl: '/assets/studio/zenner-pipe-coil-684.glb',
    sortOrder: 57,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.34, 0.145, 0.04], normal: [-1, 0, 0] },
      { id: 'out', localPos: [0.34, 0.145, -0.04], normal: [1, 0, 0] },
    ],
  },
  {
    kind: 'ZENNER_PIPE_HD_683',
    category: 'zenner-meters',
    labelZh: '高密度压缩波纹管组件',
    description: '真兰高密度细密波纹软管+双级六角螺母+黑色丁腈橡胶密封垫片',
    tagPrefix: 'ZHD',
    defaultSection: '管廊管网',
    defaultColor: '#f8ca15',
    placeY: 0,
    accentBg: '#ca8a04',
    glyph: '密波',
    glbUrl: '/assets/studio/zenner-pipe-hd-683.glb',
    sortOrder: 58,
    isBuiltin: true,
    enabled: true,
    ports: [
      { id: 'in', localPos: [-0.36, 0.044, 0], normal: [-1, 0, 0] },
      { id: 'out', localPos: [0.36, 0.044, 0], normal: [1, 0, 0] },
    ],
  },
] as const;

let activeCatalogItems: readonly StudioCatalogItem[] = STUDIO_CATALOG;
let catalogGlbUrlMap = new Map<string, string | null>();
let catalogHydrated = false;
let catalogHydratePromise: Promise<readonly StudioCatalogItem[]> | null = null;
const catalogListeners = new Set<() => void>();

function notifyCatalogListeners() {
  for (const fn of Array.from(catalogListeners)) {
    fn();
  }
}

export function subscribeCatalog(fn: () => void): () => void {
  catalogListeners.add(fn);
  return () => {
    catalogListeners.delete(fn);
  };
}

export function getActiveCatalogItems(): readonly StudioCatalogItem[] {
  return activeCatalogItems;
}

export function isCatalogHydrated(): boolean {
  return catalogHydrated;
}

export function getCatalogGlbUrl(kind: string): string | null | undefined {
  return catalogGlbUrlMap.get(kind);
}

function mapRemoteCatalogItem(dto: RemoteCatalogAssetDto): StudioCatalogItem {
  const builtin = STUDIO_CATALOG.find((item) => item.kind === dto.kind);
  return {
    kind: dto.kind as CatalogKind,
    category: dto.category as StudioCategoryId,
    labelZh: dto.labelZh || builtin?.labelZh || dto.kind,
    description: dto.description ?? builtin?.description ?? '',
    tagPrefix: dto.tagPrefix || builtin?.tagPrefix || 'EQ',
    defaultSection: dto.defaultSection || builtin?.defaultSection || '工艺设备区',
    defaultColor: dto.defaultColor || builtin?.defaultColor || '#38bdf8',
    placeY: typeof dto.placeY === 'number' ? dto.placeY : (builtin?.placeY ?? 0),
    accentBg: dto.accentBg || builtin?.accentBg || '#0284c7',
    glyph: dto.glyph || builtin?.glyph || dto.tagPrefix || 'EQ',
    glbUrl: dto.glbUrl ?? null,
    sortOrder: dto.sortOrder,
    isBuiltin: dto.isBuiltin,
    enabled: dto.enabled,
    ports: builtin?.ports,
  };
}

export async function hydrateCatalogFromBackend(
  force = false,
): Promise<readonly StudioCatalogItem[]> {
  if (!force && catalogHydrated) return activeCatalogItems;
  if (!force && catalogHydratePromise) return catalogHydratePromise;

  catalogHydratePromise = (async () => {
    try {
      const remoteList = await fetchBackendCatalogAssets();
      if (remoteList.length > 0) {
        const mapped = remoteList.map(mapRemoteCatalogItem);
        const nextUrlMap = new Map<string, string | null>();
        for (const item of mapped) {
          nextUrlMap.set(item.kind, item.glbUrl ?? null);
        }
        activeCatalogItems = mapped;
        catalogGlbUrlMap = nextUrlMap;
        catalogHydrated = true;
        notifyCatalogListeners();
      }
      return activeCatalogItems;
    } catch {
      return activeCatalogItems;
    } finally {
      catalogHydratePromise = null;
    }
  })();

  return catalogHydratePromise;
}

export function useCatalogItems(): {
  items: readonly StudioCatalogItem[];
  hydrated: boolean;
  refreshCatalog: () => Promise<readonly StudioCatalogItem[]>;
} {
  const items = useSyncExternalStore(subscribeCatalog, getActiveCatalogItems, () => STUDIO_CATALOG);
  const hydrated = useSyncExternalStore(subscribeCatalog, isCatalogHydrated, () => false);

  useEffect(() => {
    void hydrateCatalogFromBackend();
  }, []);

  return {
    items,
    hydrated,
    refreshCatalog: () => hydrateCatalogFromBackend(true),
  };
}

export function getCatalogItem(kind: string): StudioCatalogItem | undefined {
  return (
    activeCatalogItems.find((item) => item.kind === kind) ??
    STUDIO_CATALOG.find((item) => item.kind === kind)
  );
}
