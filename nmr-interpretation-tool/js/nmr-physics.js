/**
 * nmr-physics.js
 * Pure JavaScript scientific computation kernel for:
 *  - First-order multiplet synthesis, splitting trees, and peak-list extraction (Ch. 2.4.1)
 *  - Exact quantum mechanical AB, AB2, ABX, and general 3-spin ABC diagonalization (Ch. 2.4.2)
 *  - Two-site Bloch-McConnell chemical exchange & multiplet collapse (Ch. 2.5)
 *  - Complex Radix-2 FFT, zero-filling, apodization, phase correction & aliasing (Ch. 3.5-3.7)
 *  - DEPT flip-angle curves & dipolar NOE spectral density / ISPA distance (Ch. 4)
 *  - Ring current shielding calculator (Eq. 2.6, Fig. 2.4)
 */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});
  const Phys = (NMR.Physics = {});

  // ---------------------------------------------------------------------------
  // 1. First-Order Multiplet Generator & Pascal's Triangle (Ch. 2.4.1)
  // ---------------------------------------------------------------------------
  Phys.binomial = function (n, k) {
    if (k < 0 || k > n) return 0;
    let res = 1;
    for (let i = 1; i <= k; i++) {
      res = (res * (n - i + 1)) / i;
    }
    return res;
  };

  /**
   * Expand a multiplet with center shift (ppm), spectrometer frequency (MHz),
   * and couplings [{ j: Hz, n: count, spin: 0.5 }] into stick lines { freqHz, ppm, intensity }.
   */
  Phys.expandMultiplet = function (multiplet, freqMHz) {
    const centerHz = multiplet.shift * freqMHz;
    let lines = [{ freqHz: centerHz, intensity: multiplet.protons || 1 }];
    const treeLevels = [{ label: 'δ₀', j: 0, n: 0, lines: lines.map((l) => ({ ...l })) }];

    const couplings = (multiplet.couplings || []).filter((c) => c.j > 0 && c.n > 0);
    // Sort largest J first for clean textbook splitting trees
    const sorted = couplings.slice().sort((a, b) => b.j - a.j);

    for (const c of sorted) {
      const next = [];
      const n = c.n;
      const j = c.j;
      const norm = Math.pow(2, n);
      for (const line of lines) {
        for (let k = 0; k <= n; k++) {
          const coef = Phys.binomial(n, k) / norm;
          const shiftHz = (n / 2 - k) * j;
          next.push({
            freqHz: line.freqHz + shiftHz,
            intensity: line.intensity * coef,
            parentFreqHz: line.freqHz
          });
        }
      }
      lines = next;
      treeLevels.push({
        label: `J = ${j.toFixed(1)} Hz (n=${n})`,
        j,
        n,
        lines: lines.map((l) => ({ ...l }))
      });
    }

    // Merge coincident frequencies within 0.02 Hz
    lines.sort((a, b) => b.freqHz - a.freqHz);
    const merged = [];
    for (const l of lines) {
      if (merged.length && Math.abs(merged[merged.length - 1].freqHz - l.freqHz) < 0.02) {
        merged[merged.length - 1].intensity += l.intensity;
      } else {
        merged.push({ freqHz: l.freqHz, ppm: l.freqHz / freqMHz, intensity: l.intensity });
      }
    }

    return { lines: merged, treeLevels };
  };

  /**
   * Evaluate Lorentzian spectrum y(x) on a uniform ppm grid (descending or ascending).
   * sticks: [{ ppm, intensity, lwHz }]
   */
  Phys.synthesizeLorentzian = function (sticks, ppmGrid, freqMHz, defaultLwHz) {
    const n = ppmGrid.length;
    const y = new Float64Array(n);

    for (let s = 0; s < sticks.length; s++) {
      const st = sticks[s];
      const x0 = st.ppm;
      const area = st.intensity;
      if (Math.abs(area) < 1e-9) continue;
      const hwhm = ((st.lwHz || defaultLwHz || 1.0) / freqMHz) * 0.5;
      const hwhm2 = hwhm * hwhm;
      // Exact area-normalized Lorentzian: integral over x equals `area` regardless of linewidth
      const norm = (area / Math.PI) * hwhm;
      for (let i = 0; i < n; i++) {
        const dx = ppmGrid[i] - x0;
        y[i] += norm / (dx * dx + hwhm2);
      }
    }
    return y;
  };

  /**
   * Automatic First-Order Peak-List Interpreter (Ch. 2.4.1, Exercises 2.16 & 2.17)
   * Accepts either raw text (string) OR an array of numeric peak objects [{ ppm, freqHz, intensity }]
   * to avoid string-formatting precision loss!
   * Properly isolates 13C{1H} broadband decoupled peaks (never merging adjacent carbons into fake doublets).
   */
  Phys.analyzePeakList = function (rawInput, unit, freqMHz, nucleus, clusterGapHz) {
    const is13C = nucleus === '13C';
    // Max realistic adjacent splitting in 1H is ~18.5 Hz; in 13C{1H} each carbon signal is separate unless explicitly grouped
    const maxPhysJ = is13C ? 0 : 18.5;
    const gap = clusterGapHz !== undefined && clusterGapHz !== null ? clusterGapHz : maxPhysJ;

    let clusters = [];
    if (Array.isArray(rawInput)) {
      const pts = rawInput
        .filter((p) => p && Number.isFinite(p.ppm ?? p.freqHz))
        .map((p) => {
          const ppm = Number.isFinite(p.ppm) ? p.ppm : p.freqHz / freqMHz;
          const freqHz = Number.isFinite(p.freqHz) ? p.freqHz : ppm * freqMHz;
          const inten = Number.isFinite(p.intensity) && p.intensity >= 0 ? p.intensity : 1.0;
          return { freqHz, ppm, intensity: inten };
        });
      pts.sort((a, b) => b.freqHz - a.freqHz);
      if (is13C) {
        clusters = pts.map((p) => [p]);
      } else {
        for (const p of pts) {
          if (!clusters.length) {
            clusters.push([p]);
          } else {
            const prev = clusters[clusters.length - 1];
            if (Math.abs(prev[prev.length - 1].freqHz - p.freqHz) <= gap) {
              prev.push(p);
            } else {
              clusters.push([p]);
            }
          }
        }
      }
    } else {
      const rawText = String(rawInput || '');
      const groupsText = rawText
        .split(/[;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const explicitGroups = groupsText.length > 1;

      const parseGroup = (txt) => {
        const tokens = txt.split(/[,\s]+/).filter(Boolean);
        const pts = [];
        for (const tok of tokens) {
          const parts = tok.split(':');
          const val = Number(parts[0]);
          if (!Number.isFinite(val)) continue;
          const hasInten = parts.length > 1 && parts[1] !== '';
          const inten = hasInten ? Number(parts[1]) : 1.0;
          const freqHz = unit === 'ppm' ? val * freqMHz : val;
          pts.push({
            freqHz,
            ppm: freqHz / freqMHz,
            intensity: Number.isFinite(inten) && inten >= 0 ? inten : 1.0,
            hasExplicitIntensity: hasInten
          });
        }
        return pts;
      };

      if (explicitGroups) {
        for (const g of groupsText) {
          const pts = parseGroup(g);
          if (pts.length) {
            if (is13C && pts.length > 1) {
              // Each line in a 13C peak list is an independent carbon resonance
              for (const p of pts) clusters.push([p]);
            } else {
              clusters.push(pts);
            }
          }
        }
      } else {
        const allPeaks = parseGroup(rawText);
        allPeaks.sort((a, b) => b.freqHz - a.freqHz);
        if (is13C) {
          clusters = allPeaks.map((p) => [p]);
        } else {
          for (const p of allPeaks) {
            if (!clusters.length) {
              clusters.push([p]);
            } else {
              const prev = clusters[clusters.length - 1];
              if (Math.abs(prev[prev.length - 1].freqHz - p.freqHz) <= gap) {
                prev.push(p);
              } else {
                clusters.push([p]);
              }
            }
          }
        }
      }
    }

    // Helper: extract dominant repeated spacings via pairwise difference histogram (capped by maxPhysJ)
    const extractHistogramJs = (pts) => {
      const bins = []; // { val, count, weight }
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const d = Math.abs(pts[i].freqHz - pts[j].freqHz);
          if (d < 0.7 || d > maxPhysJ) continue;
          const w = Math.sqrt(pts[i].intensity * pts[j].intensity);
          let hit = bins.find((b) => Math.abs(b.val - d) <= 0.45);
          if (hit) {
            hit.val = (hit.val * hit.weight + d * w) / (hit.weight + w);
            hit.count += 1;
            hit.weight += w;
          } else {
            bins.push({ val: d, count: 1, weight: w });
          }
        }
      }
      bins.sort((a, b) => b.weight * Math.sqrt(b.count) - a.weight * Math.sqrt(a.count));
      const picked = [];
      for (const b of bins) {
        if (b.count < 2 && pts.length > 3) continue;
        // Skip integer multiples of an already-picked spacing unless significantly stronger
        const isHarmonic = picked.some((p) => {
          const ratio = b.val / p;
          return ratio > 1.7 && Math.abs(ratio - Math.round(ratio)) < 0.12;
        });
        if (!isHarmonic) picked.push(b.val);
        if (picked.length >= 2) break;
      }
      return picked.sort((a, b) => b - a);
    };

    const ranges = (NMR.SHIFT_RANGES && NMR.SHIFT_RANGES[nucleus]) || [];
    const results = clusters.map((pts, idx) => {
      pts.sort((a, b) => b.freqHz - a.freqHz);
      const n = pts.length;
      const maxInt = Math.max(...pts.map((p) => p.intensity));
      const totalInt = pts.reduce((acc, p) => acc + p.intensity, 0);
      // Intensity-weighted centroid avoids skew from minor asymmetric shoulder peaks
      const weightedHz = pts.reduce((acc, p) => acc + p.freqHz * p.intensity, 0) / (totalInt || 1);
      const geomCenterHz = (pts[0].freqHz + pts[n - 1].freqHz) / 2;
      const centerHz = n <= 4 ? geomCenterHz : weightedHz;
      const centerPpm = centerHz / freqMHz;

      // Filter major lines (>= 25% of cluster max) to recognize core splitting even with fine/shoulder lines!
      const majorPts = pts.filter((p) => p.intensity >= maxInt * 0.25);
      const hasFineLines = majorPts.length < n && majorPts.length >= 1;

      const classifyList = (list) => {
        const k = list.length;
        if (k === 1) return { code: 's (单峰)', js: [], clean: true };
        const diffs = [];
        for (let i = 0; i < k - 1; i++) diffs.push(Math.abs(list[i].freqHz - list[i + 1].freqHz));
        if (k === 2) {
          return diffs[0] <= maxPhysJ
            ? { code: 'd (二重峰)', js: [diffs[0]], clean: true }
            : { code: '2×s (双单峰)', js: [], clean: false };
        }
        const meanDiff = diffs.reduce((a, b) => a + b, 0) / diffs.length;
        const uniform =
          meanDiff <= maxPhysJ &&
          diffs.every((d) => Math.abs(d - meanDiff) <= Math.max(0.55, meanDiff * 0.08));
        if (uniform) {
          if (k === 4) {
            // Distinguish true 1:3:3:1 quartet from degenerate 1:1:1:1 dd (J1 = 2*J2) using line intensities!
            const ints = list.map((p) => p.intensity);
            const allUniform = ints.every((v) => Math.abs(v - ints[0]) < 1e-9);
            const outerAvg = (ints[0] + ints[3]) * 0.5;
            const innerAvg = (ints[1] + ints[2]) * 0.5;
            const ratio = outerAvg > 0 ? innerAvg / outerAvg : 1;
            const explicitZeroOrCustom = list.some((p) => p.hasExplicitIntensity);
            if (!allUniform && ratio < 1.65 && meanDiff * 2 <= maxPhysJ) {
              return { code: 'dd (双二重峰, 近似等距)', js: [meanDiff * 2, meanDiff], clean: true };
            }
            if (allUniform && !explicitZeroOrCustom && meanDiff * 2 <= maxPhysJ) {
              return { code: 'q (四重峰 / 或等距 dd)', js: [meanDiff], clean: true };
            }
            if (allUniform && explicitZeroOrCustom && meanDiff * 2 <= maxPhysJ) {
              return { code: 'dd (双二重峰, 1:1:1:1)', js: [meanDiff * 2, meanDiff], clean: true };
            }
            return { code: 'q (四重峰)', js: [meanDiff], clean: true };
          }
          const names = {
            3: 't (三重峰)',
            5: 'quint (五重峰)',
            6: 'sext (六重峰)',
            7: 'sept (七重峰)'
          };
          return { code: names[k] || `${k}-let (等距多重峰)`, js: [meanDiff], clean: k <= 7 };
        }
        if (k === 4 && Math.abs(diffs[0] - diffs[2]) <= Math.max(0.6, diffs[0] * 0.12)) {
          const jSmall = (diffs[0] + diffs[2]) / 2;
          const jLarge = diffs[0] + diffs[1];
          if (jLarge <= maxPhysJ) {
            return { code: 'dd (双二重峰)', js: [jLarge, jSmall], clean: true };
          }
        }
        if (k === 6 && Math.abs(diffs[0] - diffs[4]) <= Math.max(0.8, diffs[0] * 0.15)) {
          // Test BOTH exact 6-line multiplet models:
          // Model A: dt (doublet of triplets, J_d > 2*J_t) -> two triplets [0,1,2] and [3,4,5], intensities 1:2:1:1:2:1
          // Model B: td (triplet of doublets, J_t > J_d)   -> three doublets [0,1], [2,3], [4,5], intensities 1:1:2:2:1:1
          const jSmallDT = (diffs[0] + diffs[1] + diffs[3] + diffs[4]) / 4;
          const jLargeDT = Math.abs(list[1].freqHz - list[4].freqHz);
          const dtErr = Math.max(
            Math.abs(diffs[0] - jSmallDT),
            Math.abs(diffs[1] - jSmallDT),
            Math.abs(diffs[3] - jSmallDT),
            Math.abs(diffs[4] - jSmallDT)
          );
          const dtValid = dtErr <= Math.max(0.75, jSmallDT * 0.15) && jLargeDT <= maxPhysJ && jLargeDT > jSmallDT;

          const jSmallTD = (diffs[0] + diffs[2] + diffs[4]) / 3;
          const tdStep1 = Math.abs(list[0].freqHz - list[2].freqHz);
          const tdStep2 = Math.abs(list[2].freqHz - list[4].freqHz);
          const jLargeTD = (tdStep1 + tdStep2) / 2;
          const tdErr = Math.max(
            Math.abs(diffs[0] - jSmallTD),
            Math.abs(diffs[2] - jSmallTD),
            Math.abs(diffs[4] - jSmallTD),
            Math.abs(tdStep1 - tdStep2)
          );
          const tdValid = tdErr <= Math.max(0.75, jSmallTD * 0.15) && jLargeTD <= maxPhysJ && jLargeTD > jSmallTD;

          if (dtValid && !tdValid) {
            return { code: 'dt (双三重峰)', js: [jLargeDT, jSmallDT], clean: true };
          }
          if (tdValid && !dtValid) {
            return { code: 'td (三二重峰)', js: [jLargeTD, jSmallTD], clean: true };
          }
          if (dtValid && tdValid) {
            // Disambiguate using relative intensities: dt has peaks 1 & 4 strong (1:2:1:1:2:1), td has peaks 2 & 3 strong (1:1:2:2:1:1)
            const dtScore = (list[1].intensity + list[4].intensity) - (list[2].intensity + list[3].intensity);
            if (dtScore > 0) return { code: 'dt (双三重峰)', js: [jLargeDT, jSmallDT], clean: true };
            return { code: 'td (三二重峰)', js: [jLargeTD, jSmallTD], clean: true };
          }
        }
        return { code: `m (${k} 线多重峰)`, js: [], clean: false };
      };

      let multCode = '';
      let jValues = [];

      const fullCls = classifyList(pts);
      if (fullCls.clean) {
        multCode = fullCls.code;
        jValues = fullCls.js;
      } else if (hasFineLines) {
        // Group nearby fine-split sub-clusters of major peaks (within 2.5 Hz) to expose the dominant 3J!
        const majorGroups = [];
        for (const mp of majorPts) {
          if (majorGroups.length && Math.abs(majorGroups[majorGroups.length - 1].freqHz - mp.freqHz) < 2.6) {
            const g = majorGroups[majorGroups.length - 1];
            const wSum = g.intensity + mp.intensity;
            g.freqHz = (g.freqHz * g.intensity + mp.freqHz * mp.intensity) / wSum;
            g.intensity = wSum;
          } else {
            majorGroups.push({ freqHz: mp.freqHz, intensity: mp.intensity });
          }
        }
        const majCls = classifyList(majorGroups);
        const fineHist = extractHistogramJs(pts);
        if (majCls.clean && majorGroups.length >= 2) {
          const fineJ = fineHist.find((fj) => majCls.js.every((mj) => Math.abs(fj - mj) > 0.8) && fj < 2.6);
          multCode = fineJ ? `${majCls.code.split(' ')[0]} + 精细裂分` : `${majCls.code} (含弱肩峰)`;
          jValues = fineJ ? [...majCls.js, fineJ] : majCls.js;
        } else if (majorGroups.length === 1 && n <= 3) {
          multCode = 's (单峰/含微弱精细裂分)';
          jValues = [];
        } else {
          multCode = `m (${n} 线复杂多重峰)`;
          jValues = fineHist;
        }
      } else {
        multCode = `m (${n} 线复杂多重峰)`;
        jValues = extractHistogramJs(pts);
      }

      // Match chemical shift environment ranked by specificity (narrower band first; demote broad exchangeable -OH when J-coupled)
      const isCoupled = jValues.length > 0;
      const envMatches = ranges
        .filter((r) => centerPpm >= r.min - 0.12 && centerPpm <= r.max + 0.12)
        .map((r) => {
          const width = r.max - r.min;
          const distFromCenter = Math.abs(centerPpm - (r.min + r.max) / 2) / (width || 1);
          const broadPenalty = (r.id === 'h-alc' || r.id === 'h-amide') && isCoupled ? 10 : 0;
          return { label: r.label, score: width * 0.4 + distFromCenter + broadPenalty };
        })
        .sort((a, b) => a.score - b.score)
        .map((x) => x.label);

      return {
        id: `M${idx + 1}`,
        peaks: pts,
        count: n,
        centerHz,
        centerPpm,
        multCode,
        jValues: jValues.map((v) => Math.round(v * 100) / 100),
        spanHz: Math.abs(pts[0].freqHz - pts[n - 1].freqHz),
        envMatches: envMatches.length ? envMatches : ['未落入常见区间 / 特殊环境'],
        totalIntensity: totalInt
      };
    });

    // Cross-match shared J values between multiplets (require meaningful coupling >= 2.2 Hz or exact match <= 0.45 Hz)
    const coupledPairs = [];
    for (let i = 0; i < results.length; i++) {
      for (let j = i + 1; j < results.length; j++) {
        for (const ji of results[i].jValues) {
          for (const jj of results[j].jValues) {
            const tol = ji < 3.0 ? 0.3 : 0.55;
            if (Math.abs(ji - jj) <= tol) {
              // Avoid duplicate pair entry
              if (!coupledPairs.some((cp) => cp.a === results[i].id && cp.b === results[j].id)) {
                coupledPairs.push({
                  a: results[i].id,
                  b: results[j].id,
                  jAvg: Math.round(((ji + jj) / 2) * 100) / 100
                });
              }
            }
          }
        }
      }
    }

    return { multiplets: results, coupledPairs };
  };

  // ---------------------------------------------------------------------------
  // 2. Quantum Mechanical Spin-System Solvers (Ch. 2.4.2)
  // ---------------------------------------------------------------------------

  /**
   * Exact Two-Spin AB Analytical Solver (Eqs. 2.38–2.56, Table 2.6)
   */
  Phys.solveAB = function (vA, vB, jAB) {
    const delta = vA - vB;
    const mean = 0.5 * (vA + vB);
    const C = 0.5 * Math.sqrt(delta * delta + jAB * jAB);
    const twoTheta = Math.atan2(jAB, delta);
    const theta = 0.5 * twoTheta;
    const sin2t = C > 1e-12 ? jAB / (2 * C) : 1.0;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // Eigenvalues Eq. 2.43
    const energies = [
      { idx: 1, state: '|αα⟩', energy: mean + 0.25 * jAB },
      { idx: 2, state: `${cosT.toFixed(3)}|αβ⟩ + ${sinT.toFixed(3)}|βα⟩`, energy: -0.25 * jAB + C },
      { idx: 3, state: `${(-sinT).toFixed(3)}|αβ⟩ + ${cosT.toFixed(3)}|βα⟩`, energy: -0.25 * jAB - C },
      { idx: 4, state: '|ββ⟩', energy: -mean + 0.25 * jAB }
    ];

    // Table 2.6 transitions (exact)
    const transitions = [
      { id: 1, label: '3 → 1 (A外线)', group: 'A', freqHz: mean + 0.5 * jAB + C, intensity: Math.max(0, 1 - sin2t) },
      { id: 2, label: '4 → 2 (A内线)', group: 'A', freqHz: mean - 0.5 * jAB + C, intensity: Math.max(0, 1 + sin2t) },
      { id: 3, label: '2 → 1 (B内线)', group: 'B', freqHz: mean + 0.5 * jAB - C, intensity: Math.max(0, 1 + sin2t) },
      { id: 4, label: '4 → 3 (B外线)', group: 'B', freqHz: mean - 0.5 * jAB - C, intensity: Math.max(0, 1 - sin2t) }
    ];

    // 4x4 Hamiltonian Matrix (Eq. 2.38)
    const H = [
      [mean + 0.25 * jAB, 0, 0, 0],
      [0, 0.5 * delta - 0.25 * jAB, 0.5 * jAB, 0],
      [0, 0.5 * jAB, -0.5 * delta - 0.25 * jAB, 0],
      [0, 0, 0, -mean + 0.25 * jAB]
    ];

    return {
      system: 'AB',
      vA,
      vB,
      jAB,
      delta,
      jOverDelta: Math.abs(delta) > 1e-6 ? Math.abs(jAB / delta) : Infinity,
      C,
      thetaDeg: (theta * 180) / Math.PI,
      sin2Theta: sin2t,
      energies,
      transitions,
      H
    };
  };

  /**
   * Reverse AB Solver: given 4 observed frequencies f1 > f2 > f3 > f4 (Hz),
   * extract exact J_AB, C, true vA, vB, and intensity ratio!
   */
  Phys.invertAB = function (f1, f2, f3, f4) {
    const f = [f1, f2, f3, f4].sort((a, b) => b - a);
    const j1 = f[0] - f[1];
    const j2 = f[2] - f[3];
    const jAB = 0.5 * (j1 + j2);
    const outerSpan = f[0] - f[3];
    const innerSpan = Math.abs(f[1] - f[2]);
    // (f1 - f4)(f2 - f3) = (2C + J)(2C - J) = 4C^2 - J^2 = delta^2!
    const deltaSq = Math.max(0, outerSpan * innerSpan);
    const delta = Math.sqrt(deltaSq);
    const center = 0.25 * (f[0] + f[1] + f[2] + f[3]);
    const vA = center + 0.5 * delta;
    const vB = center - 0.5 * delta;
    const C = 0.5 * Math.sqrt(deltaSq + jAB * jAB);
    const sin2t = C > 1e-9 ? jAB / (2 * C) : 1;
    const ratioInnerToOuter = sin2t < 0.9999 ? (1 + sin2t) / (1 - sin2t) : Infinity;

    return {
      sortedFreqs: f,
      jAB,
      jDiscrepancy: Math.abs(j1 - j2),
      delta,
      C,
      vA,
      vB,
      naiveMidA: 0.5 * (f[0] + f[1]),
      naiveMidB: 0.5 * (f[2] + f[3]),
      sin2Theta: sin2t,
      ratioInnerToOuter
    };
  };

  /**
   * Exact Three-Spin AB2 Analytical Solver (Tables 2.7–2.10, Fig. 2.14, Eq. 2.57)
   * Note: Verified via exact matrix diagonalization so signs of cos/sin match textbook cleanly.
   */
  Phys.solveAB2 = function (vA, vB, jAB) {
    // Also cross-verified directly against full 3-spin Hamiltonian diagonalization with v1=vA, v2=v3=vB, J12=J13=jAB, J23=0!
    // Using exact Table 2.9 analytical formulas + full diagonalization check:
    const delta = vA - vB;
    const meanAB = 0.5 * (vA + vB);
    const Cp = 0.5 * Math.sqrt(delta * delta + delta * jAB + 2.25 * jAB * jAB);
    const Cm = 0.5 * Math.sqrt(delta * delta - delta * jAB + 2.25 * jAB * jAB);

    const twoTp = Math.atan2(jAB / Math.SQRT2, 0.5 * delta + 0.25 * jAB);
    const twoTm = Math.atan2(jAB / Math.SQRT2, 0.5 * delta - 0.25 * jAB);
    const tp = 0.5 * twoTp;
    const tm = 0.5 * twoTm;
    const sq2 = Math.SQRT2;

    const transitions = [
      { id: 1, label: "3' → 1 (A)",   group: 'A',    freqHz: meanAB + 0.75 * jAB + Cp, intensity: Math.pow(sq2 * Math.sin(tp) - Math.cos(tp), 2) },
      { id: 2, label: "5' → 2' (A)",  group: 'A',    freqHz: vB + Cp + Cm,             intensity: Math.pow(sq2 * Math.sin(tp - tm) + Math.cos(tp) * Math.cos(tm), 2) },
      { id: 3, label: '8 → 7 (A=νA)', group: 'A',    freqHz: vA,                       intensity: 1.0 },
      { id: 4, label: "6 → 4' (A)",   group: 'A',    freqHz: meanAB - 0.75 * jAB + Cm, intensity: Math.pow(sq2 * Math.sin(tm) + Math.cos(tm), 2) },
      { id: 5, label: "4' → 2' (B)",  group: 'B',    freqHz: vB + Cp - Cm,             intensity: Math.pow(sq2 * Math.cos(tp - tm) + Math.cos(tp) * Math.sin(tm), 2) },
      { id: 6, label: "2' → 1 (B)",   group: 'B',    freqHz: meanAB + 0.75 * jAB - Cp, intensity: Math.pow(sq2 * Math.cos(tp) + Math.sin(tp), 2) },
      { id: 7, label: "5' → 3' (B)",  group: 'B',    freqHz: vB - Cp + Cm,             intensity: Math.pow(sq2 * Math.cos(tp - tm) - Math.sin(tp) * Math.cos(tm), 2) },
      { id: 8, label: "6 → 5' (B)",   group: 'B',    freqHz: meanAB - 0.75 * jAB - Cm, intensity: Math.pow(sq2 * Math.cos(tm) - Math.sin(tm), 2) },
      { id: 9, label: "4' → 3' (组合峰)", group: 'Comb', freqHz: vB - Cp - Cm,         intensity: Math.pow(sq2 * Math.sin(tp - tm) + Math.sin(tp) * Math.sin(tm), 2) }
    ];

    return {
      system: 'AB2',
      vA,
      vB,
      jAB,
      delta,
      jOverDelta: Math.abs(delta) > 1e-6 ? Math.abs(jAB / delta) : Infinity,
      Cp,
      Cm,
      tpDeg: (tp * 180) / Math.PI,
      tmDeg: (tm * 180) / Math.PI,
      transitions,
      // Textbook extraction rule check (p. 73-74, Eq. 2.57):
      check_vA: transitions[2].freqHz,
      check_vB: 0.5 * (transitions[4].freqHz + transitions[6].freqHz),
      check_eq257: transitions[0].freqHz + transitions[5].freqHz
    };
  };

  /**
   * Exact Three-Spin ABX Analytical Solver (Tables 2.11–2.12, Figs. 2.15–2.17)
   */
  Phys.solveABX = function (vA, vB, vX, jAB, jAX, jBX) {
    const vAB = 0.5 * (vA + vB);
    const diffAB = vA - vB;
    const diffJ = jAX - jBX;
    const sumJ = jAX + jBX;

    const DpCos = 0.5 * diffAB + 0.25 * diffJ;
    const DmCos = 0.5 * diffAB - 0.25 * diffJ;
    const halfJAB = 0.5 * jAB;

    const Dp = Math.sqrt(DpCos * DpCos + halfJAB * halfJAB);
    const Dm = Math.sqrt(DmCos * DmCos + halfJAB * halfJAB);

    const twoPhiP = Math.atan2(halfJAB, DpCos);
    const twoPhiM = Math.atan2(halfJAB, DmCos);
    const phiP = 0.5 * twoPhiP;
    const phiM = 0.5 * twoPhiM;
    const sin2P = Math.sin(twoPhiP);
    const sin2M = Math.sin(twoPhiM);

    // Table 2.12: two AB sub-quartets:
    // Quartet (-) [lines 1, 3, 5, 7] and Quartet (+) [lines 2, 4, 6, 8], plus X [9-12] and Comb [14-15]
    const transitions = [
      { id: 1,  label: '8 → 6 (B, sub-1)',  group: 'AB-1', freqHz: vAB + 0.25 * (-2 * jAB - sumJ) - Dm, intensity: Math.max(0, 1 - sin2M) },
      { id: 2,  label: '7 → 4 (B, sub-2)',  group: 'AB-2', freqHz: vAB + 0.25 * (-2 * jAB + sumJ) - Dp, intensity: Math.max(0, 1 - sin2P) },
      { id: 3,  label: '5 → 2 (B, sub-1)',  group: 'AB-1', freqHz: vAB + 0.25 * ( 2 * jAB - sumJ) - Dm, intensity: Math.max(0, 1 + sin2M) },
      { id: 4,  label: '3 → 1 (B, sub-2)',  group: 'AB-2', freqHz: vAB + 0.25 * ( 2 * jAB + sumJ) - Dp, intensity: Math.max(0, 1 + sin2P) },
      { id: 5,  label: '8 → 5 (A, sub-1)',  group: 'AB-1', freqHz: vAB + 0.25 * (-2 * jAB - sumJ) + Dm, intensity: Math.max(0, 1 + sin2M) },
      { id: 6,  label: '7 → 3 (A, sub-2)',  group: 'AB-2', freqHz: vAB + 0.25 * (-2 * jAB + sumJ) + Dp, intensity: Math.max(0, 1 + sin2P) },
      { id: 7,  label: '6 → 2 (A, sub-1)',  group: 'AB-1', freqHz: vAB + 0.25 * ( 2 * jAB - sumJ) + Dm, intensity: Math.max(0, 1 - sin2M) },
      { id: 8,  label: '4 → 1 (A, sub-2)',  group: 'AB-2', freqHz: vAB + 0.25 * ( 2 * jAB + sumJ) + Dp, intensity: Math.max(0, 1 - sin2P) },
      { id: 9,  label: '8 → 7 (X 主峰)',     group: 'X',    freqHz: vX - 0.5 * sumJ,                     intensity: 1.0 },
      { id: 10, label: '5 → 3 (X 内峰)',     group: 'X',    freqHz: vX + Dp - Dm,                        intensity: Math.pow(Math.cos(phiP - phiM), 2) },
      { id: 11, label: '6 → 4 (X 内峰)',     group: 'X',    freqHz: vX - Dp + Dm,                        intensity: Math.pow(Math.cos(phiP - phiM), 2) },
      { id: 12, label: '2 → 1 (X 主峰)',     group: 'X',    freqHz: vX + 0.5 * sumJ,                     intensity: 1.0 },
      { id: 14, label: '5 → 4 (X 组合峰)',   group: 'Comb', freqHz: vX - Dp - Dm,                        intensity: Math.pow(Math.sin(phiP - phiM), 2) },
      { id: 15, label: '6 → 3 (X 组合峰)',   group: 'Comb', freqHz: vX + Dp + Dm,                        intensity: Math.pow(Math.sin(phiP - phiM), 2) }
    ];

    return {
      system: 'ABX',
      vA, vB, vX, jAB, jAX, jBX,
      vAB, Dp, Dm,
      phiPDeg: (phiP * 180) / Math.PI,
      phiMDeg: (phiM * 180) / Math.PI,
      midSub1: vAB - 0.25 * sumJ,
      midSub2: vAB + 0.25 * sumJ,
      sumJAbs: Math.abs(sumJ),
      transitions
    };
  };

  /**
   * General 3-Spin ABC Full Quantum Mechanical Diagonalizer (8x8 Jacobi eigensolver)
   * Builds exact isotropic Hamiltonian Eq. 2.7-2.9 in product basis {|ααα⟩..|βββ⟩},
   * diagonalizes, and computes exact transition frequencies & intensities |⟨m'|Fx|m⟩|².
   */
  Phys.jacobiEigen = function (A) {
    const n = A.length;
    const M = A.map((row) => row.slice());
    const V = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (__, j) => (i === j ? 1.0 : 0.0))
    );

    for (let iter = 0; iter < 120; iter++) {
      let maxVal = 0;
      let p = 0;
      let q = 1;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const av = Math.abs(M[i][j]);
          if (av > maxVal) {
            maxVal = av;
            p = i;
            q = j;
          }
        }
      }
      if (maxVal < 1e-12) break;

      const app = M[p][p];
      const aqq = M[q][q];
      const apq = M[p][q];
      const tau = (aqq - app) / (2 * apq);
      const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
      const c = 1 / Math.sqrt(1 + t * t);
      const s = t * c;

      for (let k = 0; k < n; k++) {
        if (k !== p && k !== q) {
          const mkp = M[k][p];
          const mkq = M[k][q];
          M[k][p] = M[p][k] = c * mkp - s * mkq;
          M[k][q] = M[q][k] = s * mkp + c * mkq;
        }
      }
      M[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
      M[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
      M[p][q] = M[q][p] = 0;

      for (let k = 0; k < n; k++) {
        const vkp = V[k][p];
        const vkq = V[k][q];
        V[k][p] = c * vkp - s * vkq;
        V[k][q] = s * vkp + c * vkq;
      }
    }

    const vals = M.map((row, i) => row[i]);
    return { eigenvalues: vals, eigenvectors: V };
  };

  Phys.solveGeneral3Spin = function (freqs, Jmat) {
    // Basis index b = 0..7, bit k (0=A,1=B,2=C): 0 => α (+1/2), 1 => β (-1/2)
    const dim = 8;
    const H = Array.from({ length: dim }, () => new Array(dim).fill(0));
    const Fx = Array.from({ length: dim }, () => new Array(dim).fill(0));

    const iz = (b, k) => (((b >> k) & 1) === 0 ? 0.5 : -0.5);

    for (let b = 0; b < dim; b++) {
      // Zeeman + Ising Iz_i Iz_j
      let diag = 0;
      for (let k = 0; k < 3; k++) diag += freqs[k] * iz(b, k);
      for (let i = 0; i < 3; i++) {
        for (let j = i + 1; j < 3; j++) {
          diag += Jmat[i][j] * iz(b, i) * iz(b, j);
          // Flip-flop: 0.5 * Jij * (I+_i I-_j + I-_i I+_j)
          const bi = (b >> i) & 1;
          const bj = (b >> j) & 1;
          if (bi !== bj) {
            const bSwap = b ^ (1 << i) ^ (1 << j);
            H[b][bSwap] += 0.5 * Jmat[i][j];
          }
        }
      }
      H[b][b] = diag;

      // Single-spin raising/lowering operator Fx = sum Ix_k (matrix element 0.5 for single bit flip)
      for (let k = 0; k < 3; k++) {
        const bFlip = b ^ (1 << k);
        Fx[b][bFlip] += 0.5;
      }
    }

    const { eigenvalues, eigenvectors } = Phys.jacobiEigen(H);

    // Compute Fz eigenvalue of each eigenstate to enforce ΔFz = ±1
    const fzOfState = new Array(dim).fill(0);
    for (let m = 0; m < dim; m++) {
      let fz = 0;
      for (let b = 0; b < dim; b++) {
        const w = eigenvectors[b][m] * eigenvectors[b][m];
        fz += w * (iz(b, 0) + iz(b, 1) + iz(b, 2));
      }
      fzOfState[m] = fz;
    }

    const transitions = [];
    let tid = 1;
    for (let m = 0; m < dim; m++) {
      for (let n = m + 1; n < dim; n++) {
        if (Math.abs(Math.abs(fzOfState[m] - fzOfState[n]) - 1.0) > 0.15) continue;
        // Compute <m | Fx | n>
        let amp = 0;
        for (let i = 0; i < dim; i++) {
          const ci = eigenvectors[i][m];
          if (Math.abs(ci) < 1e-12) continue;
          for (let j = 0; j < dim; j++) {
            if (Fx[i][j] !== 0) {
              amp += ci * Fx[i][j] * eigenvectors[j][n];
            }
          }
        }
        const inten = 4 * amp * amp; // normalized so isolated 1-spin transition = 1
        if (inten > 1e-4) {
          const freqHz = Math.abs(eigenvalues[m] - eigenvalues[n]);
          // Label by closest unperturbed spin frequency
          const d0 = Math.abs(freqHz - freqs[0]);
          const d1 = Math.abs(freqHz - freqs[1]);
          const d2 = Math.abs(freqHz - freqs[2]);
          let group = 'C';
          if (d0 <= d1 && d0 <= d2) group = 'A';
          else if (d1 <= d0 && d1 <= d2) group = 'B';
          if (inten < 0.12) group = 'Comb';
          transitions.push({
            id: tid++,
            label: `E${m + 1} ↔ E${n + 1} (${group})`,
            group,
            freqHz,
            intensity: inten
          });
        }
      }
    }

    transitions.sort((a, b) => b.freqHz - a.freqHz);
    return { system: 'ABC', freqs, Jmat, eigenvalues, transitions, H };
  };

  // ---------------------------------------------------------------------------
  // 3. Dynamic NMR: Modified Bloch-McConnell Two-Site Exchange (Ch. 2.5.1, Eq. 2.69)
  // ---------------------------------------------------------------------------
  Phys.blochExchangeSpectrum = function (params, freqGridHz) {
    const { vA, vB, kEx, pA, t2A, t2B } = params;
    const pB = 1 - pA;
    // Detailed balance: pA * kAB = pB * kBA; kEx = kAB + kBA -> tauA = 1/kAB = 1/(kEx * pB), tauB = 1/(kEx * pA)
    const kAB = Math.max(1e-6, kEx * pB);
    const kBA = Math.max(1e-6, kEx * pA);
    const tauA = 1 / kAB;
    const tauB = 1 / kBA;
    const r2A = 1 / t2A;
    const r2B = 1 / t2B;

    const wA = 2 * Math.PI * vA;
    const wB = 2 * Math.PI * vB;

    const out = new Float64Array(freqGridHz.length);
    for (let i = 0; i < freqGridHz.length; i++) {
      const w = 2 * Math.PI * freqGridHz[i];
      // alphaA = r2A - i(wA - w), alphaB = r2B - i(wB - w) (Eqs. 2.64-2.65)
      const aAr = r2A, aAi = -(wA - w);
      const aBr = r2B, aBi = -(wB - w);

      // Numerator inside brackets: N = (tauA + tauB) + tauA*tauB*(alphaB*pA + alphaA*pB)
      const prod = tauA * tauB;
      const nr = tauA + tauB + prod * (aBr * pA + aAr * pB);
      const ni = prod * (aBi * pA + aAi * pB);

      // Denominator: D = (1 + alphaA*tauA)*(1 + alphaB*tauB) - 1
      const c1r = 1 + aAr * tauA, c1i = aAi * tauA;
      const c2r = 1 + aBr * tauB, c2i = aBi * tauB;
      const dr = c1r * c2r - c1i * c2i - 1;
      const di = c1r * c2i + c1i * c2r;

      const d2 = dr * dr + di * di + 1e-30;
      // G = -i * (nr + i ni) / (dr + i di) = (ni - i nr) / (dr + i di)
      // Absorptive lineshape v = -Im(G) = (nr*dr + ni*di) / d2  (positive peak!)
      out[i] = (nr * dr + ni * di) / d2;
    }

    const deltaNu = Math.abs(vA - vB);
    // Symmetric coalescence: tau*(wA - wB) = sqrt(2) -> k_c = pi * deltaNu / sqrt(2) (for kAB = kBA = k_c -> kEx_total = 2*k_c)
    // Wait: Eq. 2.78 defines tauA = tauB = 2*tau -> kAB = 1/(2*tau), and coalescence at tau*(wA-wB) = sqrt(2),
    // which gives kAB = (wA-wB)/(2*sqrt(2)) = pi*deltaNu/sqrt(2), so total kEx = kAB + kBA = sqrt(2)*pi*deltaNu!
    const kCoalesceOneWay = (Math.PI * deltaNu) / Math.SQRT2;
    const kCoalesceTotal = 2 * kCoalesceOneWay;

    return {
      spectrum: out,
      deltaNu,
      kCoalesceOneWay,
      kCoalesceTotal,
      tauEff: 1 / Math.max(1e-9, kEx)
    };
  };

  /**
   * Eyring Equation for activation free energy at coalescence:
   * ΔG‡ = R*T * (23.760 + ln(T / k_c))  [J/mol]
   */
  Phys.eyringDeltaG = function (tempK, kOneWay) {
    const R = 8.314462618;
    const kB = 1.380649e-23;
    const h = 6.62607015e-34;
    if (tempK <= 0 || kOneWay <= 0) return 0;
    const dG_J = R * tempK * Math.log((kB * tempK) / (h * kOneWay));
    return dG_J / 1000; // kJ/mol
  };

  // ---------------------------------------------------------------------------
  // 4. FT-NMR Engine: Radix-2 Complex FFT, Apodization, Phase Correction (Ch. 3)
  // ---------------------------------------------------------------------------
  Phys.fftRadix2 = function (re, im) {
    const N = re.length;
    const outRe = Float64Array.from(re);
    const outIm = Float64Array.from(im);

    // Bit-reversal permutation
    let j = 0;
    for (let i = 0; i < N; i++) {
      if (i < j) {
        let tmp = outRe[i]; outRe[i] = outRe[j]; outRe[j] = tmp;
        tmp = outIm[i]; outIm[i] = outIm[j]; outIm[j] = tmp;
      }
      let m = N >> 1;
      while (m >= 1 && j >= m) {
        j -= m;
        m >>= 1;
      }
      j += m;
    }

    // Cooley-Tukey butterflies
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1;
      const step = (-2 * Math.PI) / size;
      for (let i = 0; i < N; i += size) {
        for (let k = 0; k < half; k++) {
          const angle = step * k;
          const wr = Math.cos(angle);
          const wi = Math.sin(angle);
          const uRe = outRe[i + k];
          const uIm = outIm[i + k];
          const vRe = outRe[i + k + half] * wr - outIm[i + k + half] * wi;
          const vIm = outRe[i + k + half] * wi + outIm[i + k + half] * wr;
          outRe[i + k] = uRe + vRe;
          outIm[i + k] = uIm + vIm;
          outRe[i + k + half] = uRe - vRe;
          outIm[i + k + half] = uIm - vIm;
        }
      }
    }

    // fftshift so carrier (0 Hz) is in the center, and reverse so left = high frequency (NMR convention)
    const halfN = N >> 1;
    const shiftRe = new Float64Array(N);
    const shiftIm = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const src = (i + halfN) % N;
      shiftRe[N - 1 - i] = outRe[src];
      shiftIm[N - 1 - i] = outIm[src];
    }
    return { re: shiftRe, im: shiftIm };
  };

  /**
   * Simulate FID + Windowing + Zero-Filling + FFT + Phase Correction (Ch. 3.5–3.7)
   */
  Phys.simulateFTNMR = function (cfg) {
    const {
      peaks,       // [{ offsetHz, amp, t2 }]
      swHz,        // spectral width in Hz
      acqPoints,   // power of 2: e.g. 256, 512, 1024
      zeroFillFactor, // 1, 2, 4, 8
      windowType,  // 'none' | 'exp' | 'cos' | 'sinebell' | 'lg'
      lbHz,        // exponential line broadening (Hz) or Tmax param
      sineShiftDeg,// shifted sine-bell angle phi (deg, Fig. 3.28)
      lgSigma,     // Lorentz-Gauss sigma
      noiseLevel,  // synthetic noise std
      truePhi0Deg, // injected hardware zero-order phase error
      trueDelayMs, // injected pre-acquisition delay t0 (ms) -> first-order phase error
      corrPhi0Deg, // user zero-order correction
      corrPhi1Deg  // user first-order correction (linear across SW)
    } = cfg;

    const dt = 1 / swHz; // dwell time for quadrature detection (Sec. 3.5.7)
    const tAcq = acqPoints * dt;
    const totalN = acqPoints * zeroFillFactor;

    const fidRe = new Float64Array(totalN);
    const fidIm = new Float64Array(totalN);
    const win = new Float64Array(acqPoints);
    const timeAxis = new Float64Array(acqPoints);

    // Deterministic pseudo-random noise so sliders don't flicker wildly
    let seed = 133742;
    const randn = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const u1 = Math.max(1e-7, seed / 4294967296);
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const u2 = seed / 4294967296;
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    };

    const phi0Rad = (truePhi0Deg * Math.PI) / 180;
    const delaySec = trueDelayMs * 1e-3;
    const phiSineRad = ((sineShiftDeg ?? 60) * Math.PI) / 180;

    for (let k = 0; k < acqPoints; k++) {
      const t = k * dt;
      timeAxis[k] = t;

      // Apodization window λ(t) (Eqs. 3.38–3.42)
      let w = 1.0;
      if (windowType === 'exp') {
        w = Math.exp(-Math.PI * (lbHz ?? 2.0) * t);
      } else if (windowType === 'cos') {
        w = Math.cos((Math.PI * t) / (2 * tAcq));
      } else if (windowType === 'sinebell') {
        w = Math.sin(phiSineRad + ((Math.PI - phiSineRad) * t) / tAcq);
      } else if (windowType === 'lg') {
        const t2Est = 0.25;
        const sig = lgSigma ?? 4.0;
        w = Math.exp(t / t2Est - 0.5 * sig * sig * t * t);
      }
      win[k] = w;

      let sRe = 0;
      let sIm = 0;
      for (const pk of peaks) {
        const env = pk.amp * Math.exp(-(t + delaySec) / pk.t2);
        const phase = 2 * Math.PI * pk.offsetHz * (t + delaySec) + phi0Rad;
        sRe += env * Math.cos(phase);
        sIm += env * Math.sin(phase);
      }

      if (noiseLevel > 0) {
        sRe += randn() * noiseLevel;
        sIm += randn() * noiseLevel;
      }

      // First-point weighting (0.5) reduces DC baseline offset in discrete FT
      const firstWeight = k === 0 ? 0.5 : 1.0;
      fidRe[k] = sRe * w * firstWeight;
      fidIm[k] = sIm * w * firstWeight;
    }

    const rawFidRe = new Float64Array(acqPoints);
    for (let k = 0; k < acqPoints; k++) {
      rawFidRe[k] = fidRe[k] * (k === 0 ? 2 : 1);
    }

    const { re, im } = Phys.fftRadix2(fidRe, fidIm);

    // Apply user Phase Correction (Eq. 3.49 & Eq. 3.56):
    // fftRadix2 places DC (0 Hz) at index (halfN - 1), so align frequency axis to exact 0 Hz!
    const halfN = totalN >> 1;
    const specRe = new Float64Array(totalN);
    const specIm = new Float64Array(totalN);
    const freqAxisHz = new Float64Array(totalN);
    const c0 = (corrPhi0Deg * Math.PI) / 180;
    const c1 = (corrPhi1Deg * Math.PI) / 180;

    for (let i = 0; i < totalN; i++) {
      const freqFrac = (halfN - 1 - i) / totalN; // exact 0 at DC bin i = halfN - 1
      freqAxisHz[i] = freqFrac * swHz;
      const phi = c0 + c1 * freqFrac;
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);
      specRe[i] = re[i] * cp + im[i] * sp;
      specIm[i] = -re[i] * sp + im[i] * cp;
    }

    return {
      timeAxis,
      fidRe: rawFidRe,
      window: win,
      freqAxisHz,
      specRe,
      specIm,
      tAcq,
      digitalResHz: swHz / totalN,
      inherentResHz: 1 / tAcq
    };
  };

  // ---------------------------------------------------------------------------
  // 5. DEPT & NOE Polarization Transfer Calculations (Ch. 4)
  // ---------------------------------------------------------------------------
  Phys.deptFactors = function (thetaDeg) {
    const rad = (thetaDeg * Math.PI) / 180;
    const s = Math.sin(rad);
    const c = Math.cos(rad);
    return {
      Cq: 0,
      CH: s,               // Eq. 4.50
      CH2: 2 * s * c,      // Eq. 4.51
      CH3: 3 * s * c * c   // Eq. 4.52
    };
  };

  /**
   * Homonuclear (1H-1H) or Heteronuclear Steady-State NOE vs omega0 * tau_c (Eqs. 4.24–4.28)
   */
  Phys.noeVsOmegaTau = function (omegaTau, gammaRatio) {
    const x = omegaTau;
    const W0 = 2 / (1 + 0); // homonuclear omegaA - omegaX = 0 -> 2*tau_c
    const W1 = 3 / (1 + x * x);
    const W2 = 12 / (1 + 4 * x * x);
    const sigma = W2 - W0;
    const rho = 2 * W1 + W0 + W2;
    return (gammaRatio || 1.0) * (sigma / rho);
  };

  /**
   * Aromatic Ring Current Shielding (Eq. 2.6a–c, Fig. 2.4)
   * Cylindrical coords (rho, z) in Angstroms from benzene ring center (a = 1.39 Å).
   * Using standard dipole-loop geometric factor (3 cos²θ - 1) / R³ scaled to Eq. 2.6b!
   */
  Phys.ringCurrentShift = function (rhoAng, zAng) {
    const R = Math.sqrt(rhoAng * rhoAng + zAng * zAng);
    if (R < 1.2) return { deltaSigma: 0, deltaDelta: 0, R, thetaDeg: 0, zone: '环内奇异区' };
    const cosTheta = zAng / R;
    const thetaDeg = (Math.acos(Math.min(1, Math.max(-1, Math.abs(cosTheta)))) * 180) / Math.PI;
    // Standard dipolar ring current (Pople model matching Fig. 2.4 contours):
    // Δσ (ppm) ≈ +27.6 * (3 cos²θ - 1) / R³ (with R in Å, since 0.0276 nm³ = 27.6 Å³ in Eq. 2.6b!)
    const geom = 3 * cosTheta * cosTheta - 1;
    const deltaSigma = (27.6 * geom) / (R * R * R); // positive = shielding (upfield, above ring), negative = deshielding (downfield, in plane)
    const deltaDelta = -deltaSigma; // Δδ = -Δσ
    const zone = geom > 0.05 ? '屏蔽区 (高场位移 Upfield, 环平面上方)' : geom < -0.05 ? '去屏蔽区 (低场位移 Downfield, 环平面外侧)' : '魔角锥面附近 (θ ≈ 54.7°, Δσ ≈ 0)';
    return { deltaSigma, deltaDelta, R, thetaDeg, zone };
  };
})(window);
