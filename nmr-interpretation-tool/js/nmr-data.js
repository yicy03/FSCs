/**
 * nmr-data.js
 * Curated datasets, constants, chemical shift tables, presets, and exercises
 * faithfully grounded in:
 *   R. V. Hosur & V. M. R. Kakita, "A Graduate Course in NMR Spectroscopy"
 *   (Springer, 2022, ISBN 978-3-030-88769-8)
 */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});

  // Table 1.1: Nuclear spin and related data on chosen nuclei (p. 3 / PDF p. 13)
  NMR.NUCLEI = {
    '1H':  { symbol: '¹H',  spin: 0.5, abundance: '~100%',  gamma: 267.522e6, freqAt11_74T: 500.000, ref: 'TMS (0.0 ppm)', shiftMin: 0, shiftMax: 12 },
    '13C': { symbol: '¹³C', spin: 0.5, abundance: '1.1%',   gamma: 67.283e6,  freqAt11_74T: 125.725, ref: 'TMS (0.0 ppm)', shiftMin: 0, shiftMax: 240 },
    '15N': { symbol: '¹⁵N', spin: 0.5, abundance: '0.37%',  gamma: -27.126e6, freqAt11_74T: 50.684,  ref: 'liq. NH₃ (0.0 ppm)', shiftMin: 0, shiftMax: 900 },
    '19F': { symbol: '¹⁹F', spin: 0.5, abundance: '~100%',  gamma: 251.815e6, freqAt11_74T: 470.470, ref: 'CFCl₃ (0.0 ppm)', shiftMin: -200, shiftMax: 100 },
    '31P': { symbol: '³¹P', spin: 0.5, abundance: '~100%',  gamma: 108.394e6, freqAt11_74T: 202.606, ref: '85% H₃PO₄ (0.0 ppm)', shiftMin: -50, shiftMax: 200 },
    '2H':  { symbol: '²H',  spin: 1.0, abundance: '0.015%', gamma: 41.066e6,  freqAt11_74T: 76.753,  ref: 'TMS-d₁₂ (0.0 ppm)', shiftMin: 0, shiftMax: 12 },
    '14N': { symbol: '¹⁴N', spin: 1.0, abundance: '99.6%',  gamma: 19.338e6,  freqAt11_74T: 36.132,  ref: 'liq. NH₃ (0.0 ppm)', shiftMin: 0, shiftMax: 900 }
  };

  // Table 2.1: δ values of reference compounds (p. 46 / PDF p. 56)
  NMR.REFERENCES = [
    { nucleus: '1H',  name: 'TMS (四甲基硅烷)', shift: 0.0,  solvent: '非极性有机溶剂 (CDCl₃等)' },
    { nucleus: '1H',  name: 'TSP (三甲基硅基丙酸钠)', shift: 0.0, solvent: '水溶液 (D₂O)' },
    { nucleus: '1H',  name: 'DSS (4,4-二甲基-4-硅戊烷磺酸钠)', shift: 0.0, solvent: '水溶液 / 生物样品' },
    { nucleus: '1H',  name: 'Acetonitrile (乙腈)', shift: 2.0, solvent: '常用二级内标' },
    { nucleus: '1H',  name: 'Dioxane (二氧六环)', shift: 3.64, solvent: '水溶液常用内标' },
    { nucleus: '1H',  name: 't-Butanol (叔丁醇)', shift: 1.27, solvent: '水溶液二级内标' },
    { nucleus: '1H',  name: 'Tetramethylammonium chloride', shift: 3.10, solvent: '水溶液二级内标' },
    { nucleus: '13C', name: 'TMS / TSP / DSS', shift: 0.0, solvent: '标准 0 ppm 参比' },
    { nucleus: '15N', name: 'Ammonium chloride / Liquid NH₃', shift: 0.0, solvent: '标准 0 ppm 参比' },
    { nucleus: '31P', name: '85% Phosphoric acid (H₃PO₄)', shift: 0.0, solvent: '外标毛细管参比' }
  ];

  // Table 2.2 (1H), Table 2.3 (13C), Table 2.4 (15N) exact chemical shift ranges (pp. 50-51)
  NMR.SHIFT_RANGES = {
    '1H': [
      { id: 'h-sat',   label: '饱和烷烃 (Saturated R-CH)',         min: 0.5, max: 2.1,  color: '#0ea5e9', row: 0, desc: '典型甲基 R-CH₃ (0.8–1.0), 亚甲基 R₂CH₂ (1.2–1.4), 次甲基 R₃CH (1.4–1.7)' },
      { id: 'h-allyl', label: '烯丙位 / α-羰基 (Allylic / α-C=O)', min: 1.7, max: 2.8,  color: '#14b8a6', row: 1, desc: '与双键、芳环或羰基相邻的饱和 C-H 质子' },
      { id: 'h-elec',  label: '接电负性基团 (Saturated + EWG)',    min: 2.4, max: 4.4,  color: '#6366f1', row: 0, desc: 'O-CH, N-CH, X-CH (卤素/羟基/醚/酯氧相连的碳上氢)' },
      { id: 'h-alc',   label: '醇羟基 (Alcoholic -OH)',            min: 1.0, max: 5.5,  color: '#06b6d4', row: 2, desc: '化学位移高度依赖氢键、浓度、温度与溶剂，常发生化学交换 (Sec. 2.5.2)' },
      { id: 'h-vinyl', label: '烯烃质子 (Vinylic C=C-H)',          min: 4.5, max: 6.4,  color: '#10b981', row: 1, desc: 'sp² 杂化碳上氢，受磁各向异性去屏蔽影响' },
      { id: 'h-arom',  label: '芳香质子 (Aromatic Ar-H)',          min: 6.1, max: 8.6,  color: '#f59e0b', row: 0, desc: '苯环 π 电子环电流效应 (Eq. 2.6, Fig. 2.4) 导致显著低场位移' },
      { id: 'h-amide', label: '酰胺质子 (Amide -CONH-)',           min: 5.5, max: 10.3, color: '#8b5cf6', row: 2, desc: '受氢键和 C-N 部分双键性质影响，在蛋白 3D NMR (HNCA/HNN) 中为核心检测核' },
      { id: 'h-ald',   label: '醛基质子 (Aldehyde -CHO)',          min: 8.8, max: 10.3, color: '#ec4899', row: 1, desc: '羰基强诱导与各向异性去屏蔽效应' },
      { id: 'h-acid',  label: '羧酸质子 (Acidic -COOH)',           min: 10.5, max: 12.1, color: '#ef4444', row: 0, desc: '强氢键与强去屏蔽，常出现于极低场且峰形展宽' }
    ],
    '13C': [
      { id: 'c-ch3',   label: '伯碳 R-CH₃',                        min: 8,   max: 32,   color: '#0ea5e9', row: 0, desc: 'DEPT-135 朝上 (+)，DEPT-90 消失' },
      { id: 'c-ch2',   label: '仲碳 R-CH₂-R',                      min: 20,  max: 55,   color: '#14b8a6', row: 1, desc: 'DEPT-135 朝下 (-)，DEPT-90 消失' },
      { id: 'c-ch',    label: '叔碳 R₃-CH',                        min: 25,  max: 63,   color: '#06b6d4', row: 2, desc: 'DEPT-135 朝上 (+)，DEPT-90 朝上 (+)' },
      { id: 'c-ewg',   label: '接电负性基团饱和碳 (C-O/N/X)',       min: 30,  max: 80,   color: '#6366f1', row: 0, desc: '醇、醚、胺、卤代烷中与杂原子相连的 sp³ 碳' },
      { id: 'c-alkyne',label: '炔碳 (Alkyne C≡C)',                  min: 68,  max: 93,   color: '#8b5cf6', row: 1, desc: 'sp 杂化碳，受三键圆柱状 π 电子环电流屏蔽' },
      { id: 'c-alkene',label: '烯碳 (Alkene C=C)',                  min: 100, max: 152,  color: '#10b981', row: 0, desc: 'sp² 烯烃碳' },
      { id: 'c-arom',  label: '芳碳 (Aromatic)',                    min: 120, max: 180,  color: '#f59e0b', row: 1, desc: '芳香环碳，杂芳环可达 160+ ppm' },
      { id: 'c-acid',  label: '羧酸/酯/酰胺羰基 (Acidic C=O)',       min: 164, max: 188,  color: '#ef4444', row: 0, desc: '季碳，在 DEPT 谱中消失' },
      { id: 'c-ald',   label: '醛/酮羰基 (Aldehyde / Ketone C=O)',  min: 188, max: 222,  color: '#ec4899', row: 1, desc: '醛碳 (190–205 ppm, CH 在 DEPT 可见)，酮碳 (200–220 ppm, 季碳)' }
    ],
    '15N': [
      { id: 'n-amine', label: '脂肪胺 (Amines)',                    min: 0,   max: 105,  color: '#0ea5e9', row: 0, desc: '以液氨 (0 ppm) 为参比' },
      { id: 'n-urea',  label: '脲类 (Ureas)',                       min: 45,  max: 140,  color: '#14b8a6', row: 1, desc: '脲及氨基甲酸酯氮' },
      { id: 'n-amide', label: '酰胺/肽键骨架 (Amides)',              min: 90,  max: 175,  color: '#6366f1', row: 2, desc: '蛋白质主链 ¹⁵N (典型 105–135 ppm，甘氨酸偏高场 ~108 ppm)' },
      { id: 'n-het',   label: '多杂芳环 (Polyheteroaromatic)',       min: 255, max: 550,  color: '#f59e0b', row: 2, desc: '吡啶、嘧啶、嘌呤等 sp² 杂环氮' },
      { id: 'n-nitroso', label: '亚硝基 (Nitroso -N=O)',            min: 550, max: 895,  color: '#ef4444', row: 1, desc: '显著顺磁去屏蔽效应 (σ_p 主导, Sec. 2.2)' }
    ]
  };

  // Table 2.5 + common coupling constant reference
  NMR.COUPLING_TABLE = [
    { pair: '²J (¹H–¹H 同碳偕偶)',   range: '5 – 20 Hz (常为负值)', note: '教材 Table 2.5 & Fig. 2.8: 二键耦合通常 J < 0' },
    { pair: '³J (¹H–¹H 邻碳偶合)',   range: '0 – 18 Hz (正值)',     note: '遵循 Karplus 关系及构象平均 J_avg = p_A J_A + p_B J_B (Eq. 2.79)' },
    { pair: '³J (烯烃顺式 cis)',     range: '6 – 12 Hz',            note: '用于鉴别顺反异构 (如氯乙烯/巴豆醛)' },
    { pair: '³J (烯烃反式 trans)',   range: '12 – 18 Hz',           note: '反式双键大偶合常数' },
    { pair: '¹J (¹H–¹³C 单键)',      range: '100 – 250 Hz (正值)',  note: 'Table 2.5; sp³ ~125 Hz, sp² ~160 Hz, sp ~250 Hz (随 s 成分增大)' },
    { pair: '¹J (¹H–¹⁵N 单键)',      range: '80 – 100 Hz',          note: 'Table 2.5; 蛋白主链酰胺 ~92 Hz (负 γ 导致 ¹J_NH ≈ -92 Hz)' },
    { pair: '¹J (¹H–³¹P 单键)',      range: '数百 Hz (200–700 Hz)', note: 'Table 2.5' },
    { pair: 'ⁿJ (长程 ¹H–¹³C HMBC)', range: '1 – 15 Hz (典型 7–8 Hz)', note: 'Sec. 6.6.3.2, Fig. 6.42: HMBC 延迟 τ = 1/(2J_long)' },
    { pair: '蛋白主链 ¹J(N–Cα) / ²J(N–Cα)', range: '11 Hz / 7 Hz',  note: 'Sec. 6.7, Fig. 6.50: CT-HNCA 与 HNN/HN(C)N 序列指认核心参数' }
  ];

  // 1D Spectrum Presets (directly from the book's figures and exercises)
  NMR.PRESETS_1D = [
    {
      id: 'ethanol-pure',
      name: '乙醇 (Ethanol) — 纯样慢交换 (Fig. 2.5 / 2.21)',
      nucleus: '1H',
      freqMHz: 400,
      source: 'Ch. 2.3 Fig. 2.5 & Ch. 2.5.2 Fig. 2.21',
      formula: 'CH₃–CH₂–OH',
      notes: '纯无水乙醇中 -OH 交换缓慢，-OH 裂分为三重峰 (t, J=5.2 Hz)，-CH₂- 同时与 CH₃ (J=7.0 Hz) 和 OH (J=5.2 Hz) 耦合呈 dq/八重峰；加入痕量酸后 OH 交换加速，裂分坍塌 (见下一预设)。',
      multiplets: [
        { label: 'OH',  shift: 4.58, protons: 1, couplings: [{ j: 5.2, n: 2 }], lw: 1.4, group: 'h-alc' },
        { label: 'CH₂', shift: 3.68, protons: 2, couplings: [{ j: 7.0, n: 3 }, { j: 5.2, n: 1 }], lw: 1.0, group: 'h-elec' },
        { label: 'CH₃', shift: 1.22, protons: 3, couplings: [{ j: 7.0, n: 2 }], lw: 1.0, group: 'h-sat' }
      ]
    },
    {
      id: 'ethanol-acid',
      name: '乙醇 + 痕量酸 — 多重峰坍塌 (Fig. 2.22)',
      nucleus: '1H',
      freqMHz: 400,
      source: 'Ch. 2.5.2 Fig. 2.22 (p. 84)',
      formula: 'CH₃–CH₂–OH (H⁺ trace)',
      notes: '痕量酸催化羟基质子快速分子间交换 (k ≫ J)，CH₂ 与 OH 之间的标量耦合坍塌：OH 变为单峰 (s)，CH₂ 简化为标准四重峰 (q, 1:3:3:1)，CH₃ 保持三重峰 (t, 1:2:1)。',
      multiplets: [
        { label: 'OH',  shift: 4.58, protons: 1, couplings: [], lw: 2.2, group: 'h-alc' },
        { label: 'CH₂', shift: 3.68, protons: 2, couplings: [{ j: 7.0, n: 3 }], lw: 1.0, group: 'h-elec' },
        { label: 'CH₃', shift: 1.22, protons: 3, couplings: [{ j: 7.0, n: 2 }], lw: 1.0, group: 'h-sat' }
      ]
    },
    {
      id: 'ex-2-15',
      name: '习题 2.15 — 400 MHz AMX 三角耦合体系',
      nucleus: '1H',
      freqMHz: 400,
      source: 'Ch. 2.8 Exercise 2.15 (p. 87)',
      formula: 'AMX (Triangular Spin System)',
      notes: 'δ_A = 2.0 ppm, δ_M = 4.0 ppm, δ_X = 8.0 ppm; J_AM = 10 Hz, J_MX = 5 Hz, J_AX = 7 Hz。三个质子均呈现四线双二重峰 (dd)，可利用游标直接验证各组共享 J 值。',
      multiplets: [
        { label: 'H_X', shift: 8.0, protons: 1, couplings: [{ j: 7.0, n: 1 }, { j: 5.0, n: 1 }], lw: 0.9, group: 'h-arom' },
        { label: 'H_M', shift: 4.0, protons: 1, couplings: [{ j: 10.0, n: 1 }, { j: 5.0, n: 1 }], lw: 0.9, group: 'h-elec' },
        { label: 'H_A', shift: 2.0, protons: 1, couplings: [{ j: 10.0, n: 1 }, { j: 7.0, n: 1 }], lw: 0.9, group: 'h-allyl' }
      ]
    },
    {
      id: 'ex-2-16',
      name: '习题 2.16 — 1-氯丙烷型 ¹H 谱峰解析 (提取 δ 与 J)',
      nucleus: '1H',
      freqMHz: 400,
      source: 'Ch. 2.8 Exercise 2.16 & Solution (pp. 88, 307)',
      formula: 'CH₃(A)–CH₂(M)–CH₂(X)–Cl',
      notes: '教材习题 2.16 原谱：X = 1400 Hz (3.50 ppm, t, 2H), M = 1000 Hz (2.50 ppm, sextet, 2H), A = 400 Hz (1.00 ppm, t, 3H)，J_AM = J_MX = 7 Hz。同时对应习题 6.4 的 1-氯丙烷分子。',
      multiplets: [
        { label: 'X (CH₂Cl)', shift: 3.50, protons: 2, couplings: [{ j: 7.0, n: 2 }], lw: 0.9, group: 'h-elec' },
        { label: 'M (CH₂)',   shift: 2.50, protons: 2, couplings: [{ j: 7.0, n: 5 }], lw: 0.9, group: 'h-allyl' },
        { label: 'A (CH₃)',   shift: 1.00, protons: 3, couplings: [{ j: 7.0, n: 2 }], lw: 0.9, group: 'h-sat' }
      ]
    },
    {
      id: 'ex-2-17',
      name: '习题 2.17 — ¹H 耦合 ¹³C 谱解析 (提取 δ 与 ¹J_CH)',
      nucleus: '13C',
      freqMHz: 100,
      source: 'Ch. 2.8 Exercise 2.17 & Solution (pp. 88, 307)',
      formula: '¹H-Coupled ¹³C Spectrum (CH₃, CH, =CH)',
      notes: '教材习题 2.17 原谱 (100 MHz ¹³C)：A = 21.99 ppm (q, 1:3:3:1, ¹J_CH = 120 Hz → CH₃)，M = 71.98 ppm (d, 1:1, ¹J_CH = 145 Hz → O-CH)，X = 122.39 ppm (d, 1:1, ¹J_CH = 184 Hz → sp² =CH)。',
      multiplets: [
        { label: 'C_X (=CH)',  shift: 122.39, protons: 1, couplings: [{ j: 184.0, n: 1 }], lw: 12.0, group: 'c-alkene' },
        { label: 'C_M (O-CH)', shift: 71.98,  protons: 1, couplings: [{ j: 145.0, n: 1 }], lw: 12.0, group: 'c-ewg' },
        { label: 'C_A (CH₃)',  shift: 21.99,  protons: 1, couplings: [{ j: 120.0, n: 3 }], lw: 12.0, group: 'c-ch3' }
      ]
    },
    {
      id: 'vinyl-chloride',
      name: '习题 2.4 — 氯乙烯 (H₂C=CH–Cl) 三个 dd',
      nucleus: '1H',
      freqMHz: 400,
      source: 'Ch. 2.8 Exercise 2.4 (p. 86)',
      formula: 'H_aH_bC=CH_c–Cl',
      notes: '两个端烯质子化学不等价 (顺/反位于 Cl)，构成 AMX 三角耦合网络：J_trans = 14.8 Hz, J_cis = 7.3 Hz, ²J_gem = 1.4 Hz，因此呈现三个双二重峰 (dd)。',
      multiplets: [
        { label: 'H_c (CHCl)',  shift: 6.26, protons: 1, couplings: [{ j: 14.8, n: 1 }, { j: 7.3, n: 1 }], lw: 0.8, group: 'h-vinyl' },
        { label: 'H_b (cis)',   shift: 5.48, protons: 1, couplings: [{ j: 14.8, n: 1 }, { j: 1.4, n: 1 }], lw: 0.8, group: 'h-vinyl' },
        { label: 'H_a (trans)', shift: 5.39, protons: 1, couplings: [{ j: 7.3, n: 1 },  { j: 1.4, n: 1 }], lw: 0.8, group: 'h-vinyl' }
      ]
    },
    {
      id: 'crotonaldehyde',
      name: '习题 2.7 — 巴豆醛 (CH₃–CH=CH–CHO)',
      nucleus: '1H',
      freqMHz: 400,
      source: 'Ch. 2.8 Exercise 2.7 (p. 86)',
      formula: 'trans-CH₃–CH=CH–CHO',
      notes: '醛基质子 (-CHO, 9.48 ppm) 处于最低场；β-烯氢 (6.86 ppm) 因共轭吸电子效应比 α-烯氢 (6.12 ppm) 更偏低场，两者 ³J_trans = 15.6 Hz。',
      multiplets: [
        { label: 'CHO',  shift: 9.48, protons: 1, couplings: [{ j: 7.9, n: 1 }], lw: 0.9, group: 'h-ald' },
        { label: 'H_β',  shift: 6.86, protons: 1, couplings: [{ j: 15.6, n: 1 }, { j: 6.8, n: 3 }], lw: 0.9, group: 'h-vinyl' },
        { label: 'H_α',  shift: 6.12, protons: 1, couplings: [{ j: 15.6, n: 1 }, { j: 7.9, n: 1 }, { j: 1.6, n: 3 }], lw: 0.9, group: 'h-vinyl' },
        { label: 'CH₃',  shift: 1.98, protons: 3, couplings: [{ j: 6.8, n: 1 }, { j: 1.6, n: 1 }], lw: 0.9, group: 'h-allyl' }
      ]
    }
  ];

  // DEPT Molecules (Ch. 4.9, Eqs. 4.50-4.52, Fig. 4.18)
  NMR.DEPT_MOLECULES = [
    {
      id: 'artemisinin-c13',
      name: '青蒿素 (Artemisinin, C₁₅H₂₂O₅)',
      formula: 'C₁₅H₂₂O₅',
      desc: '含 3 个季碳 (含内酯羰基 C-10、过氧缩酮 C-3、C-12a)、5 个 CH、4 个 CH₂、3 个 CH₃，可完整演示 DEPT-90/135 与宽带去耦 ¹³C 谱的联合碳归属。',
      carbons: [
        { label: 'C10 (C=O)', shift: 172.1, type: 'Cq',  jCH: 0 },
        { label: 'C3 (C-O-O)', shift: 105.4, type: 'Cq', jCH: 0 },
        { label: 'C12 (O-CH-O)', shift: 93.7, type: 'CH', jCH: 172 },
        { label: 'C12a',      shift: 79.5,  type: 'Cq',  jCH: 0 },
        { label: 'C5a',       shift: 50.1,  type: 'CH',  jCH: 138 },
        { label: 'C8a',       shift: 45.0,  type: 'CH',  jCH: 134 },
        { label: 'C6',        shift: 37.5,  type: 'CH',  jCH: 130 },
        { label: 'C4',        shift: 35.9,  type: 'CH2', jCH: 132 },
        { label: 'C7',        shift: 33.6,  type: 'CH2', jCH: 128 },
        { label: 'C9',        shift: 32.9,  type: 'CH',  jCH: 131 },
        { label: 'C3-Me',     shift: 25.2,  type: 'CH3', jCH: 127 },
        { label: 'C5',        shift: 24.9,  type: 'CH2', jCH: 129 },
        { label: 'C8',        shift: 23.4,  type: 'CH2', jCH: 128 },
        { label: 'C6-Me',     shift: 19.8,  type: 'CH3', jCH: 125 },
        { label: 'C9-Me',     shift: 12.6,  type: 'CH3', jCH: 126 }
      ]
    },
    {
      id: 'ethyl-butyrate',
      name: '丁酸乙酯 (Ethyl Butyrate, C₆H₁₂O₂)',
      formula: 'CH₃CH₂CH₂COOCH₂CH₃',
      desc: '经典教学小分子：1 个酯羰基季碳 (Cq)、3 个 CH₂、2 个 CH₃ (无 CH，故 DEPT-90 全空！)。',
      carbons: [
        { label: 'C1 (C=O)',   shift: 173.8, type: 'Cq',  jCH: 0 },
        { label: 'C1\' (OCH₂)', shift: 60.2,  type: 'CH2', jCH: 147 },
        { label: 'C2 (α-CH₂)', shift: 36.2,  type: 'CH2', jCH: 128 },
        { label: 'C3 (β-CH₂)', shift: 18.5,  type: 'CH2', jCH: 127 },
        { label: 'C2\' (CH₃)',  shift: 14.3,  type: 'CH3', jCH: 126 },
        { label: 'C4 (CH₃)',   shift: 13.7,  type: 'CH3', jCH: 125 }
      ]
    },
    {
      id: 'ibuprofen',
      name: '布洛芬 (Ibuprofen, C₁₃H₁₈O₂)',
      formula: 'C₁₃H₁₈O₂',
      desc: '包含羧基季碳、芳环季碳、芳环 CH、脂肪 CH、苄基 CH₂ 及 3 种 CH₃。',
      carbons: [
        { label: 'COOH',       shift: 181.2, type: 'Cq',  jCH: 0 },
        { label: 'Ar-C4',      shift: 140.8, type: 'Cq',  jCH: 0 },
        { label: 'Ar-C1',      shift: 137.1, type: 'Cq',  jCH: 0 },
        { label: 'Ar-C3,5',    shift: 129.4, type: 'CH',  jCH: 158 },
        { label: 'Ar-C2,6',    shift: 127.3, type: 'CH',  jCH: 159 },
        { label: 'α-CH',       shift: 45.1,  type: 'CH',  jCH: 132 },
        { label: 'Bn-CH₂',     shift: 45.0,  type: 'CH2', jCH: 127 },
        { label: 'iBu-CH',     shift: 30.2,  type: 'CH',  jCH: 126 },
        { label: 'iBu-CH₃(×2)',shift: 22.4,  type: 'CH3', jCH: 125 },
        { label: 'α-CH₃',      shift: 18.2,  type: 'CH3', jCH: 128 }
      ]
    }
  ];

  // 2D NMR Case Studies (Ch. 6, including Artemisinin Fig. 6.31, Linear/Triangular AMX Figs. 6.19-6.22, Ethyl Butyrate)
  NMR.CASES_2D = {
    artemisinin: {
      id: 'artemisinin',
      name: '青蒿素 (Artemisinin) — 教材 6.6.2.6 案例 (Fig. 6.31)',
      source: 'Ch. 6.6.2.6, Fig. 6.31 (pp. 237–239)',
      description: '重现教材 Fig. 6.31 (DMSO-d₆) 联合利用 DQF-COSY (直接标量耦合)、TOCSY (4–5 键中继传递，如 H9 → H7) 与 NOESY (关键空间距离相关: 12–5″, 12–6, 12–8′, 8a–5a) 以及 HSQC/HMBC 解析青蒿素立体结构的完整流程。',
      hRange: [0.6, 6.4],
      cRange: [5, 180],
      protons: [
        { id: '12',  label: 'H12',  shift: 6.12, cShift: 93.7,  cLabel: 'C12', mult: 's',  desc: '缩酮次甲基质子 (独立自旋，无 COSY 相关，靠 NOESY 12–5″/6/8′ 确定空间取向)' },
        { id: '9',   label: 'H9',   shift: 3.16, cShift: 32.9,  cLabel: 'C9',  mult: 'dq', desc: '内酯 α-CH；COSY 直接相关至 H8a 与 9-Me，TOCSY 可中继至 H8/H7' },
        { id: '4"',  label: 'H4″',  shift: 2.28, cShift: 35.9,  cLabel: 'C4',  mult: 'ddd',desc: 'C4 亚甲基非对映异位质子之一 (与 H4′ 强偕偶)' },
        { id: '4\'', label: 'H4′',  shift: 2.04, cShift: 35.9,  cLabel: 'C4',  mult: 'ddd',desc: 'C4 亚甲基质子，耦合至 H5′/H5″' },
        { id: '5\'', label: 'H5′',  shift: 1.92, cShift: 24.9,  cLabel: 'C5',  mult: 'm',  desc: 'C5 亚甲基质子' },
        { id: '8a',  label: 'H8a',  shift: 1.78, cShift: 45.0,  cLabel: 'C8a', mult: 'm',  desc: '桥头次甲基；与 H9、H8′、H8″ 标量耦合，NOESY 与 H5a 强相关 (顺式桥头)' },
        { id: '8"',  label: 'H8″',  shift: 1.70, cShift: 23.4,  cLabel: 'C8',  mult: 'm',  desc: 'C8 亚甲基质子' },
        { id: '7"',  label: 'H7″',  shift: 1.62, cShift: 33.6,  cLabel: 'C7',  mult: 'm',  desc: 'C7 亚甲基质子' },
        { id: '6',   label: 'H6',   shift: 1.52, cShift: 37.5,  cLabel: 'C6',  mult: 'm',  desc: 'C6 次甲基，与 6-Me、H5a、H7 耦合，与 H12 存在关键 NOE' },
        { id: '5a',  label: 'H5a',  shift: 1.32, cShift: 50.1,  cLabel: 'C5a', mult: 'dd', desc: '桥头次甲基，与 H5″ 重叠于 ~1.32 ppm；与 H8a 呈强 NOE' },
        { id: '5"',  label: 'H5″',  shift: 1.30, cShift: 24.9,  cLabel: 'C5',  mult: 'm',  desc: 'C5 亚甲基另一质子，与 H12 有关键空间 NOE (Fig. 6.31c)' },
        { id: '8\'', label: 'H8′',  shift: 1.12, cShift: 23.4,  cLabel: 'C8',  mult: 'm',  desc: 'C8 亚甲基质子，与 H12 呈空间 NOE' },
        { id: '9Me', label: '9-Me', shift: 1.08, cShift: 12.6,  cLabel: 'C9-Me', mult: 'd', desc: 'C9 甲基 (J=7.2 Hz)，与 H9 强 COSY 相关' },
        { id: '7\'', label: 'H7′',  shift: 0.98, cShift: 33.6,  cLabel: 'C7',  mult: 'm',  desc: 'C7 亚甲基质子，TOCSY 中可见来自 H9 的远距离中继相关' },
        { id: '6Me', label: '6-Me', shift: 0.92, cShift: 19.8,  cLabel: 'C6-Me', mult: 'd', desc: 'C6 甲基 (J=6.5 Hz)，与 H6 强 COSY 相关' }
      ],
      cosy: [
        ['9', '8a', 6.5], ['9', '9Me', 7.2],
        ['8a', '8\'', 10.5], ['8a', '8"', 4.2],
        ['8\'', '8"', 13.0], ['8\'', '7\'', 11.0], ['8\'', '7"', 4.0], ['8"', '7"', 3.5], ['8"', '7\'', 4.5],
        ['7\'', '7"', 13.2], ['7\'', '6', 10.5], ['7"', '6', 3.8],
        ['6', '6Me', 6.5], ['6', '5a', 11.0],
        ['5a', '5\'', 4.5], ['5a', '5"', 11.5],
        ['5\'', '5"', 13.5], ['5\'', '4\'', 4.2], ['5\'', '4"', 11.2], ['5"', '4\'', 10.8], ['5"', '4"', 3.6],
        ['4\'', '4"', 14.0]
      ],
      // TOCSY relays across spin network (e.g. H9 -> H8a -> H8 -> H7 -> H6)
      tocsy: [
        ['9', '8\'', 0.7], ['9', '8"', 0.7], ['9', '7\'', 0.45], ['9', '7"', 0.45],
        ['9Me', '8a', 0.65], ['9Me', '8\'', 0.45], ['9Me', '8"', 0.4],
        ['8a', '7\'', 0.65], ['8a', '7"', 0.6], ['8a', '6', 0.4],
        ['8\'', '6', 0.55], ['8"', '6', 0.5], ['7\'', '5a', 0.5], ['7\'', '6Me', 0.55],
        ['6', '5\'', 0.55], ['6', '5"', 0.55], ['6', '4\'', 0.35],
        ['5a', '4\'', 0.65], ['5a', '4"', 0.65]
      ],
      // Diagnostic spatial NOEs from Fig. 6.31c-d
      noesy: [
        ['12', '5"', 0.9, '2.4 Å — 关键立体构型证据 (Fig. 6.31c)'],
        ['12', '6',  0.75,'2.7 Å — 确认 H12 与 H6 同侧 (β面)'],
        ['12', '8\'', 0.7,'2.8 Å — 确认内过氧桥侧空间邻近'],
        ['8a', '5a', 0.95,'2.3 Å — 确认 8a/5a 桥头顺式稠合'],
        ['9',  '8a', 0.85,'2.5 Å — 顺式邻位'],
        ['9',  '8"', 0.6, '2.9 Å'],
        ['4"', '5\'', 0.8, '2.5 Å'],
        ['6',  '7"', 0.7, '2.6 Å']
      ],
      hmbc: [
        { h: '9',   cShift: 172.1, cLabel: 'C10 (C=O)', bonds: '²J', strength: 0.95 },
        { h: '9Me', cShift: 172.1, cLabel: 'C10 (C=O)', bonds: '³J', strength: 0.9 },
        { h: '9Me', cShift: 45.0,  cLabel: 'C8a',       bonds: '³J', strength: 0.8 },
        { h: '12',  cShift: 105.4, cLabel: 'C3 (C-O-O)',bonds: '³J', strength: 0.85 },
        { h: '12',  cShift: 79.5,  cLabel: 'C12a',      bonds: '²J', strength: 0.8 },
        { h: '12',  cShift: 45.0,  cLabel: 'C8a',       bonds: '³J', strength: 0.75 },
        { h: '12',  cShift: 50.1,  cLabel: 'C5a',       bonds: '³J', strength: 0.75 },
        { h: '4"',  cShift: 105.4, cLabel: 'C3 (C-O-O)',bonds: '²J', strength: 0.9 },
        { h: '6Me', cShift: 50.1,  cLabel: 'C5a',       bonds: '³J', strength: 0.85 },
        { h: '6Me', cShift: 33.6,  cLabel: 'C7',        bonds: '³J', strength: 0.85 }
      ]
    },
    amx_linear: {
      id: 'amx_linear',
      name: '线性 AMX 体系 (COSY vs TOCSY 对比 — Fig. 6.19–6.21)',
      source: 'Ch. 6.6.2.1–6.6.2.3, Figs. 6.19, 6.20, 6.21',
      description: '线性偶合网络 A–M–X (J_AM = 10 Hz, J_MX = 5 Hz, J_AX = 0 Hz)。COSY / DQF-COSY 中不存在 A–X 交叉峰，而 TOCSY 通过自旋锁各向同性混合 (Eq. 6.72) 中继产生 A–X 交叉峰！点击 A–M 交叉峰可查看活性/被动耦合精细结构 (Fig. 6.20)。',
      hRange: [0.5, 9.0],
      cRange: [10, 150],
      protons: [
        { id: 'A', label: 'H_A', shift: 2.0, cShift: 28.0,  cLabel: 'C_A', mult: 'd',  desc: '仅与 M 偶合 (J_AM = 10 Hz)' },
        { id: 'M', label: 'H_M', shift: 4.5, cShift: 65.0,  cLabel: 'C_M', mult: 'dd', desc: '同时与 A (10 Hz) 和 X (5 Hz) 偶合' },
        { id: 'X', label: 'H_X', shift: 7.5, cShift: 128.0, cLabel: 'C_X', mult: 'd',  desc: '仅与 M 偶合 (J_MX = 5 Hz)；J_AX = 0' }
      ],
      cosy: [ ['A', 'M', 10.0], ['M', 'X', 5.0] ],
      tocsy: [ ['A', 'X', 0.78] ],
      noesy: [ ['A', 'M', 0.85, '2.5 Å'], ['M', 'X', 0.75, '2.7 Å'] ],
      hmbc: [
        { h: 'A', cShift: 65.0,  cLabel: 'C_M', bonds: '²J', strength: 0.9 },
        { h: 'A', cShift: 128.0, cLabel: 'C_X', bonds: '³J', strength: 0.7 },
        { h: 'X', cShift: 65.0,  cLabel: 'C_M', bonds: '²J', strength: 0.85 }
      ]
    },
    amx_triangular: {
      id: 'amx_triangular',
      name: '三角 AMX 体系 (全耦合网络 — Fig. 6.19 & 6.22)',
      source: 'Ch. 6.6.2.1, Fig. 6.19 & Fig. 6.22 / Exercise 2.15',
      description: '三角耦合网络：J_AM = 10 Hz, J_AX = 7 Hz, J_MX = 5 Hz。COSY 中全部三对交叉峰 (A–M, M–X, A–X) 均出现，且每个交叉峰中均同时存在一个活性偶合 (反相) 与两个被动偶合 (同相)。',
      hRange: [0.5, 9.0],
      cRange: [10, 150],
      protons: [
        { id: 'A', label: 'H_A', shift: 2.0, cShift: 25.0,  cLabel: 'C_A', mult: 'dd', desc: 'J_AM = 10 Hz, J_AX = 7 Hz' },
        { id: 'M', label: 'H_M', shift: 4.0, cShift: 68.0,  cLabel: 'C_M', mult: 'dd', desc: 'J_AM = 10 Hz, J_MX = 5 Hz' },
        { id: 'X', label: 'H_X', shift: 8.0, cShift: 132.0, cLabel: 'C_X', mult: 'dd', desc: 'J_AX = 7 Hz, J_MX = 5 Hz' }
      ],
      cosy: [ ['A', 'M', 10.0], ['M', 'X', 5.0], ['A', 'X', 7.0] ],
      tocsy: [],
      noesy: [ ['A', 'M', 0.85, '2.4 Å'], ['M', 'X', 0.7, '2.8 Å'], ['A', 'X', 0.55, '3.1 Å'] ],
      hmbc: [
        { h: 'A', cShift: 68.0,  cLabel: 'C_M', bonds: '²J', strength: 0.9 },
        { h: 'A', cShift: 132.0, cLabel: 'C_X', bonds: '²J/³J', strength: 0.85 },
        { h: 'M', cShift: 132.0, cLabel: 'C_X', bonds: '²J', strength: 0.9 }
      ]
    },
    ethyl_butyrate_2d: {
      id: 'ethyl_butyrate_2d',
      name: '丁酸乙酯 (双独立自旋体系 + HMBC 跨酯键连接)',
      source: '综合练习：利用 COSY/TOCSY 划分独立自旋体系，HMBC 跨越季碳连接片段',
      description: 'CH₃(4)–CH₂(3)–CH₂(2)–[C=O]–O–CH₂(1′)–CH₃(2′) 含两个被酯键隔断的独立自旋系统。COSY/TOCSY 无法跨过季碳 C1 (173.8 ppm)，必须依靠 HMBC (H2 → C1, H1′ → C1) 拼接完整分子骨架！',
      hRange: [0.5, 4.8],
      cRange: [5, 185],
      protons: [
        { id: '1p', label: 'H1′ (OCH₂)', shift: 4.12, cShift: 60.2, cLabel: 'C1′', mult: 'q',    desc: '乙氧基亚甲基 (J = 7.1 Hz)，HMBC 跨酯氧连至 C=O (173.8 ppm)' },
        { id: '2',  label: 'H2 (α-CH₂)', shift: 2.28, cShift: 36.2, cLabel: 'C2',  mult: 't',    desc: '羰基 α-亚甲基 (J = 7.4 Hz)，HMBC 连至 C=O (173.8 ppm)' },
        { id: '3',  label: 'H3 (β-CH₂)', shift: 1.65, cShift: 18.5, cLabel: 'C3',  mult: 'sext', desc: '中间亚甲基，同时与 H2 和 H4 偶合' },
        { id: '2p', label: 'H2′ (CH₃)',  shift: 1.25, cShift: 14.3, cLabel: 'C2′', mult: 't',    desc: '乙氧基甲基 (J = 7.1 Hz)' },
        { id: '4',  label: 'H4 (CH₃)',   shift: 0.95, cShift: 13.7, cLabel: 'C4',  mult: 't',    desc: '丁酰基末端甲基 (J = 7.4 Hz)' }
      ],
      cosy: [ ['1p', '2p', 7.1], ['2', '3', 7.4], ['3', '4', 7.4] ],
      tocsy: [ ['2', '4', 0.72] ],
      noesy: [ ['1p', '2p', 0.85, '2.5 Å'], ['2', '3', 0.85, '2.5 Å'], ['3', '4', 0.85, '2.5 Å'] ],
      hmbc: [
        { h: '1p', cShift: 173.8, cLabel: 'C1 (C=O)', bonds: '³J', strength: 0.92 },
        { h: '2',  cShift: 173.8, cLabel: 'C1 (C=O)', bonds: '²J', strength: 0.95 },
        { h: '3',  cShift: 173.8, cLabel: 'C1 (C=O)', bonds: '³J', strength: 0.70 },
        { h: '2',  cShift: 13.7,  cLabel: 'C4',       bonds: '³J', strength: 0.82 },
        { h: '4',  cShift: 36.2,  cLabel: 'C2',       bonds: '³J', strength: 0.85 }
      ]
    }
  };

  // 3D Protein NMR Sequential Walk Dataset (Ch. 6.7: Ubiquitin segment T7-L8-T9-G10-K11-T12, inspired by Fig. 6.65)
  NMR.PROTEIN_3D_STRIP = {
    name: '泛素蛋白片段 T7–L8–T9–G10–K11–T12 (Ch. 6.7, Fig. 6.64–6.65)',
    description: '基于 Hosur 课题组经典 3D CT-HNCA、HN(CO)CA 与 HNN / HN(C)N 实验 (Panchal, Bhavesh & Hosur 2001)。点击任意残基条带，观察其与前序 (i-1) 及后序 (i+1) 残基的 Cα 或 ¹⁵N 连续连接，注意甘氨酸 G10 缺乏 Cβ 所产生的特殊符号检查点 (Checkpoint, Fig. 6.64)！',
    residues: [
      { idx: 7,  code: 'T7',  aa: 'Thr', hn: 8.74, n15: 115.4, ca: 61.8, isGly: false },
      { idx: 8,  code: 'L8',  aa: 'Leu', hn: 9.09, n15: 121.2, ca: 55.6, isGly: false },
      { idx: 9,  code: 'T9',  aa: 'Thr', hn: 7.62, n15: 105.8, ca: 62.1, isGly: false },
      { idx: 10, code: 'G10', aa: 'Gly', hn: 7.82, n15: 109.2, ca: 45.2, isGly: true  },
      { idx: 11, code: 'K11', aa: 'Lys', hn: 7.25, n15: 121.8, ca: 56.4, isGly: false },
      { idx: 12, code: 'T12', aa: 'Thr', hn: 8.61, n15: 120.5, ca: 62.5, isGly: false }
    ]
  };

  // Textbook Self-Test Exercises (verified directly against Solutions pp. 301–313)
  NMR.EXERCISES = [
    {
      id: 'ex2-1',
      chapter: 'Ch. 2.8 · Ex. 2.1',
      question: '两质子 A 和 B 在 500 MHz 谱仪上的化学位移分别为 3 ppm 和 5 ppm。在 300 MHz 谱仪上，A 与 B 之间的频率差是多少？',
      options: ['(a) 2 MHz', '(b) 2 kHz', '(c) 600 Hz', '(d) 200 Hz'],
      answer: 2,
      explanation: '化学位移 δ (ppm) 与磁场强度无关 (Eq. 2.4)，Δδ = 5 - 3 = 2 ppm。在 ν₀ = 300 MHz 谱仪上，频率差 Δν = Δδ × ν₀ = 2 × 300 = 600 Hz。'
    },
    {
      id: 'ex2-4',
      chapter: 'Ch. 2.8 · Ex. 2.4',
      question: '氯乙烯 (H₂C=CH–Cl) 的 ¹H NMR 谱图将由以下哪种多重峰组成？',
      options: ['(a) 一个二重峰和一个三重峰', '(b) 两个二重峰', '(c) 两个三重峰', '(d) 三个双二重峰 (three doublets of doublets)'],
      answer: 3,
      explanation: '三个烯烃质子化学环境均不等价（端烯两氢分别位于 Cl 的顺式与反式），形成三角 AMX 体系，每个质子均被另外两个不等价质子裂分为 dd。',
      loadAction: { tab: 'tab-1d', preset: 'vinyl-chloride' }
    },
    {
      id: 'ex2-11',
      chapter: 'Ch. 2.8 · Ex. 2.11',
      question: '两耦合质子化学位移为 2.7 与 3.0 ppm，耦合常数 J = 10 Hz。在 100 MHz 谱仪上，四条谱线按频率从高到低的相对强度为？',
      options: ['(a) 0.68, 1.32, 0.68, 1.32', '(b) 0.68, 0.68, 1.32, 1.32', '(c) 1.32, 0.68, 0.68, 1.32', '(d) 0.68, 1.32, 1.32, 0.68'],
      answer: 3,
      explanation: '在 100 MHz 下，δ = (3.0 - 2.7) × 100 = 30 Hz，J = 10 Hz。由 Table 2.6 与 Eq. 2.55：sin 2θ = J / √(δ² + J²) = 10 / √(900+100) = 10 / 31.62 = 0.316。外线强度 1 - sin 2θ ≈ 0.68，内线强度 1 + sin 2θ ≈ 1.32（典型“屋顶效应”）。',
      loadAction: { tab: 'tab-qm', system: 'AB', params: { vA: 300, vB: 270, jAB: 10, fieldMHz: 100 } }
    },
    {
      id: 'ex2-13',
      chapter: 'Ch. 2.8 · Ex. 2.13',
      question: '弱耦合两自旋 ½ 体系的本征函数为 αα, αβ, βα, ββ。强耦合 (AB 体系) 会导致哪两个基函数发生混合？',
      options: ['(a) αα, αβ', '(b) αα, βα', '(c) αβ, βα', '(d) αα, ββ'],
      answer: 2,
      explanation: '因 [H, F_z] = 0 (Eq. 2.16)，哈密顿量按总磁量子数 f = m₁ + m₂ 分块对角化 (Fig. 2.11)。仅具有相同 f = 0 的 αβ 与 βα 发生混合 (Eqs. 2.51–2.52)。',
      loadAction: { tab: 'tab-qm', system: 'AB', params: { vA: 225, vB: 175, jAB: 15, fieldMHz: 100 } }
    },
    {
      id: 'ex4-2',
      chapter: 'Ch. 4.12 · Ex. 4.2',
      question: '正 NOE 增强效应 (如小分子极限 ω₀τ_c ≪ 1 时 η_max = +50%) 源于哪种弛豫跃迁占主导？',
      options: ['(a) 单量子跃迁概率 W₁ 主导', '(b) 双量子跃迁概率 W₂ 主导', '(c) 零量子跃迁概率 W₀ 主导', '(d) 慢分子翻滚运动'],
      answer: 1,
      explanation: '交叉弛豫速率 σ_AX = W₂ - W₀ (Eq. 4.18)。快速运动 (ω₀τ_c ≪ 1) 时 W₂ 占主导 (W₂ > W₀)，故 σ > 0，产生正 NOE；大分子慢翻滚时 W₀ 主导，产生负 NOE。',
      loadAction: { tab: 'tab-dept' }
    },
    {
      id: 'ex4-9',
      chapter: 'Ch. 4.12 · Ex. 4.9',
      question: '在 C–H 重聚 INEPT (Refocused INEPT) 实验中，若单键耦合常数 ¹J_CH = 125 Hz，用于生成反相磁化的单个回波延迟 τ = 1/(4J) 应设为？',
      options: ['(a) 8 ms', '(b) 4 ms', '(c) 2 ms', '(d) 1 ms'],
      answer: 2,
      explanation: '由 Sec. 4.7 Fig. 4.10，回波半延迟 τ = 1 / (4 × J) = 1 / (4 × 125 Hz) = 0.002 s = 2 ms（完整 1/(2J) 演化期为 4 ms）。',
      loadAction: { tab: 'tab-dept' }
    },
    {
      id: 'ex6-13',
      chapter: 'Ch. 6.10 · Ex. 6.13',
      question: '在线性 AMX 体系的二维 COSY 谱中，若 J_AM > J_MX，则 A–M 交叉峰沿 M 维度的精细结构正负号分布为？',
      options: ['(a) [+  -  +  -]', '(b) [+  +  -  -]', '(c) [+  -  -  +]', '(d) [+  +  +  +]'],
      answer: 1,
      explanation: '在 A–M 交叉峰中，J_AM 为活性偶合 (active coupling，造成反相 +/- 裂分)，J_MX 为被动偶合 (passive coupling，造成同相 +/+ 裂分)。当 J_AM > J_MX 时，先按大裂分 J_AM 分为 + 与 -，各自再按小裂分 J_MX 同相裂分，得到 [+ + - -] (Fig. 6.20b)！',
      loadAction: { tab: 'tab-2d', caseId: 'amx_linear' }
    },
    {
      id: 'ex6-25',
      chapter: 'Ch. 6.10 · Ex. 6.25',
      question: '关于二维 HSQC 谱，以下哪组陈述是正确的？ A. 交叉峰无单键裂分精细结构；B. 相比直接检测 X 核 (HETCOR) 灵敏度大幅提高；C. 信噪比低于直接检测；D. F₁ 维存在大裂分。',
      options: ['(a) A 和 B', '(b) B 和 C', '(c) C 和 D', '(d) 仅 A'],
      answer: 0,
      explanation: 'HSQC 采用 ¹H 间接检测并施加重聚与宽带去耦 (Fig. 6.38–6.39)，交叉峰折叠为单峰且 SNR 相对 HETCOR 提升 (γ_H/γ_C)^(3/2) ≈ 8 倍 (节省 64 倍实验时间，Eq. 6.84)。',
      loadAction: { tab: 'tab-2d', caseId: 'artemisinin', exp: 'HSQC' }
    }
  ];
})(window);
