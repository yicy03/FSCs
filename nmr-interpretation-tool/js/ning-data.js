/**
 * ning-data.js
 * Practical organic NMR elucidation tables, empirical shift predictors,
 * Karplus dihedral-angle calculator, IHD (unsaturation number) solver,
 * deuterated solvent/water database, and worked cases from:
 *   Yong-Cheng Ning, "Interpretation of Organic Spectra" (Wiley, 2011, ISBN 978-0-470-82516-7)
 */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});
  const Phys = (NMR.Physics = NMR.Physics || {});

  // ---------------------------------------------------------------------------
  // 1. Deuterated Solvents & Residual Water Peaks (Ning Tables 1.3, 1.4, 2.4)
  // ---------------------------------------------------------------------------
  NMR.SOLVENTS = {
    none: {
      id: 'none', name: '无溶剂叠加 (仅样品峰)', hPeak: null, hMult: '', waterPeak: null, cPeaks: [], cMult: ''
    },
    CDCl3: {
      id: 'CDCl3', name: 'CDCl₃ (氘代氯仿)',
      hPeak: 7.26, hMult: 's', waterPeak: 1.56,
      cPeaks: [77.0], cMult: 't (3线, 1:1:1, J_CD≈32 Hz)', note: '最常用有机溶剂；H₂O 峰在 ~1.56 ppm'
    },
    DMSO: {
      id: 'DMSO', name: 'DMSO-d₆ (氘代二甲基亚砜)',
      hPeak: 2.49, hMult: 'quint', waterPeak: 3.33,
      cPeaks: [39.7], cMult: 'sept (7线, J_CD≈21 Hz)', note: '强极性氢键受体溶剂，常减缓活泼氢交换使 OH/NH 显示裂分'
    },
    CD3OD: {
      id: 'CD3OD', name: 'CD₃OD (氘代甲醇)',
      hPeak: 3.31, hMult: 'quint', waterPeak: 4.79,
      cPeaks: [49.3], cMult: 'sept (7线, J_CD≈21 Hz)', note: '质子性溶剂，OH/NH 活泼氢迅速与 CD₃OD 交换而消失并入 4.79 ppm 水峰 (Ex. 1.2, 6.1)'
    },
    Acetone: {
      id: 'Acetone', name: 'CD₃COCD₃ (氘代丙酮)',
      hPeak: 2.05, hMult: 'quint', waterPeak: 2.80,
      cPeaks: [30.2, 206.8], cMult: '7线 (30.2) + 1线 (206.8)', note: '注意 206.8 ppm 羰基碳溶剂峰'
    },
    D2O: {
      id: 'D2O', name: 'D₂O (重水)',
      hPeak: 4.79, hMult: 's (HDO)', waterPeak: 4.79,
      cPeaks: [], cMult: '无 ¹³C 溶剂峰', note: '所有活泼氢 (-OH, -NH, -COOH) 均发生重水交换消失 (Sec. 1.4.5 & Ex. 6.2)'
    },
    C6D6: {
      id: 'C6D6', name: 'C₆D₆ (氘代苯)',
      hPeak: 7.16, hMult: 's', waterPeak: 0.40,
      cPeaks: [128.06], cMult: 't (3线, 1:1:1)', note: '芳环溶剂各向异性显著，常用于拆开 CDCl₃ 中重叠峰'
    }
  };

  // Append Ning Table 1.2 & Sec. 1.4.6 coupling constants to NMR.COUPLING_TABLE
  if (Array.isArray(NMR.COUPLING_TABLE)) {
    NMR.COUPLING_TABLE.push(
      { pair: '环己烷 ³J_aa / ³J_ae / ³J_ee', range: '8–11 / 2–3 / 2–3 Hz', note: 'Ning Table 1.2 & Fig. 1.2: φ_aa≈180° 远大于 φ_ae≈φ_ee≈60°' },
      { pair: '芳环 ³J_o / ⁴J_m / ⁵J_p',     range: '8 / 2 / 0.3 Hz',      note: 'Ning Table 1.2: 芳环邻/间/对位标准偶合常数' },
      { pair: '吡啶环 J(2,3) / J(3,4)',      range: '5 Hz / 8 Hz',         note: 'Ning Sec. 1.2.2.5: 邻近电负性 N 使 ³J(2,3) 显著减小' },
      { pair: '呋喃环 J(2,3) / J(3,4)',      range: '1.8 Hz / 3.6 Hz',     note: 'Ning Table 1.2: 五元杂芳环 ³J 显著小于六元环' },
      { pair: '¹⁹F–¹H (²J / ³J / 芳环 ³J)',  range: '45–80 / 0–30 / 6–9 Hz', note: 'Ning Sec. 1.4.6: ¹⁹F (I=½, 100%) 裂分遵循 n+1 规则' },
      { pair: '³¹P–¹H (¹J / ²J / ³J)',       range: '~700 / 10–20 / 1–10 Hz', note: 'Ning Sec. 1.4.6: ³¹P (I=½, 100%)，注意巨大 ¹J_PH' }
    );
  }

  // ---------------------------------------------------------------------------
  // 2. Ning Table 2.3: Substituted Benzene 13C & 1H Empirical Increments
  //    δ_C = 128.5 + Σ Z_j(R_i)  (Eq. 2.2, Clerc 1981 / Ning p. 44)
  //    δ_H = 7.27  + Σ S_j(R_i)  (Standard Pretsch/Ning Three-Type classification)
  // ---------------------------------------------------------------------------
  NMR.BENZENE_SUBSTITUENTS = [
    { id: 'H',       label: '–H (无取代)',    type: 0, zC: [0.0, 0.0, 0.0, 0.0],       zH: [0, 0.00, 0.00, 0.00] },
    { id: 'CH3',     label: '–CH₃',          type: 1, zC: [9.3, 0.6, 0.0, -3.1],      zH: [0, -0.20, -0.12, -0.22] },
    { id: 'Et',      label: '–CH₂CH₃',       type: 1, zC: [15.7, -0.6, -0.1, -2.8],   zH: [0, -0.14, -0.06, -0.17] },
    { id: 'iPr',     label: '–CH(CH₃)₂',     type: 1, zC: [20.1, -2.0, 0.0, -2.5],    zH: [0, -0.13, -0.08, -0.18] },
    { id: 'tBu',     label: '–C(CH₃)₃',      type: 1, zC: [22.1, -3.4, -0.4, -3.1],   zH: [0, 0.02, -0.08, -0.21] },
    { id: 'Ph',      label: '–Ph (苯基)',     type: 1, zC: [13.0, -1.1, 0.5, -1.0],    zH: [0, 0.37, 0.20, 0.10] },
    { id: 'CH2OH',   label: '–CH₂OH',        type: 1, zC: [13.0, -1.4, 0.0, -1.2],    zH: [0, -0.07, -0.07, -0.07] },
    { id: 'CH2Cl',   label: '–CH₂Cl',        type: 1, zC: [9.1, 0.0, 0.2, -0.2],      zH: [0, 0.00, 0.00, 0.00] },
    { id: 'CF3',     label: '–CF₃',          type: 3, zC: [2.6, -3.1, 0.4, 3.4],      zH: [0, 0.32, 0.14, 0.20] },
    { id: 'CCH',     label: '–C≡CH',         type: 1, zC: [-6.1, 3.8, 0.4, -0.2],     zH: [0, 0.15, -0.02, -0.01] },
    { id: 'F',       label: '–F',            type: 1, zC: [35.1, -14.3, 0.9, -4.4],   zH: [0, -0.26, 0.00, -0.20] },
    { id: 'Cl',      label: '–Cl',           type: 1, zC: [6.4, 0.2, 1.0, -2.0],      zH: [0, 0.03, -0.02, -0.09] },
    { id: 'Br',      label: '–Br',           type: 1, zC: [-5.4, 3.3, 2.2, -1.0],     zH: [0, 0.18, -0.08, -0.04] },
    { id: 'I',       label: '–I (重原子屏蔽)', type: 1, zC: [-32.3, 9.9, 2.6, -0.4],    zH: [0, 0.39, -0.21, 0.00] },
    { id: 'OH',      label: '–OH (II类给电子)',type: 2, zC: [26.9, -12.7, 1.4, -7.3],   zH: [0, -0.56, -0.12, -0.45] },
    { id: 'OCH3',    label: '–OCH₃ (II类给电子)',type: 2, zC: [30.2, -14.7, 0.9, -8.1], zH: [0, -0.48, -0.09, -0.44] },
    { id: 'NH2',     label: '–NH₂ (II类给电子)',type: 2, zC: [19.2, -12.4, 1.3, -9.5],  zH: [0, -0.75, -0.25, -0.65] },
    { id: 'NHMe',    label: '–NHCH₃ (II类)',  type: 2, zC: [21.7, -16.2, 0.7, -11.8],  zH: [0, -0.80, -0.22, -0.68] },
    { id: 'NMe2',    label: '–N(CH₃)₂ (II类)',type: 2, zC: [22.4, -15.7, 0.8, -11.8],  zH: [0, -0.66, -0.18, -0.67] },
    { id: 'NO2',     label: '–NO₂ (III类吸电子)',type: 3, zC: [19.6, -5.3, 0.8, 6.0],   zH: [0, 0.95, 0.26, 0.38] },
    { id: 'CHO',     label: '–CHO (III类吸电子)',type: 3, zC: [9.0, 1.2, 1.2, 6.0],     zH: [0, 0.56, 0.22, 0.29] },
    { id: 'COCH3',   label: '–COCH₃ (III类)',  type: 3, zC: [9.3, 0.2, 0.2, 4.2],       zH: [0, 0.62, 0.14, 0.21] },
    { id: 'COOH',    label: '–COOH (III类)',   type: 3, zC: [2.4, 1.6, -0.1, 4.8],      zH: [0, 0.85, 0.18, 0.27] },
    { id: 'COOCH3',  label: '–COOCH₃ (III类)', type: 3, zC: [2.1, 1.2, 0.0, 4.4],       zH: [0, 0.71, 0.11, 0.21] }
  ];

  // Ning Table 2.2: Aliphatic chain 13C substituent increments (p. 43)
  NMR.ALIPHATIC_C13_INCREMENTS = [
    { id: 'F',     label: '–F',       zAn: 70.0, zAiso: 63.0, zBn: 8.0,  zBiso: 6.0 },
    { id: 'Cl',    label: '–Cl',      zAn: 31.0, zAiso: 32.0, zBn: 10.0, zBiso: 10.0 },
    { id: 'Br',    label: '–Br',      zAn: 20.0, zAiso: 26.0, zBn: 10.0, zBiso: 10.0 },
    { id: 'I',     label: '–I (重原子)',zAn: -7.0, zAiso: 4.0,  zBn: 11.0, zBiso: 12.0 },
    { id: 'OAc',   label: '–OCOCH₃',  zAn: 52.0, zAiso: 45.0, zBn: 6.5,  zBiso: 5.0 },
    { id: 'OH',    label: '–OH',      zAn: 49.0, zAiso: 41.0, zBn: 10.0, zBiso: 8.0 },
    { id: 'NH2',   label: '–NH₂',     zAn: 28.5, zAiso: 24.0, zBn: 11.5, zBiso: 10.0 },
    { id: 'NHR',   label: '–NHR',     zAn: 36.5, zAiso: 30.0, zBn: 8.0,  zBiso: 7.0 },
    { id: 'NO2',   label: '–NO₂',     zAn: 61.5, zAiso: 57.0, zBn: 3.0,  zBiso: 4.0 },
    { id: 'CHO',   label: '–CHO',     zAn: 30.0, zAiso: 26.0, zBn: -2.5, zBiso: -1.5 },
    { id: 'COCH3', label: '–COCH₃',   zAn: 29.0, zAiso: 23.0, zBn: 3.0,  zBiso: 1.0 },
    { id: 'COOH',  label: '–COOH',    zAn: 20.0, zAiso: 16.0, zBn: 2.0,  zBiso: 2.0 },
    { id: 'CONH2', label: '–CONH₂',   zAn: 22.0, zAiso: 19.0, zBn: 2.5,  zBiso: 2.0 },
    { id: 'Ph',    label: '–Ph',      zAn: 23.0, zAiso: 17.0, zBn: 9.0,  zBiso: 7.0 }
  ];

  // ---------------------------------------------------------------------------
  // 3. Additional 1D Presets from Ning (2011)
  // ---------------------------------------------------------------------------
  if (Array.isArray(NMR.PRESETS_1D)) {
    NMR.PRESETS_1D.push(
      {
        id: 'ning-ex1-1',
        name: 'Ning 例 1.1 — 2-甲基-2,4-戊二醇 (活泼氢 D₂O 交换 + 非对映 CH₂)',
        nucleus: '1H',
        freqMHz: 300,
        source: 'Ning (2011) Ch. 1.6 Example 1.1 (pp. 30–31, Fig. 1.5)',
        formula: '(CH₃)₂C(OH)–CH₂–CH(OH)–CH₃ (C₆H₁₄O₂, Ω=0)',
        notes: '无对称面导致 CH₂ 两质子 (1.60 ppm) 化学不等价，呈现 ²J≈14 Hz 的 dd/四重峰特征；3.65 ppm 单峰 (2H) 为快交换双羟基，点击「💧 模拟 D₂O 交换」即完全消失！',
        multiplets: [
          { label: 'CH(OH)', shift: 4.21, protons: 1, couplings: [{ j: 8.5, n: 1 }, { j: 6.2, n: 3 }, { j: 3.0, n: 1 }], lw: 1.0, group: 'h-elec' },
          { label: '2×OH',   shift: 3.65, protons: 2, couplings: [], lw: 2.6, group: 'h-alc', exchangeable: true },
          { label: 'CH₂(Ha)',shift: 1.66, protons: 1, couplings: [{ j: 14.2, n: 1 }, { j: 8.5, n: 1 }], lw: 0.9, group: 'h-sat' },
          { label: 'CH₂(Hb)',shift: 1.54, protons: 1, couplings: [{ j: 14.2, n: 1 }, { j: 3.0, n: 1 }], lw: 0.9, group: 'h-sat' },
          { label: 'Me(c)',  shift: 1.31, protons: 3, couplings: [], lw: 0.8, group: 'h-sat' },
          { label: 'Me(b)',  shift: 1.26, protons: 3, couplings: [], lw: 0.8, group: 'h-sat' },
          { label: 'Me(a)',  shift: 1.18, protons: 3, couplings: [{ j: 6.2, n: 1 }], lw: 0.8, group: 'h-sat' }
        ]
      },
      {
        id: 'ning-fig1-4',
        name: 'Ning 对称面法则 Fig. 1.4 — 非对映异位乙氧基 CH₂ (16线四套四重峰)',
        nucleus: '1H',
        freqMHz: 400,
        source: 'Ning (2011) Ch. 1.3.1 C1-5 & Figs. 1.3–1.4 (pp. 15–17)',
        formula: '对称面不平分 H–C–H 角的 –OCH₂CH₃ 体系',
        notes: 'Ning 对称面法则经典案例：分子虽有对称面，但对称面不平分 CH₂ 的 H–C–H 角，故两个偕氢化学不等价 (²J = 10.8 Hz) 并同时被甲基 (³J = 7.2 Hz) 裂分，在 4.07 ppm 展开为 4 组四重峰 (共 16 线，局部重叠成 14 线)！请滚轮放大 4.07 ppm 区域观察。',
        multiplets: [
          { label: 'OCHa', shift: 4.10, protons: 1, couplings: [{ j: 10.8, n: 1 }, { j: 7.2, n: 3 }], lw: 0.8, group: 'h-elec' },
          { label: 'OCHb', shift: 4.04, protons: 1, couplings: [{ j: 10.8, n: 1 }, { j: 7.2, n: 3 }], lw: 0.8, group: 'h-elec' },
          { label: 'CH₃',  shift: 1.19, protons: 3, couplings: [{ j: 7.2, n: 2 }], lw: 0.8, group: 'h-sat' }
        ]
      },
      {
        id: 'ning-para-ar',
        name: 'Ning 1.4.1 — 对位二取代苯 (4-甲氧基苯甲醛, II类+III类取代基)',
        nucleus: '1H',
        freqMHz: 400,
        source: 'Ning (2011) Ch. 1.4.1.2 (p. 20)',
        formula: 'p-CH₃O–C₆H₄–CHO',
        notes: '典型对位取代苯 AA′BB′ 双二重峰 (³J_ortho = 8.6 Hz)：III 类吸电子醛基使邻位 H2,6 低场移至 7.83 ppm；II 类 p-π 给电子甲氧基使邻位 H3,5 高场移至 6.99 ppm；醛基 H 在 9.88 ppm，甲氧基单峰在 3.88 ppm。',
        multiplets: [
          { label: 'CHO',    shift: 9.88, protons: 1, couplings: [], lw: 0.9, group: 'h-ald' },
          { label: 'Ar-H2,6',shift: 7.83, protons: 2, couplings: [{ j: 8.6, n: 1 }, { j: 2.0, n: 1 }], lw: 0.85, group: 'h-arom' },
          { label: 'Ar-H3,5',shift: 6.99, protons: 2, couplings: [{ j: 8.6, n: 1 }, { j: 2.0, n: 1 }], lw: 0.85, group: 'h-arom' },
          { label: 'OCH₃',   shift: 3.88, protons: 3, couplings: [], lw: 0.8, group: 'h-elec' }
        ]
      }
    );
  }

  // Mark Ethanol OH as exchangeable for D2O shake demo
  if (Array.isArray(NMR.PRESETS_1D)) {
    for (const p of NMR.PRESETS_1D) {
      if (p.id === 'ethanol-pure' || p.id === 'ethanol-acid') {
        p.multiplets.forEach((m) => { if (m.label === 'OH') m.exchangeable = true; });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Add Ning Example 6.1 (C7H8O3, 600 MHz CD3OD) to 2D Cases (with HMBC 1J artifacts!)
  // ---------------------------------------------------------------------------
  if (NMR.CASES_2D) {
    NMR.CASES_2D.ning_ex6_1 = {
      id: 'ning_ex6_1',
      name: 'Ning 例 6.1 — 未知物 C₇H₈O₃ 综合解谱 (含 HMBC ¹J 伪影双峰!)',
      source: 'Ning (2011) Ch. 6.2 Example 6.1, Tables 6.1–6.2, Figs. 6.2–6.7 (pp. 151–158)',
      description: '600 MHz (CD₃OD) 综合解谱典范：由 MS (m/z 140) + ¹³C/DEPT-135 (4个 CH₂, 3个季碳 C) 定出 C₇H₈O₃ (Ω=4，双环共轭酮烯醚)。切换至 HMBC 并勾选「显示 ¹J_CH 突破伪影」，可见教材 Table 6.2 中位于 δ_C 22.28/δ_H 2.49 与 δ_C 30.19/δ_H 2.28 的对称双峰伪影！',
      hRange: [1.5, 4.8],
      cRange: [10, 210],
      protons: [
        { id: 'c67', label: 'H(67.1)', shift: 4.28, cShift: 67.14, cLabel: 'C-O (67.1)', mult: 't', desc: '–O–CH₂– 亚甲基 (2H)，HMBC 相关至 168.23 ppm (共轭烯碳 β位)' },
        { id: 'c63', label: 'H(63.7)', shift: 4.05, cShift: 63.72, cLabel: 'C-O (63.7)', mult: 't', desc: '–O–CH₂– 亚甲基 (2H)，与 4.28 ppm 构成 COSY 片段，HMBC 相关至 133.79 ppm (α位烯碳)' },
        { id: 'c22', label: 'H(22.3)', shift: 2.49, cShift: 22.28, cLabel: 'CH₂ (22.3)', mult: 't', desc: '环戊烯酮亚甲基 (2H)，与 2.28 ppm 强 COSY 相关，HMBC 连至 196.56 / 168.23 / 133.79 ppm' },
        { id: 'c30', label: 'H(30.2)', shift: 2.28, cShift: 30.19, cLabel: 'CH₂ (30.2)', mult: 't', desc: '羰基 α-CH₂ (2H)，HMBC 连至 196.56 (C=O) 与 168.23 ppm' }
      ],
      cosy: [ ['c67', 'c63', 4.6], ['c22', 'c30', 5.2] ],
      tocsy: [],
      noesy: [ ['c67', 'c63', 0.9, '2.4 Å'], ['c22', 'c30', 0.9, '2.4 Å'] ],
      hmbc: [
        { h: 'c30', cShift: 196.56, cLabel: 'C=O (196.6)',  bonds: '²J', strength: 0.95 },
        { h: 'c22', cShift: 196.56, cLabel: 'C=O (196.6)',  bonds: '³J', strength: 0.88 },
        { h: 'c30', cShift: 168.23, cLabel: 'C= (168.2)',   bonds: '³J', strength: 0.85 },
        { h: 'c22', cShift: 168.23, cLabel: 'C= (168.2)',   bonds: '²J', strength: 0.92 },
        { h: 'c67', cShift: 168.23, cLabel: 'C= (168.2)',   bonds: '³J (跨O)', strength: 0.85 },
        { h: 'c22', cShift: 133.79, cLabel: 'C= (133.8)',   bonds: '³J', strength: 0.80 },
        { h: 'c63', cShift: 133.79, cLabel: 'C= (133.8)',   bonds: '³J (跨O)', strength: 0.82 },
        { h: 'c30', cShift: 22.28,  cLabel: 'CH₂ (22.3)',   bonds: '²J', strength: 0.78 },
        { h: 'c22', cShift: 30.19,  cLabel: 'CH₂ (30.2)',   bonds: '²J', strength: 0.78 }
      ],
      // Exact 1J breakthrough doublet pairs reported in Ning Table 6.2 (p. 158)!
      hmbc1JArtifacts: [
        { h: 'c22', cShift: 22.28, jCH: 132, freqMHz: 600, label: '¹J 伪影双峰 (δ_C 22.28 / δ_H 2.49 ± 0.11 ppm)' },
        { h: 'c30', cShift: 30.19, jCH: 134, freqMHz: 600, label: '¹J 伪影双峰 (δ_C 30.19 / δ_H 2.28 ± 0.11 ppm)' }
      ]
    };
  }

  // ---------------------------------------------------------------------------
  // 5. Guided Step-by-Step Unknown Structure Elucidation Cases (Ning Ch. 1.6 & 6.2)
  // ---------------------------------------------------------------------------
  NMR.ELUCIDATION_CASES = [
    {
      id: 'eluc-ex6-1',
      title: '实战案例 A：Ning 例 6.1 — 未知双环化合物 C₇H₈O₃ (600 MHz CD₃OD)',
      ref: 'Ning (2011) Ch. 6.2 Example 6.1, pp. 151–158',
      formula: 'C7H8O3',
      mw: 140.14,
      ihd: 4,
      load2d: { caseId: 'ning_ex6_1', exp: 'HMBC' },
      steps: [
        {
          title: '① 识别溶剂峰、水峰与杂质 (Sec. 1.5.1 / 2.5.1)',
          content: '溶剂为 CD₃OD：¹H 谱 3.31 ppm 为溶剂峰、4.79 ppm 为水峰；¹³C 谱 ~49 ppm 为七重溶剂峰；1.18、1.81 ppm 积分极小判定为微量杂质，予以剔除。'
        },
        {
          title: '② 联立 MS、定量 ¹³C 与 DEPT-135 确定分子式与不饱和度 Ω',
          content: 'EI-MS 分子离子峰 m/z = 140（相邻碎片差 28 u，提示脱 CO）。定量 ¹³C 显示 7 个碳；DEPT-135 显示 4 个朝下 CH₂ 峰（22.28, 30.19, 63.72, 67.14 ppm）与 3 个消失的季碳（133.79, 168.23, 196.56 ppm）→ 含 C₇H₈O（质量 108），剩余 32 u 对应 2 个氧原子 → 分子式 C₇H₈O₃，不饱和度 Ω = 7 + 1 − 8/2 = 4。'
        },
        {
          title: '③ 利用 ¹³C 分区规则扣减双键，算出环数 (Sec. 2.5.3)',
          content: 'δ_C 196.56 ppm (>180 ppm) 必为共轭酮羰基（若接杂原子应 <180 ppm）；133.79 与 168.23 ppm 为一对共轭 C=C 双键（共轭导致中间碳 133.8 高场、末端接氧 β-碳 168.2 低场）。1 个 C=O + 1 个 C=C 消耗 2 个不饱和度 → 剩余 Ω = 4 − 2 = 2，证明分子必为<strong>双环体系</strong>！'
        },
        {
          title: '④ COSY + HSQC 构建局部结构片段 (Sec. 6.1.4–6.1.5)',
          content: 'COSY 识别出两套独立 CH₂–CH₂ 片段，经 HSQC 关联碳氢坐标得：片段 1：–O–CH₂(63.72, 4.05)–CH₂(67.14, 4.28)–O–（化学位移 >63 ppm 证实接氧）；片段 2：CH₂(30.19, 2.28)–CH₂(22.28, 2.49)（连接季碳）。'
        },
        {
          title: '⑤ HMBC 跨越季碳与氧原子拼接骨架（并剔除 ¹J 伪影！）',
          content: '先排除 Table 6.2 中沿 δ_C 22.28 与 30.19 水平对称出现的 ¹J 突破双峰伪影；再据长程相关：H(2.28, 2.49) → C=O(196.56) & C=(168.23) 且 H(2.49) → C=(133.79) 闭合成五元环戊烯酮；H(4.28) → C=(168.23) 且 H(4.05) → C=(133.79) 跨两个氧原子闭合成二氧六环！唯一结构：<strong>2,3,6,7-四氢-5H-环戊并[b][1,4]二氧杂芑-5-酮</strong>。'
        }
      ]
    },
    {
      id: 'eluc-ex1-1',
      title: '实战案例 B：Ning 例 1.1 — 饱和二醇 C₆H₁₄O₂ (D₂O 交换与非对映 CH₂)',
      ref: 'Ning (2011) Ch. 1.6 Example 1.1, pp. 30–31',
      formula: 'C6H14O2',
      mw: 118.17,
      ihd: 0,
      load1d: 'ning-ex1-1',
      steps: [
        {
          title: '① 不饱和度与重水交换验证活泼氢',
          content: '分子式 C₆H₁₄O₂ → Ω = 6 + 1 − 14/2 = 0（无环、无双键，纯饱和脂肪链）。4.78 ppm 为水峰；3.65 ppm 单峰 (2H) 滴加 D₂O 振摇后完全消失，证为 2 个快速交换的 –OH 羟基。'
        },
        {
          title: '② 高场甲基裂分与季碳判定',
          content: '1.18 ppm (d, 3H) 为连在 CH 上的甲基 (CH₃–CH<)；1.26 与 1.31 ppm 两个单峰 (各 3H) 为连在季碳上的两个不等价甲基 (CH₃)₂C(OH)–。'
        },
        {
          title: '③ 利用对称面法则解析 1.60 ppm 非对映 CH₂',
          content: '4.21 ppm (m, 1H) 为 –CH(OH)– 次甲基。1.60 ppm (2H) 呈不对称 dd/四线组（含显著 ²J ≈ 14 Hz 偕偶与不同的 ³J），因分子含手性碳 C4 无对称面，CH₂ 两氢化学不等价！最终唯一结构：<strong>2-甲基-2,4-戊二醇 HO–C(CH₃)₂–CH₂–CH(OH)–CH₃</strong>。'
        }
      ]
    },
    {
      id: 'eluc-ex6-2',
      title: '实战案例 C：Ning 例 6.2 — 季铵盐主成分确认与水解二醇杂质鉴定 (D₂O)',
      ref: 'Ning (2011) Ch. 6.2 Example 6.2, pp. 158–166',
      formula: 'C6H14NOCl',
      mw: 151.63,
      ihd: 1,
      steps: [
        {
          title: '① ¹³C 谱中罕见的 1:1:1 三重峰 — ¹⁴N 季铵盐指纹',
          content: '普通胺类因 ¹⁴N 四极弛豫快而不裂分 ¹³C；但对称四面体季铵盐 R₄N⁺ 电场梯度极低，¹⁴N (I=1, 99.6%) 弛豫变慢，依 2nI+1 将直连碳裂分为 1:1:1 三重峰（53.69 ppm 3×CH₃；68.67 ppm CH₂）！'
        },
        {
          title: '② HSQC 分离重叠区并直接识别非对映 CH₂',
          content: '在 HSQC 中，一条水平碳线 68.67 ppm 对应两个质子信号 (3.11, 3.88 ppm, 各 1H, ²J=14 Hz)，44.82 ppm 同样对应 (2.75, 3.02 ppm) — 立刻证实两个 CH₂ 均位于手性环氧环旁而不等价（Ning Sec. 3.3 第 4 条黄金法则）。'
        },
        {
          title: '③ 利用低强度三重峰与 HSQC 锁定水解二醇杂质',
          content: '较弱的 ¹⁴N 三重峰 54.21 (CH₃) 与 68.19 (CH₂) 经 COSY 连至 66.41 (CH, 4.23 ppm) 与 63.65 (CH₂, 3.53 ppm)，δ_C > 63 ppm 且在 D₂O 中无活泼氢峰，确证主杂质为环氧开环水解生成的 2,3-二羟基丙基三甲基氯化铵。'
        }
      ]
    }
  ];

  // ---------------------------------------------------------------------------
  // 6. Physics & Practical Calculators (Ning 2011)
  // ---------------------------------------------------------------------------
  const ATOMIC_MASS = {
    C: 12.0, H: 1.007825, O: 15.994915, N: 14.003074, S: 31.972071,
    P: 30.973762, F: 18.998403, Cl: 34.968853, Br: 78.918337, I: 126.904473
  };

  /**
   * Parse molecular formula string (e.g. "C7H8O3", "C15H22O5", "C6H14NOCl")
   * and compute Unsaturation Number Ω (Ning Eqs. 1.2 & 1.3) + Exact Mass.
   */
  Phys.parseFormulaAndIHD = function (formulaStr, pentavalentN) {
    const counts = { C: 0, H: 0, O: 0, N: 0, S: 0, P: 0, F: 0, Cl: 0, Br: 0, I: 0 };
    const clean = (formulaStr || '').replace(/\s+/g, '');
    const regex = /([A-Z][a-z]?)(\d*)/g;
    let m;
    let matchedLen = 0;
    while ((m = regex.exec(clean)) !== null) {
      const el = m[1];
      const cnt = m[2] ? parseInt(m[2], 10) : 1;
      if (counts[el] === undefined) return { error: `暂不支持元素 "${el}"` };
      counts[el] += cnt;
      matchedLen += m[0].length;
    }
    if (!clean || matchedLen !== clean.length || counts.C === 0) {
      return { error: '请输入有效有机分子式（如 C7H8O3、C6H14O2、C9H11NO2）' };
    }

    const X = counts.F + counts.Cl + counts.Br + counts.I;
    const N = counts.N + counts.P;
    // Ning Eq. 1.2 (trivalent N) & Eq. 1.3 (pentavalent N)
    const omega = pentavalentN
      ? counts.C + 1 - counts.H / 2 - X / 2 + (3 * N) / 2
      : counts.C + 1 - counts.H / 2 - X / 2 + N / 2;

    let exactMass = 0;
    for (const [el, cnt] of Object.entries(counts)) {
      exactMass += cnt * (ATOMIC_MASS[el] || 0);
    }

    const hints = [];
    if (omega < 0 || Math.abs(omega * 2 - Math.round(omega * 2)) > 1e-6) {
      hints.push('⚠️ 不饱和度异常（负值或非整数），请检查分子式或氮原子价态/氮规则！');
    } else if (!Number.isInteger(omega)) {
      hints.push('⚠️ 不饱和度为半整数（如季铵盐阳离子或自由基离子），符合质谱氮规则奇偶特征。');
    } else if (omega === 0) {
      hints.push('Ω = 0：纯饱和开链化合物，无环、无双键、无羰基。');
    } else if (omega >= 4) {
      hints.push(`Ω = ${omega} ≥ 4：高度提示可能存在苯环（贡献 Ω=4）或稠环/多不饱和共轭体系。`);
    } else {
      hints.push(`Ω = ${omega}：可能组合为 ${omega} 个双键/羰基/单环的任意分配（每 1 个三键贡献 2）。`);
    }

    return { counts, X, omega, exactMass, hints };
  };

  /**
   * Karplus Equation (Ning Sec. 1.2.2.3, Fig. 1.2):
   * 3J(φ) = A cos²φ + B cosφ + C  with substituent electronegativity attenuation factor
   */
  Phys.karplusJ = function (phiDeg, ewgCount) {
    const rad = (phiDeg * Math.PI) / 180;
    const c = Math.cos(rad);
    // Standard Bothner-By / Haasnoot-like baseline matching Ning Fig. 1.2 (0° ~10 Hz, 90° ~0.3 Hz, 180° ~13 Hz)
    const baseJ = 11.2 * c * c - 1.5 * c + 0.3;
    // Ning p. 10: electronegative substituents decrease 3J (~14% per strongly EWG substituent)
    const atten = Math.max(0.45, 1 - 0.14 * (ewgCount || 0));
    return Math.max(0, baseJ * atten);
  };

  /**
   * Predict 13C & 1H chemical shifts of a multi-substituted benzene ring
   * using Ning Eq. 2.2 & Table 2.3 (Clerc increments)
   * subs: array of 6 substituent IDs at ring positions [C1, C2, C3, C4, C5, C6]
   */
  Phys.predictBenzeneRing = function (subIds) {
    const byId = {};
    for (const s of NMR.BENZENE_SUBSTITUENTS) byId[s.id] = s;

    const ring = [];
    for (let i = 0; i < 6; i++) {
      let dC = 128.5;
      let dH = 7.27;
      for (let j = 0; j < 6; j++) {
        const sub = byId[subIds[j]] || byId.H;
        const dist = Math.min((i - j + 6) % 6, (j - i + 6) % 6); // 0=ipso, 1=ortho, 2=meta, 3=para
        dC += sub.zC[dist];
        if (dist > 0) dH += sub.zH[dist];
      }
      const isSubstituted = (subIds[i] || 'H') !== 'H';
      ring.push({
        pos: i + 1,
        subId: subIds[i] || 'H',
        sub: byId[subIds[i]] || byId.H,
        isSubstituted,
        dC: Math.round(dC * 10) / 10,
        dH: isSubstituted ? null : Math.round(dH * 100) / 100
      });
    }

    // Build approximate 1H multiplets for unsubstituted ring protons (ortho=8Hz, meta=2Hz)
    const hMultiplets = [];
    for (let i = 0; i < 6; i++) {
      if (ring[i].isSubstituted) continue;
      const couplings = [];
      const o1 = (i + 1) % 6;
      const o2 = (i + 5) % 6;
      const m1 = (i + 2) % 6;
      const m2 = (i + 4) % 6;
      let nOrtho = 0;
      let nMeta = 0;
      if (!ring[o1].isSubstituted && Math.abs(ring[o1].dH - ring[i].dH) > 0.015) nOrtho++;
      if (!ring[o2].isSubstituted && Math.abs(ring[o2].dH - ring[i].dH) > 0.015) nOrtho++;
      if (!ring[m1].isSubstituted && Math.abs(ring[m1].dH - ring[i].dH) > 0.015) nMeta++;
      if (!ring[m2].isSubstituted && Math.abs(ring[m2].dH - ring[i].dH) > 0.015) nMeta++;
      if (nOrtho > 0) couplings.push({ j: 8.0, n: nOrtho });
      if (nMeta > 0) couplings.push({ j: 2.0, n: nMeta });
      hMultiplets.push({
        label: `H${i + 1}`,
        shift: ring[i].dH,
        protons: 1,
        couplings,
        lw: 0.9
      });
    }

    return { ring, hMultiplets };
  };

  // ---------------------------------------------------------------------------
  // 7. Append 4 Practical Organic NMR Quiz Questions from Ning (2011)
  // ---------------------------------------------------------------------------
  if (Array.isArray(NMR.EXERCISES)) {
    NMR.EXERCISES.push(
      {
        id: 'ning-q1',
        chapter: 'Ning (2011) · Ch. 1.3 对称面法则',
        question: '一个含乙氧基 (–OCH₂CH₃) 的有机分子虽具有对称面，但该对称面并不平分 CH₂ 的 H–C–H 键角。该亚甲基 (–CH₂–) 的 ¹H 信号将呈现？',
        options: [
          '(a) 标准 4 线四重峰 (q, 1:3:3:1)',
          '(b) 化学不等价偕偶 + 甲基偶合，展开为 4 套四重峰 (共 16 线，常部分重叠呈 14 线)',
          '(c) 1 个单峰',
          '(d) 3 线三重峰'
        ],
        answer: 1,
        explanation: '据宁永成《有机波谱解析》对称面法则 (Sec. 1.3.1, Figs. 1.3–1.4)：对称面必须平分 H–C–H 角，两个偕氢才化学等价；否则两氢非对映异位，产生显著 ²J (≈10–14 Hz) 裂分，再受相邻 CH₃ (³J≈7 Hz) 裂分呈 4 组四重峰。',
        loadAction: { tab: 'tab-1d', preset: 'ning-fig1-4' }
      },
      {
        id: 'ning-q2',
        chapter: 'Ning (2011) · Ch. 1.4.1 三类取代基法则',
        question: '对位二取代苯 p-CH₃O–C₆H₄–CHO 中，甲氧基 (–OCH₃) 邻位与醛基 (–CHO) 邻位芳氢的化学位移关系是？',
        options: [
          '(a) 两套峰完全重叠在 7.27 ppm',
          '(b) 醛基邻位芳氢显著向高场移动，甲氧基邻位向低场移动',
          '(c) 醛基 (III 类吸电子) 邻位向低场移动 (~7.83 ppm)，甲氧基 (II 类 p-π 给电子) 邻位向高场移动 (~6.99 ppm)',
          '(d) 仅出现单峰，无邻位 ³J 裂分'
        ],
        answer: 2,
        explanation: '宁永成三类取代基法则 (Sec. 1.1.2.2 & 1.4.1.2)：II 类饱和杂原子取代基 (–OR, –OH, –NR₂) 通过 p-π 共轭增加邻/对位电子云密度使其高场位移；III 类不饱和杂原子 (–CHO, –COR, –NO₂) 拉电子使其邻位显著低场位移。',
        loadAction: { tab: 'tab-1d', preset: 'ning-para-ar' }
      },
      {
        id: 'ning-q3',
        chapter: 'Ning (2011) · Ch. 2.5.3 不饱和度与环数',
        question: '未知物分子式为 C₇H₈O₃，其 ¹³C 谱在 196.6 ppm 有 1 个酮羰基峰，133.8 与 168.2 ppm 有 1 对烯碳峰，其余均为饱和碳。该分子含有几个环？',
        options: ['(a) 0 个环 (开链)', '(b) 1 个环', '(c) 2 个环 (双环体系)', '(d) 3 个环'],
        answer: 2,
        explanation: '由 Eq. 1.2 计算总不饱和度 Ω = 7 + 1 − 8/2 = 4。¹³C 谱低场区确认 1 个 C=O (Ω=1) 与 1 个 C=C (Ω=1)，合计 2 个双键不饱和度，因此剩余环数 = 4 − 2 = 2（即 Ning 例 6.1 的双环结构）！',
        loadAction: { tab: 'tab-elucidate' }
      },
      {
        id: 'ning-q4',
        chapter: 'Ning (2011) · Ch. 3.3–3.4 HSQC & HMBC 实战',
        question: '在 2D HMBC 谱中，若某条 ¹³C 水平线上对称出现一对位于 δ_H 两侧、间距约 130 Hz 的相关峰，这最可能代表什么？',
        options: [
          '(a) 两个不同质子的 ³J 长程相关',
          '(b) 未被完全抑制的直接键连 ¹J_CH 突破伪影双峰（应识别并排除）',
          '(c) 溶剂峰折叠',
          '(d) 季碳的远程耦合'
        ],
        answer: 1,
        explanation: '据 Ning Sec. 3.4 (p. 76) 与例 6.1 (Table 6.2)：HMBC 中残留的 ¹J_CH 信号会沿 F₂ 方向以 δ_H 为中心裂分为间距等于 ¹J_CH (~125–160 Hz) 的对称双峰，必须与真正对齐在 δ_H 中心的远程相关峰区分！',
        loadAction: { tab: 'tab-2d', caseId: 'ning_ex6_1', exp: 'HMBC' }
      }
    );
  }
})(window);
