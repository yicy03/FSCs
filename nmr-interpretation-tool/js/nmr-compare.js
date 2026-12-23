/**
 * nmr-compare.js
 * Multi-NMR Spectrum Comparison Engine, Stacked/Overlay/Difference Canvas Renderer,
 * and Automated Peak-Change Mechanistic Root-Cause Analyzer
 * (grounded in Hosur & Kakita 2022 + Ning 2011).
 */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});
  const Cmp = (NMR.Compare = {});

  const PALETTE = ['#6d28a5', '#087e83', '#ba492e', '#2c65a2', '#a77b0e', '#775675'];

  // ---------------------------------------------------------------------------
  // 1. Helpers: Build Uniform Spectral Traces from Multiplets or Raw XY Data
  // ---------------------------------------------------------------------------
  function synthTraceFromMultiplets(multiplets, freqMHz, xMin, xMax, nPts) {
    const N = nPts || 3200;
    const xPpm = new Float64Array(N);
    for (let i = 0; i < N; i++) xPpm[i] = xMax - (i / (N - 1)) * (xMax - xMin);
    const sticks = [];
    for (const m of multiplets) {
      const exp = NMR.Physics.expandMultiplet(m, freqMHz);
      for (const l of exp.lines) {
        sticks.push({ ppm: l.ppm, intensity: l.intensity, lwHz: m.lw || 1.1 });
      }
    }
    const y = NMR.Physics.synthesizeLorentzian(sticks, xPpm, freqMHz, 1.1);
    return { xPpm, y };
  }

  function buildExchangeTrace(kEx, dnuHz, centerPpm, freqMHz, xMin, xMax, nPts) {
    const N = nPts || 1600;
    const xPpm = new Float64Array(N);
    const freqGrid = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const ppm = xMax - (i / (N - 1)) * (xMax - xMin);
      xPpm[i] = ppm;
      freqGrid[i] = (ppm - centerPpm) * freqMHz;
    }
    const res = NMR.Physics.blochExchangeSpectrum(
      { vA: +dnuHz / 2, vB: -dnuHz / 2, kEx, pA: 0.5, t2A: 0.22, t2B: 0.22 },
      freqGrid
    );
    return { xPpm, y: res.spectrum };
  }

  function buildABTrace(dA, dB, jAB, freqMHz, xMin, xMax, nPts) {
    const N = nPts || 1600;
    const xPpm = new Float64Array(N);
    for (let i = 0; i < N; i++) xPpm[i] = xMax - (i / (N - 1)) * (xMax - xMin);
    const sol = NMR.Physics.solveAB(dA * freqMHz, dB * freqMHz, jAB);
    const sticks = sol.transitions.map((t) => ({
      ppm: t.freqHz / freqMHz,
      intensity: t.intensity,
      lwHz: 1.1
    }));
    const y = NMR.Physics.synthesizeLorentzian(sticks, xPpm, freqMHz, 1.1);
    return { xPpm, y };
  }

  // Normalize trace peak height to [0, 1] for clean visual comparison
  function normalizeY(y) {
    let maxV = 1e-9;
    for (let i = 0; i < y.length; i++) if (y[i] > maxV) maxV = y[i];
    const out = new Float64Array(y.length);
    for (let i = 0; i < y.length; i++) out[i] = y[i] / maxV;
    return out;
  }

  // ---------------------------------------------------------------------------
  // 2. Curated Multi-Spectrum Research Comparison Presets (6 classic scenarios)
  // ---------------------------------------------------------------------------
  Cmp.PRESETS = [
    {
      id: 'cmp-reaction-red',
      name: '反应进程监测：对甲氧基苯甲醛 → 对甲氧基苯甲醇 (NaBH₄ 还原)',
      desc: '经典有机反应监测（0 min 原料 → 15 min 50% 转化 → 60 min 完全转化）：醛基 9.88 ppm 消失、新生成苄醇 CH₂ 4.61 ppm，同时 III 类吸电子 –CHO 变为 I 类 –CH₂OH 使邻位芳氢显著高场位移 −0.56 ppm！',
      build: () => {
        const sm = [
          { label: 'CHO', shift: 9.88, protons: 1, couplings: [], lw: 1.1 },
          { label: 'Ar-H2,6', shift: 7.83, protons: 2, couplings: [{ j: 8.6, n: 1 }], lw: 1.0 },
          { label: 'Ar-H3,5', shift: 6.99, protons: 2, couplings: [{ j: 8.6, n: 1 }], lw: 1.0 },
          { label: 'OCH₃', shift: 3.88, protons: 3, couplings: [], lw: 0.9 }
        ];
        const prod = [
          { label: 'Ar-H2,6', shift: 7.27, protons: 2, couplings: [{ j: 8.5, n: 1 }], lw: 1.0 },
          { label: 'Ar-H3,5', shift: 6.89, protons: 2, couplings: [{ j: 8.5, n: 1 }], lw: 1.0 },
          { label: 'CH₂OH', shift: 4.61, protons: 2, couplings: [], lw: 1.1 },
          { label: 'OCH₃', shift: 3.80, protons: 3, couplings: [], lw: 0.9 },
          { label: 'OH', shift: 2.15, protons: 1, couplings: [], lw: 3.5 }
        ];
        const mix = [
          ...sm.map((m) => ({ ...m, protons: m.protons * 0.5 })),
          ...prod.map((m) => ({ ...m, protons: m.protons * 0.5 }))
        ];
        const t0 = synthTraceFromMultiplets(sm, 400, 0.5, 10.6);
        const t1 = synthTraceFromMultiplets(mix, 400, 0.5, 10.6);
        const t2 = synthTraceFromMultiplets(prod, 400, 0.5, 10.6);
        return [
          { name: '0 min 原料 (对甲氧基苯甲醛)', freqMHz: 400, solvent: 'CDCl3', xPpm: t0.xPpm, y: normalizeY(t0.y) },
          { name: '15 min 反应中 (50% 转化)',     freqMHz: 400, solvent: 'CDCl3', xPpm: t1.xPpm, y: normalizeY(t1.y) },
          { name: '60 min 产物 (对甲氧基苯甲醇)', freqMHz: 400, solvent: 'CDCl3', xPpm: t2.xPpm, y: normalizeY(t2.y) }
        ];
      }
    },
    {
      id: 'cmp-d2o-acid',
      name: '活泼氢交换与酸催化坍塌：纯乙醇 vs +痕量酸(H⁺) vs +D₂O 交换',
      desc: '重现 Hosur Fig. 2.22 & Ning Sec. 1.4.5：痕量酸加速 –OH 交换使其三重峰坍塌为单峰并导致 CH₂ 从 8 线简化为 4 线四重峰；滴加 D₂O 后 –OH 峰完全消失！',
      build: () => {
        const pure = [
          { label: 'OH', shift: 4.58, protons: 1, couplings: [{ j: 5.2, n: 2 }], lw: 1.2 },
          { label: 'CH₂', shift: 3.68, protons: 2, couplings: [{ j: 7.0, n: 3 }, { j: 5.2, n: 1 }], lw: 0.9 },
          { label: 'CH₃', shift: 1.22, protons: 3, couplings: [{ j: 7.0, n: 2 }], lw: 0.9 }
        ];
        const acid = [
          { label: 'OH', shift: 5.12, protons: 1, couplings: [], lw: 2.2 },
          { label: 'CH₂', shift: 3.68, protons: 2, couplings: [{ j: 7.0, n: 3 }], lw: 0.9 },
          { label: 'CH₃', shift: 1.22, protons: 3, couplings: [{ j: 7.0, n: 2 }], lw: 0.9 }
        ];
        const d2o = [
          { label: 'HDO', shift: 4.79, protons: 0.4, couplings: [], lw: 2.5 },
          { label: 'CH₂', shift: 3.68, protons: 2, couplings: [{ j: 7.0, n: 3 }], lw: 0.9 },
          { label: 'CH₃', shift: 1.22, protons: 3, couplings: [{ j: 7.0, n: 2 }], lw: 0.9 }
        ];
        const t0 = synthTraceFromMultiplets(pure, 400, 0.5, 6.0);
        const t1 = synthTraceFromMultiplets(acid, 400, 0.5, 6.0);
        const t2 = synthTraceFromMultiplets(d2o, 400, 0.5, 6.0);
        return [
          { name: '纯无水乙醇 (慢交换, OH三重峰 + CH₂八重峰)', freqMHz: 400, solvent: 'CDCl3', xPpm: t0.xPpm, y: normalizeY(t0.y) },
          { name: '+ 痕量酸 H⁺ (快交换坍塌, OH低场单峰)',      freqMHz: 400, solvent: 'CDCl3', xPpm: t1.xPpm, y: normalizeY(t1.y) },
          { name: '+ D₂O 重水振摇 (OH 消失, 仅留 HDO 4.79)',   freqMHz: 400, solvent: 'D2O',   xPpm: t2.xPpm, y: normalizeY(t2.y) }
        ];
      }
    },
    {
      id: 'cmp-ph-aniline',
      name: 'pH 质子化滴定效应：中性苯胺 (pH 9) → pH 4.6 → 苯胺盐酸盐 (pH 1)',
      desc: '经典 pH 化学位移扰动 (Ning Sec. 1.1.2.2)：中性 –NH₂ 为 II 类强 p-π 给电子基，邻/对位芳氢高场在 6.6–6.7 ppm；质子化为 –NH₃⁺ 后失去孤对电子共轭并带正电，全部芳氢剧烈低场位移 (+0.6 ~ +0.85 ppm)！',
      build: () => {
        const pH9 = [
          { label: 'Ar-m', shift: 7.15, protons: 2, couplings: [{ j: 7.8, n: 2 }], lw: 1.0 },
          { label: 'Ar-p', shift: 6.75, protons: 1, couplings: [{ j: 7.6, n: 2 }], lw: 1.0 },
          { label: 'Ar-o', shift: 6.67, protons: 2, couplings: [{ j: 8.0, n: 1 }], lw: 1.0 },
          { label: 'NH₂',  shift: 3.62, protons: 2, couplings: [], lw: 4.0 }
        ];
        const pH46 = [
          { label: 'Ar-m', shift: 7.33, protons: 2, couplings: [{ j: 7.8, n: 2 }], lw: 1.3 },
          { label: 'Ar-p', shift: 7.10, protons: 1, couplings: [{ j: 7.6, n: 2 }], lw: 1.3 },
          { label: 'Ar-o', shift: 7.05, protons: 2, couplings: [{ j: 8.0, n: 1 }], lw: 1.3 },
          { label: 'NHx',  shift: 6.20, protons: 2.5, couplings: [], lw: 9.0 }
        ];
        const pH1 = [
          { label: 'NH₃⁺', shift: 8.95, protons: 3, couplings: [], lw: 6.0 },
          { label: 'Ar-m', shift: 7.52, protons: 2, couplings: [{ j: 7.8, n: 2 }], lw: 1.0 },
          { label: 'Ar-p', shift: 7.46, protons: 1, couplings: [{ j: 7.6, n: 2 }], lw: 1.0 },
          { label: 'Ar-o', shift: 7.41, protons: 2, couplings: [{ j: 8.0, n: 1 }], lw: 1.0 }
        ];
        const t0 = synthTraceFromMultiplets(pH9, 400, 2.5, 9.8);
        const t1 = synthTraceFromMultiplets(pH46, 400, 2.5, 9.8);
        const t2 = synthTraceFromMultiplets(pH1, 400, 2.5, 9.8);
        return [
          { name: 'pH 9.0 中性苯胺 (Ph–NH₂)',       freqMHz: 400, solvent: 'DMSO', xPpm: t0.xPpm, y: normalizeY(t0.y) },
          { name: 'pH 4.6 半质子化 (快速质子交换)', freqMHz: 400, solvent: 'DMSO', xPpm: t1.xPpm, y: normalizeY(t1.y) },
          { name: 'pH 1.0 苯胺盐 (Ph–NH₃⁺)',       freqMHz: 400, solvent: 'DMSO', xPpm: t2.xPpm, y: normalizeY(t2.y) }
        ];
      }
    },
    {
      id: 'cmp-vt-exchange',
      name: '变温动态 NMR (VT-NMR)：240 K → 285 K → 300 K (合并点) → 340 K',
      desc: '重现 Hosur Ch. 2.5.1 Fig. 2.18–2.19（如 DMF 酰胺 C–N 旋转受阻）：低温呈两组尖锐甲基单峰 (2.98 & 2.82 ppm)，升温后峰展宽并相互靠拢，300 K 达合并点，340 K 锐化为平均单峰 (2.90 ppm)！',
      build: () => {
        const t240 = buildExchangeTrace(5, 64, 2.90, 400, 2.55, 3.25);
        const t285 = buildExchangeTrace(110, 64, 2.90, 400, 2.55, 3.25);
        const t300 = buildExchangeTrace(284, 64, 2.90, 400, 2.55, 3.25);
        const t340 = buildExchangeTrace(3500, 64, 2.90, 400, 2.55, 3.25);
        return [
          { name: '240 K (慢交换, k=5 s⁻¹)',      freqMHz: 400, solvent: 'CDCl3', xPpm: t240.xPpm, y: normalizeY(t240.y) },
          { name: '285 K (中慢交换展宽)',         freqMHz: 400, solvent: 'CDCl3', xPpm: t285.xPpm, y: normalizeY(t285.y) },
          { name: '300 K (合并点 Coalescence)',   freqMHz: 400, solvent: 'CDCl3', xPpm: t300.xPpm, y: normalizeY(t300.y) },
          { name: '340 K (快交换尖锐均值峰)',     freqMHz: 400, solvent: 'CDCl3', xPpm: t340.xPpm, y: normalizeY(t340.y) }
        ];
      }
    },
    {
      id: 'cmp-field-ab',
      name: '谱仪磁场强度对比：100 MHz vs 300 MHz vs 600 MHz (Hosur 习题 2.19)',
      desc: '同一样品 (δ_A=3.20, δ_B=2.95 ppm, J_AB=15 Hz) 在不同场强下：ppm 化学位移不变、J (Hz) 不变，但低场强耦合 AB 严重屋顶倾斜，升至 600 MHz 后 Δν/J 增大 6 倍，演变为标准对称一阶 AX 谱！',
      build: () => {
        const f100 = buildABTrace(3.20, 2.95, 15, 100, 2.5, 3.65);
        const f300 = buildABTrace(3.20, 2.95, 15, 300, 2.5, 3.65);
        const f600 = buildABTrace(3.20, 2.95, 15, 600, 2.5, 3.65);
        return [
          { name: '100 MHz (强耦合 AB, J/δ=0.60)', freqMHz: 100, solvent: 'CDCl3', xPpm: f100.xPpm, y: normalizeY(f100.y) },
          { name: '300 MHz (中等耦合, J/δ=0.20)',  freqMHz: 300, solvent: 'CDCl3', xPpm: f300.xPpm, y: normalizeY(f300.y) },
          { name: '600 MHz (一阶 AX, J/δ=0.10)',   freqMHz: 600, solvent: 'CDCl3', xPpm: f600.xPpm, y: normalizeY(f600.y) }
        ];
      }
    },
    {
      id: 'cmp-batch-qc',
      name: '批次质控与降解监测：纯净对照品 vs 含 25% 水解杂质批次 (Ning 例 6.2)',
      desc: '模拟制药/工业品批次对比：主成分峰位稳定不变，但老化批次在 3.53 与 4.23 ppm 处出现新杂质峰且主峰环氧次甲基 3.55 ppm 相对下降，差谱直接剥离出纯杂质信号！',
      build: () => {
        const pure = [
          { label: 'CH₂-N(a)', shift: 3.88, protons: 1, couplings: [{ j: 14.0, n: 1 }, { j: 1.6, n: 1 }], lw: 1.0 },
          { label: 'CH(epox)', shift: 3.55, protons: 1, couplings: [{ j: 4.5, n: 2 }], lw: 1.1 },
          { label: 'N-Me₃',    shift: 3.20, protons: 9, couplings: [], lw: 0.9 },
          { label: 'CH₂-N(b)', shift: 3.11, protons: 1, couplings: [{ j: 14.0, n: 1 }, { j: 8.8, n: 1 }], lw: 1.0 },
          { label: 'CH₂-O(a)', shift: 3.02, protons: 1, couplings: [{ j: 5.0, n: 1 }], lw: 1.0 },
          { label: 'CH₂-O(b)', shift: 2.75, protons: 1, couplings: [{ j: 5.0, n: 1 }], lw: 1.0 }
        ];
        const aged = [
          ...pure.map((m) => ({ ...m, protons: m.protons * 0.75 })),
          { label: 'Imp-CHOH', shift: 4.23, protons: 0.25, couplings: [{ j: 5.2, n: 2 }], lw: 1.3 },
          { label: 'Imp-CH₂OH',shift: 3.53, protons: 0.50, couplings: [{ j: 5.5, n: 1 }], lw: 1.1 },
          { label: 'Imp-CH₂N', shift: 3.40, protons: 0.50, couplings: [{ j: 6.0, n: 1 }], lw: 1.2 },
          { label: 'Imp-NMe₃', shift: 3.17, protons: 2.25, couplings: [], lw: 0.95 }
        ];
        const t0 = synthTraceFromMultiplets(pure, 400, 2.3, 4.6);
        const t1 = synthTraceFromMultiplets(aged, 400, 2.3, 4.6);
        return [
          { name: '标准对照品 (纯净主成分)',           freqMHz: 400, solvent: 'D2O', xPpm: t0.xPpm, y: normalizeY(t0.y) },
          { name: '待检批次 (含 25% 环氧水解二醇杂质)', freqMHz: 400, solvent: 'D2O', xPpm: t1.xPpm, y: normalizeY(t1.y) }
        ];
      }
    }
  ];

  // ---------------------------------------------------------------------------
  // 3. Peak Feature Extraction + Peak-Change Mechanistic Root-Cause Analyzer
  // ---------------------------------------------------------------------------
  function extractSpectrumSummary(spec) {
    const picked = NMR.JCAMP.autoPickPeaks(spec.xPpm, spec.y, {
      nucleus: '1H', freqMHz: spec.freqMHz || 400, solvent: spec.solvent || ''
    }, { thresholdRatio: 0.008, excludeSolvent: true });

    const peaks = picked.samplePeaks;
    // Measure FWHM (in Hz) around each cluster and cluster peaks within 18.5 Hz
    const str = peaks.map((p) => `${p.freqHz.toFixed(2)}:${p.intensity.toFixed(3)}`).join(', ');
    const ana = NMR.Physics.analyzePeakList(str, 'Hz', spec.freqMHz || 400, '1H');

    const clusters = ana.multiplets.map((m) => {
      // Find tallest peak in cluster to estimate local FWHM and height
      let bestP = m.peaks[0];
      for (const p of m.peaks) if (p.intensity > bestP.intensity) bestP = p;
      const halfH = bestP.intensity * 0.5;
      // Scan xPpm around bestP.ppm to measure FWHM
      const x = spec.xPpm, y = spec.y, bl = picked.baseline;
      let idx = 0, minD = Infinity;
      for (let i = 0; i < x.length; i++) {
        const d = Math.abs(x[i] - bestP.ppm);
        if (d < minD) { minD = d; idx = i; }
      }
      let l = idx, r = idx;
      while (l > 0 && y[l] - bl > halfH) l--;
      while (r < x.length - 1 && y[r] - bl > halfH) r++;
      const fwhmPpm = Math.abs(x[l] - x[r]);
      const fwhmHz = fwhmPpm * (spec.freqMHz || 400);
      return {
        id: m.id,
        ppm: m.centerPpm,
        count: m.count,
        multCode: m.multCode,
        jValues: m.jValues,
        maxInt: bestP.intensity,
        spanPpm: m.spanHz / (spec.freqMHz || 400),
        fwhmHz: Math.max(0.5, fwhmHz),
        env: m.envMatches[0] || ''
      };
    });

    return { clusters, picked };
  }

  /**
   * Compare Target Spectrum against Reference Spectrum and diagnose possible physical/chemical causes!
   */
  Cmp.analyzeChanges = function (refSpec, tgtSpec) {
    if (!refSpec || !tgtSpec) return null;
    const refSum = extractSpectrumSummary(refSpec);
    const tgtSum = extractSpectrumSummary(tgtSpec);
    const R = refSum.clusters;
    const T = tgtSum.clusters;

    // Match clusters between Ref and Target (greedy closest within 0.95 ppm, prioritizing exact matches)
    const usedT = new Set();
    const matched = [];
    const disappeared = [];
    const emerged = [];

    // Pass 1: close matches <= 0.12 ppm (same or slightly shifted)
    // Pass 2: wider shift matches <= 0.90 ppm (pH / protonation / H-bond / titration)
    const refMatched = new Set();
    for (const maxTol of [0.12, 0.90]) {
      for (let i = 0; i < R.length; i++) {
        if (refMatched.has(i)) continue;
        let bestJ = -1, bestD = maxTol;
        for (let j = 0; j < T.length; j++) {
          if (usedT.has(j)) continue;
          const d = Math.abs(R[i].ppm - T[j].ppm);
          if (d < bestD) { bestD = d; bestJ = j; }
        }
        if (bestJ >= 0) {
          refMatched.add(i);
          usedT.add(bestJ);
          const rc = R[i], tc = T[bestJ];
          const dPpm = tc.ppm - rc.ppm;
          const fwhmRatio = tc.fwhmHz / Math.max(0.5, rc.fwhmHz);
          const intRatio = tc.maxInt / Math.max(1e-6, rc.maxInt);
          const countDrop = rc.count - tc.count;

          let changeType = '基本不变';
          let tagClass = 'tag-blue';
          if (Math.abs(dPpm) >= 0.04) {
            changeType = dPpm > 0 ? `低场位移 (+${dPpm.toFixed(2)} ppm)` : `高场位移 (${dPpm.toFixed(2)} ppm)`;
            tagClass = 'tag-amber';
          } else if (fwhmRatio >= 1.75) {
            changeType = `显著展宽 (${fwhmRatio.toFixed(1)}×)`;
            tagClass = 'tag-amber';
          } else if (countDrop >= 2 && Math.abs(dPpm) < 0.03) {
            changeType = `裂分简化 (${rc.count}→${tc.count} 线)`;
            tagClass = 'tag-green';
          } else if (Math.abs(intRatio - 1) >= 0.30) {
            changeType = intRatio < 1 ? `强度下降 (${Math.round((intRatio - 1) * 100)}%)` : `强度增强 (+${Math.round((intRatio - 1) * 100)}%)`;
            tagClass = 'tag-blue';
          }
          matched.push({ ref: rc, tgt: tc, dPpm, fwhmRatio, intRatio, countDrop, changeType, tagClass });
        }
      }
    }

    for (let i = 0; i < R.length; i++) if (!refMatched.has(i)) disappeared.push(R[i]);
    for (let j = 0; j < T.length; j++) if (!usedT.has(j)) emerged.push(T[j]);

    // ---------------- Mechanistic Cause Inference Engine ----------------
    const causes = [];
    const pushCause = (title, prob, basis, text, nextAction) => {
      causes.push({ title, prob, basis, text, nextAction });
    };

    // Cause 1: Field Strength Change (different MHz, identical δ, different spanPpm)
    const isFieldChange = refSpec.freqMHz && tgtSpec.freqMHz && Math.abs(refSpec.freqMHz - tgtSpec.freqMHz) > 30;
    if (isFieldChange) {
      pushCause(
        '谱仪磁场强度 (B₀) 改变导致的二阶强耦合弱化',
        '高置信',
        'Hosur Ch. 2.4.2, Eq. 2.55 & Ning Sec. 1.3.3',
        `参比谱 (${refSpec.freqMHz} MHz) 与对比谱 (${tgtSpec.freqMHz} MHz) 磁场不同：化学位移 δ (ppm) 与 J (Hz) 保持不变，但高场下 Δν/J 成比例增大，屋顶效应减弱并向一阶裂分演进，多重峰占用的 ppm 宽度按 1/ν₀ 收缩。`,
        '比较两张谱的耦合常数时务必换算为 Hz (Δν = Δδ × ν₀)，切勿直接比较 ppm 峰距。'
      );
    }

    // Cause 2: Dynamic Exchange / Coalescence (2 peaks merge into 1 broader peak near midpoint!)
    if (disappeared.length >= 1 && matched.some((m) => m.fwhmRatio >= 1.7 || Math.abs(m.dPpm) >= 0.04)) {
      const mergedCand = matched.find((m) =>
        disappeared.some((d) => {
          const mid = 0.5 * (m.ref.ppm + d.ppm);
          return Math.abs(m.tgt.ppm - mid) < Math.abs(m.ref.ppm - d.ppm) * 0.45 && Math.abs(m.ref.ppm - d.ppm) < 1.2;
        })
      );
      if (mergedCand) {
        pushCause(
          '动态化学交换 / 构象互变趋近合并点 (Coalescence)',
          '高置信',
          'Hosur Ch. 2.5.1, Eq. 2.69 & Figs. 2.18–2.19',
          `原分离的两组峰向加权平均化学位移 (${mergedCand.tgt.ppm.toFixed(2)} ppm) 靠拢并合并（或伴随显著展宽），符合修正 Bloch-McConnell 交换方程在温度升高或交换速率 k_ex 接近合并点 k_c = πΔν/√2 时的特征行为。`,
          '可开展变温 NMR (VT-NMR) 精确测定合并温度 T_c，并用本工具「动态交换」页的 Eyring 方程计算旋转/互变能垒 ΔG‡。'
        );
      }
    }
    if (matched.some((m) => m.fwhmRatio >= 2.0) && disappeared.length === 0) {
      const broadList = matched.filter((m) => m.fwhmRatio >= 2.0);
      pushCause(
        '中速化学交换展宽 / 弛豫变快（或顺磁/黏度效应）',
        '高置信',
        'Hosur Ch. 2.5.1 Eq. 2.74 & Ch. 1.8 (1/T₂)',
        `${broadList.map((m) => `${m.ref.ppm.toFixed(2)} ppm (${m.fwhmRatio.toFixed(1)}×)`).join('、')} 半峰宽显著增大。若仅局部峰展宽，高度提示中速构象/配体结合交换 (Δ1/T₂′ = τ⁻¹) 或接近合并点；若全谱均匀展宽，则需排查匀场不佳、溶液黏度增大、样品沉淀或微量顺磁杂质。`,
        '检查溶剂峰是否同样展宽：若溶剂峰尖锐而样品峰变宽，则确认为分子内动态交换或配体结合！'
      );
    }

    // Cause 3: D2O / Active-H Exchange & Acid-Catalyzed Multiplet Collapse
    const vanishedActiveH = disappeared.filter((d) => d.ppm >= 1.0 && d.ppm <= 12.5 && (d.count <= 3 || d.fwhmHz > 2.2));
    const collapsedMult = matched.filter((m) => m.countDrop >= 2 && (Math.abs(m.dPpm) < 0.04 || m.tgt.count === 1));
    if (collapsedMult.length > 0) {
      pushCause(
        '痕量酸/碱催化活泼氢快交换导致多重峰坍塌',
        '高置信',
        'Hosur Ch. 2.5.2, Figs. 2.21–2.22',
        `${collapsedMult.map((m) => `${m.ref.ppm.toFixed(2)} ppm (${m.ref.count}线 → ${m.tgt.count}线)`).join('、')} 裂分线数明显减少（如 OH 三重峰坍塌为单峰、CH₂ 八重峰简化为四重峰）！典型原因是邻近 –OH / –NH 在痕量酸/水催化下交换加速 (k ≫ J)，导致标量耦合消失。`,
        '对比 –OH / –NH 峰是否同时低场位移或变尖；如需恢复裂分可换用无水干燥 DMSO-d₆。'
      );
    }
    if (vanishedActiveH.length > 0 && (tgtSpec.solvent === 'D2O' || tgtSpec.solvent === 'CD3OD' || emerged.some((e) => Math.abs(e.ppm - 4.79) < 0.15))) {
      pushCause(
        '重水 (D₂O) / 质子性溶剂活泼氢同位素交换消失',
        '高置信',
        'Ning Ch. 1.4.5 & Example 1.1',
        `原谱 ${vanishedActiveH.map((d) => `${d.ppm.toFixed(2)} ppm`).join('、')} 信号完全消失（并在 ~4.79 ppm 伴生 HDO 水峰），确证其为连在 O/N/S 上的活泼氢 (–OH / –NH / –COOH)。`,
        '可结合分子式与 DEPT 碳上氢数差值最终核实活泼氢个数 (Ning Sec. 2.5.4)。'
      );
    }

    // Cause 4b: Aromatic/Region Centroid Shift (catches pH protonation even when aromatic peaks coalesce/overlap!)
    const regionCentroid = (spec, lo, hi) => {
      let sw = 0, sx = 0;
      for (let i = 0; i < spec.xPpm.length; i++) {
        const p = spec.xPpm[i];
        if (p >= lo && p <= hi && spec.y[i] > 0.02) {
          sw += spec.y[i];
          sx += p * spec.y[i];
        }
      }
      return sw > 0.5 ? sx / sw : null;
    };
    const arRef = regionCentroid(refSpec, 6.4, 8.2);
    const arTgt = regionCentroid(tgtSpec, 6.4, 8.2);
    const arDelta = arRef !== null && arTgt !== null ? arTgt - arRef : 0;
    const hasBroadAcidicNew = emerged.some((e) => e.ppm >= 7.8 && e.fwhmHz >= 3.0) || matched.some((m) => m.dPpm > 1.0 && m.tgt.fwhmHz >= 3.0);
    if (!isFieldChange && arDelta >= 0.25 && (hasBroadAcidicNew || disappeared.some((d) => d.ppm >= 3.0 && d.ppm <= 5.5 && d.fwhmHz >= 2.5))) {
      pushCause(
        'pH 降低质子化 / 强氢键去屏蔽（芳胺/杂环氮质子化特征）',
        '高置信',
        'Ning Sec. 1.1.2.2–1.1.2.3 & Hosur Sec. 2.2.2',
        `芳环区质心整体向低场移动 +${arDelta.toFixed(2)} ppm (${arRef.toFixed(2)} → ${arTgt.toFixed(2)} ppm)，并伴随活泼氢宽峰显著低场位移！这是 –NH₂ → –NH₃⁺（或吡啶质子化）失去 p-π 给电子共轭并引入正电荷去屏蔽的经典谱图特征。`,
        '核查溶液 pH、是否加入酸/三氟乙酸 (TFA)；可滴加碱液中和或对照 pH 滴定曲线验证。'
      );
    }

    // Cause 4: Chemical Reaction / Functional Group Conversion
    const nonWaterEmerged = emerged.filter((e) => Math.abs(e.ppm - 4.79) > 0.15);
    if (!isFieldChange && disappeared.length >= 1 && nonWaterEmerged.length >= 1 && !causes.some((c) => c.title.includes('合并点') || c.title.includes('质子化'))) {
      const aldGone = disappeared.some((d) => d.ppm >= 9.3 && d.ppm <= 10.4);
      const ch2New = nonWaterEmerged.some((e) => e.ppm >= 4.0 && e.ppm <= 5.0);
      const specificNote = aldGone && ch2New
        ? '检测到典型醛基峰 (9.3–10.4 ppm) 消失同时在 4.0–5.0 ppm 生成新 –CH₂O– 峰，高度吻合醛还原为醇反应！伴随邻近芳氢显著高场位移（III 类吸电子基 → I 类羟甲基）。'
        : `原谱 ${disappeared.map((d) => d.ppm.toFixed(2)).join(', ')} ppm 信号消耗消失，同时在 ${nonWaterEmerged.map((e) => e.ppm.toFixed(2)).join(', ')} ppm 生成新峰，表明发生了化学键断裂/生成或官能团转化。`;
      pushCause(
        '化学反应 / 官能团转化（原料消耗与新产物生成）',
        '高置信',
        'Ning Ch. 1.1.2.2 & Ch. 1.5',
        specificNote,
        '切换到「差谱模式 (Target − Ref)」可清晰分离消耗峰（负峰红）与新生成峰（正峰绿），并用积分比定量计算反应转化率！'
      );
    }

    // Cause 5: pH / Protonation / Electronic Environment Shift (coherent downfield or upfield drift!)
    const bigShifts = matched.filter((m) => Math.abs(m.dPpm) >= 0.15);
    if (!isFieldChange && bigShifts.length >= 2 && !causes.some((c) => c.title.includes('质子化'))) {
      const allDown = bigShifts.every((m) => m.dPpm > 0);
      const allUp = bigShifts.every((m) => m.dPpm < 0);
      if (allDown) {
        pushCause(
          'pH 降低质子化 / 强氢键形成 / 电子云吸电子去屏蔽',
          '高置信',
          'Ning Sec. 1.1.2.2–1.1.2.3 & Hosur Sec. 2.2.2',
          `多组信号（${bigShifts.map((m) => `${m.ref.ppm.toFixed(2)}→${m.tgt.ppm.toFixed(2)} (+${m.dPpm.toFixed(2)})`).join('；')}）呈一致显著低场位移！常见于胺/吡啶等碱性基团质子化（如 –NH₂ → –NH₃⁺ 失去 p-π 给电子共轭并引入正电荷）、羧酸成盐前酸化、金属配位或强氢键去屏蔽。`,
          '核查样品溶液 pH 或是否引入酸/金属离子；结合 2D HSQC 可追踪大位移峰的一一对应关系。'
        );
      } else if (allUp) {
        pushCause(
          '去质子化 / 取代基由吸电子转为给电子 / 芳环溶剂各向异性屏蔽',
          '高置信',
          'Ning Sec. 1.1.2.2 & Hosur Eq. 2.6',
          `多组信号（${bigShifts.map((m) => `${m.ref.ppm.toFixed(2)}→${m.tgt.ppm.toFixed(2)} (${m.dPpm.toFixed(2)})`).join('；')}）一致显著高场位移，表明局部电子云密度增加（如去质子化、强吸电子羰基被还原，或换用了 C₆D₆ 等芳环屏蔽溶剂）。`,
          '确认两张谱图的测定溶剂是否一致 (Ning Sec. 1.5.1)，并在结构画板页检验取代基改变后的预测位移。'
        );
      }
    }

    // Cause 6: Uniform tiny shift -> Reference calibration drift / Solvent switch
    const allDrifts = matched.map((m) => m.dPpm);
    if (allDrifts.length >= 2) {
      const meanDrift = allDrifts.reduce((a, b) => a + b, 0) / allDrifts.length;
      const spread = Math.max(...allDrifts) - Math.min(...allDrifts);
      if (Math.abs(meanDrift) >= 0.02 && Math.abs(meanDrift) <= 0.14 && spread < 0.025) {
        pushCause(
          '化学位移定标漂移 (TMS/溶剂零点偏差) 或溶剂极性微调',
          '中置信',
          'Ning Sec. 1.1.2.3 & 1.5.1',
          `全部匹配峰呈现高度一致的平移（平均偏移 ${meanDrift >= 0 ? '+' : ''}${meanDrift.toFixed(3)} ppm，离散度仅 ${spread.toFixed(3)} ppm），极可能是两张谱图定标基准（TMS 或残余溶剂峰）存在轻微偏差，而非真实化学结构变化！`,
          '可用上方「微调偏移 (ppm)」滑块将残余溶剂峰对齐后再比较差谱。'
        );
      }
    }

    // Cause 7: Impurity / Degradation / Batch Mixture (no old peaks vanished, new extra peaks emerged!)
    if (!isFieldChange && disappeared.length === 0 && nonWaterEmerged.length >= 1) {
      const impRatioEst = (() => {
        const refMax = Math.max(...R.map((r) => r.maxInt), 1e-6);
        const newMax = Math.max(...nonWaterEmerged.map((e) => e.maxInt), 0);
        return Math.min(95, Math.round((newMax / (refMax + newMax)) * 100));
      })();
      pushCause(
        '新杂质混入 / 样品部分降解 / 批次残留物（主成分骨架保留）',
        '高置信',
        'Ning Sec. 1.5.1 & Example 6.2',
        `参比谱的主成分峰位全部保留未消失，但在 ${nonWaterEmerged.map((e) => `${e.ppm.toFixed(2)} ppm`).join('、')} 处额外出现 ${nonWaterEmerged.length} 组新信号（按峰高粗估杂质量级约 ~${impRatioEst}%），典型见于批次残留溶剂、未反应副产物或水解/氧化降解产物。`,
        '切换到「差谱模式 (Target − Ref)」即可直接提取纯净杂质谱，并参照 Ning 例 6.2 结合 HSQC 鉴定杂质结构！'
      );
    }

    // Fallback when two spectra are virtually identical
    if (!causes.length) {
      pushCause(
        '两张谱图高度一致（无显著化学结构或物理状态变化）',
        '高置信',
        'Ning Sec. 1.5.8 结构确证',
        `匹配到的 ${matched.length} 组特征峰化学位移偏差均小于 0.04 ppm、峰宽与裂分形态稳定，说明两批样品化学结构与测定条件高度一致。`,
        '可放大局部区域或切换至「差谱模式」核查是否存在极微量 (< 3%) 杂质。'
      );
    }

    return { matched, disappeared, emerged, causes, refCount: R.length, tgtCount: T.length };
  };

  // ---------------------------------------------------------------------------
  // 4. Multi-Spectrum Interactive Canvas (Stacked / Overlay / Difference)
  // ---------------------------------------------------------------------------
  class MultiSpectrumCanvas {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.spectra = []; // [{ id, name, color, visible, scale, offsetPpm, xPpm, y, freqMHz, solvent }]
      this.mode = 'stacked'; // 'stacked' | 'overlay' | 'diff'
      this.refIdx = 0;
      this.tgtIdx = 1;
      this.stackGap = 0.72;
      this.viewMin = 0;
      this.viewMax = 10;
      this.fullMin = 0;
      this.fullMax = 10;
      this.isDragging = false;
      this.dragStartX = 0;
      this.dragStartMin = 0;
      this.dragStartMax = 0;
      this.hoverX = null;
      this.hoverPpm = null;
      this.pad = { top: 26, right: 24, bottom: 38, left: 52 };
      this._bindEvents();
    }

    setSpectra(spectra, preserveZoom) {
      this.spectra = spectra;
      if (spectra.length) {
        let lo = Infinity, hi = -Infinity;
        for (const s of spectra) {
          const sLo = Math.min(s.xPpm[0], s.xPpm[s.xPpm.length - 1]);
          const sHi = Math.max(s.xPpm[0], s.xPpm[s.xPpm.length - 1]);
          if (sLo < lo) lo = sLo;
          if (sHi > hi) hi = sHi;
        }
        this.fullMin = Math.max(-0.5, lo);
        this.fullMax = Math.min(13.5, hi);
        if (!preserveZoom) {
          this.viewMin = this.fullMin;
          this.viewMax = this.fullMax;
        }
      }
      this.render();
    }

    resetZoom() {
      this.viewMin = this.fullMin;
      this.viewMax = this.fullMax;
      this.render();
    }

    _ppmToPx(ppm, plotX, plotW) {
      const span = this.viewMax - this.viewMin || 1;
      return plotX + ((this.viewMax - ppm) / span) * plotW;
    }

    _pxToPpm(px, plotX, plotW) {
      const span = this.viewMax - this.viewMin || 1;
      return this.viewMax - ((px - plotX) / (plotW || 1)) * span;
    }

    _bindEvents() {
      const c = this.canvas;
      c.style.cursor = 'grab';
      c.addEventListener('wheel', (e) => {
        e.preventDefault();
        const rect = c.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const plotW = rect.width - this.pad.left - this.pad.right;
        const center = this._pxToPpm(px, this.pad.left, plotW);
        const z = e.deltaY > 0 ? 1.18 : 0.84;
        const nMin = center - (center - this.viewMin) * z;
        const nMax = center + (this.viewMax - center) * z;
        const fullSpan = this.fullMax - this.fullMin;
        if (nMax - nMin > fullSpan * 1.4) { this.viewMin = this.fullMin; this.viewMax = this.fullMax; }
        else if (nMax - nMin > 0.04) { this.viewMin = nMin; this.viewMax = nMax; }
        this.render();
      }, { passive: false });

      c.addEventListener('mousedown', (e) => {
        const rect = c.getBoundingClientRect();
        this.isDragging = true;
        this.dragStartX = e.clientX - rect.left;
        this.dragStartMin = this.viewMin;
        this.dragStartMax = this.viewMax;
        c.style.cursor = 'grabbing';
      });
      window.addEventListener('mousemove', (e) => {
        const rect = c.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const plotW = rect.width - this.pad.left - this.pad.right;
        const inside = px >= this.pad.left && px <= rect.width - this.pad.right && py >= this.pad.top && py <= rect.height - this.pad.bottom;
        if (inside) { this.hoverX = px; this.hoverPpm = this._pxToPpm(px, this.pad.left, plotW); }
        else if (!this.isDragging) { this.hoverX = null; this.hoverPpm = null; }

        if (this.isDragging) {
          const dx = px - this.dragStartX;
          const dPpm = (dx / plotW) * (this.dragStartMax - this.dragStartMin);
          this.viewMin = this.dragStartMin + dPpm;
          this.viewMax = this.dragStartMax + dPpm;
          this.render();
        } else if (inside) {
          this.render();
        }
      });
      window.addEventListener('mouseup', () => {
        if (this.isDragging) { this.isDragging = false; c.style.cursor = 'grab'; }
      });
      c.addEventListener('dblclick', () => this.resetZoom());
    }

    // Linearly sample spectrum s at descending grid xGrid (accounting for offsetPpm)
    _sampleAt(s, ppm) {
      const target = ppm - (s.offsetPpm || 0);
      const x = s.xPpm, y = s.y, n = x.length;
      if (target > x[0] || target < x[n - 1]) return 0;
      // Binary search on descending xPpm
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (x[mid] >= target) lo = mid;
        else hi = mid;
      }
      const dx = x[lo] - x[hi] || 1e-9;
      const t = (x[lo] - target) / dx;
      return (y[lo] * (1 - t) + y[hi] * t) * (s.scale || 1);
    }

    render() {
      const c = this.canvas;
      const dpr = window.devicePixelRatio || 1;
      const rect = c.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const W = Math.round(rect.width), H = Math.round(rect.height);
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
        c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      }
      const ctx = this.ctx;
      ctx.save();
      ctx.scale(dpr, dpr);

      const bg = '#ffffff';
      const grid = '#eaf0f2';
      const axis = '#9badb9';
      const muted = '#577082';
      const text = '#1f2933';

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const pad = this.pad;
      const plotX = pad.left, plotY = pad.top;
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;

      // X ticks & grid
      const span = this.viewMax - this.viewMin || 1;
      const rawStep = span / Math.max(4, Math.floor(plotW / 85));
      const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1e-5, rawStep))));
      const ns = rawStep / mag;
      const step = (ns < 1.5 ? 1 : ns < 3.5 ? 2 : ns < 7.5 ? 5 : 10) * mag;
      const firstTick = Math.ceil(this.viewMin / step) * step;

      ctx.strokeStyle = grid;
      ctx.lineWidth = 1;
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillStyle = muted;
      ctx.textAlign = 'center';
      for (let v = firstTick; v <= this.viewMax + 1e-9; v += step) {
        const px = this._ppmToPx(v, plotX, plotW);
        if (px < plotX || px > plotX + plotW) continue;
        ctx.beginPath(); ctx.moveTo(px, plotY); ctx.lineTo(px, plotY + plotH); ctx.stroke();
        ctx.fillText(v.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0), px, plotY + plotH + 17);
      }

      // Frame
      ctx.strokeStyle = axis;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(plotX, plotY); ctx.lineTo(plotX, plotY + plotH); ctx.lineTo(plotX + plotW, plotY + plotH);
      ctx.stroke();

      ctx.fillStyle = text;
      ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(
        this.mode === 'diff'
          ? '差谱 δ (ppm) — 绿色朝上 (+): 对比谱新增/增强峰 · 红色朝下 (−): 参比谱消失/减弱峰'
          : '化学位移 δ (ppm) — 滚轮缩放 · 拖动平移 · 双击重置',
        plotX + plotW / 2,
        H - 6
      );

      const vis = this.spectra.filter((s) => s.visible !== false);
      if (!vis.length) {
        ctx.restore();
        return;
      }

      ctx.save();
      ctx.beginPath(); ctx.rect(plotX, plotY, plotW, plotH); ctx.clip();

      if (this.mode === 'diff' && this.spectra.length >= 2) {
        const refS = this.spectra[this.refIdx] || this.spectra[0];
        const tgtS = this.spectra[this.tgtIdx] || this.spectra[1];
        const N = 1600;
        const diffY = new Float64Array(N);
        let maxAbs = 1e-6;
        for (let i = 0; i < N; i++) {
          const ppm = this.viewMax - (i / (N - 1)) * span;
          const d = this._sampleAt(tgtS, ppm) - this._sampleAt(refS, ppm);
          diffY[i] = d;
          if (Math.abs(d) > maxAbs) maxAbs = Math.abs(d);
        }
        const midY = plotY + plotH * 0.5;
        ctx.strokeStyle = axis;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(plotX, midY); ctx.lineTo(plotX + plotW, midY); ctx.stroke();
        ctx.setLineDash([]);

        // Draw positive (emerald) and negative (crimson) difference fills & line
        for (let i = 1; i < N; i++) {
          const x1 = plotX + ((i - 1) / (N - 1)) * plotW;
          const x2 = plotX + (i / (N - 1)) * plotW;
          const y1 = midY - (diffY[i - 1] / (maxAbs * 1.15)) * (plotH * 0.44);
          const y2 = midY - (diffY[i] / (maxAbs * 1.15)) * (plotH * 0.44);
          ctx.strokeStyle = diffY[i] >= 0 ? '#059669' : '#dc2626';
          ctx.lineWidth = 1.65;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        }
        ctx.fillStyle = text;
        ctx.font = '600 11px ui-sans-serif, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`差谱 = [${tgtS.name}] − [${refS.name}]`, plotX + 8, plotY + 15);
      } else {
        const k = vis.length;
        const isStacked = this.mode === 'stacked';
        const traceH = isStacked ? plotH / (1 + (k - 1) * this.stackGap) * 0.86 : plotH * 0.88;

        vis.forEach((s, idx) => {
          const baseY = isStacked
            ? plotY + plotH - 10 - idx * traceH * this.stackGap
            : plotY + plotH - 12;

          // Subtle baseline in stacked mode
          if (isStacked) {
            ctx.strokeStyle = grid;
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(plotX, baseY); ctx.lineTo(plotX + plotW, baseY); ctx.stroke();
          }

          // Downsample if large real spectrum
          const ds = s.xPpm.length > 4800 ? NMR.JCAMP.downsampleMinMax(s.xPpm, s.y, 2200) : { x: s.xPpm, y: s.y };
          const off = s.offsetPpm || 0;
          const sc = s.scale || 1;
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 1.55;
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < ds.x.length; i++) {
            const ppm = ds.x[i] + off;
            if (ppm < this.viewMin - span * 0.03 || ppm > this.viewMax + span * 0.03) continue;
            const px = this._ppmToPx(ppm, plotX, plotW);
            const py = baseY - ds.y[i] * sc * traceH;
            if (!started) { ctx.moveTo(px, py); started = true; }
            else ctx.lineTo(px, py);
          }
          ctx.stroke();

          // Spectrum label badge with translucent pill on quieter side (avoids overlapping far-left aldehyde/NH peaks)
          ctx.font = '700 11px ui-sans-serif, system-ui, sans-serif';
          const lblText = `■ ${s.name}`;
          const tw = ctx.measureText(lblText).width + 10;
          const lblY = isStacked ? Math.max(plotY + 14, baseY - Math.min(traceH * 0.42, 42)) : plotY + 15 + idx * 17;
          let alignRight = false;
          if (isStacked) {
            const leftCut = this.viewMax - span * 0.34;
            const rightCut = this.viewMin + span * 0.34;
            let leftMax = 0, rightMax = 0;
            for (let i = 0; i < ds.x.length; i++) {
              const ppm = ds.x[i] + off;
              const yv = ds.y[i] * sc;
              if (ppm >= leftCut && ppm <= this.viewMax && yv > leftMax) leftMax = yv;
              if (ppm <= rightCut && ppm >= this.viewMin && yv > rightMax) rightMax = yv;
            }
            if (leftMax > 0.12 && rightMax <= leftMax) alignRight = true;
          }
          const pillX = alignRight ? plotX + plotW - tw - 8 : plotX + 6;
          ctx.fillStyle = 'rgba(255,255,255,0.90)';
          ctx.fillRect(pillX, lblY - 11, tw, 15);
          ctx.fillStyle = s.color;
          ctx.textAlign = 'left';
          ctx.fillText(lblText, pillX + 5, lblY);
        });
      }

      // Hover crosshair
      if (this.hoverX !== null && this.hoverPpm !== null) {
        ctx.strokeStyle = 'rgba(100,116,139,0.45)';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(this.hoverX, plotY); ctx.lineTo(this.hoverX, plotY + plotH); ctx.stroke();
        ctx.setLineDash([]);
        const lbl = `${this.hoverPpm.toFixed(3)} ppm`;
        ctx.font = '11px ui-monospace, monospace';
        const tw = ctx.measureText(lbl).width + 10;
        const tx = Math.min(this.hoverX + 8, plotX + plotW - tw - 4);
        ctx.fillStyle = '#2d3436';
        ctx.fillRect(tx, plotY + plotH - 22, tw, 18);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.fillText(lbl, tx + 5, plotY + plotH - 9);
      }

      ctx.restore();
      ctx.restore();
    }
  }

  Cmp.PALETTE = PALETTE;
  Cmp.normalizeY = normalizeY;
  Cmp.MultiSpectrumCanvas = MultiSpectrumCanvas;
})(window);
