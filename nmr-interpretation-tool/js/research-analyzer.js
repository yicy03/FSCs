/**
 * research-analyzer.js
 * Scientific Research NMR Interpretation & Automated Diagnosis Engine:
 *  - Confidence-scored structural motif & functional group inference from 1D spectra
 *  - Fulmer (2010) / Gottlieb (1997) Common Laboratory Solvent & Grease Impurity Screener
 *  - Quantitative NMR (qNMR) Molar Ratio / Conversion / Internal Standard Purity Calculator
 *  - Multi-Journal Publication String Formatter (ACS/JOC, RSC, Wiley/Angewandte)
 */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});
  const Res = (NMR.Research = {});

  // ---------------------------------------------------------------------------
  // 1. Fulmer et al. (Organometallics 2010, 29, 2176) Common Lab Impurities (1H ppm)
  // ---------------------------------------------------------------------------
  Res.FULMER_IMPURITIES = [
    {
      name: '乙酸乙酯 (EtOAc)',
      note: '柱层析/萃取最常见残留溶剂',
      shifts: {
        CDCl3:   [{ ppm: 4.12, m: 'q', h: 2 }, { ppm: 2.05, m: 's', h: 3 }, { ppm: 1.26, m: 't', h: 3 }],
        CD3OD:   [{ ppm: 4.09, m: 'q', h: 2 }, { ppm: 2.01, m: 's', h: 3 }, { ppm: 1.24, m: 't', h: 3 }],
        DMSO:    [{ ppm: 4.03, m: 'q', h: 2 }, { ppm: 1.99, m: 's', h: 3 }, { ppm: 1.17, m: 't', h: 3 }],
        Acetone: [{ ppm: 4.05, m: 'q', h: 2 }, { ppm: 1.97, m: 's', h: 3 }, { ppm: 1.20, m: 't', h: 3 }]
      }
    },
    {
      name: '二氯甲烷 (DCM)',
      note: '极易残留的尖锐单峰 (CH₂Cl₂)',
      shifts: {
        CDCl3:   [{ ppm: 5.30, m: 's', h: 2 }],
        CD3OD:   [{ ppm: 5.49, m: 's', h: 2 }],
        DMSO:    [{ ppm: 5.76, m: 's', h: 2 }],
        Acetone: [{ ppm: 5.63, m: 's', h: 2 }]
      }
    },
    {
      name: '丙酮 (Acetone)',
      note: '洗管/旋蒸残留单峰',
      shifts: {
        CDCl3:   [{ ppm: 2.17, m: 's', h: 6 }],
        CD3OD:   [{ ppm: 2.15, m: 's', h: 6 }],
        DMSO:    [{ ppm: 2.09, m: 's', h: 6 }],
        D2O:     [{ ppm: 2.22, m: 's', h: 6 }]
      }
    },
    {
      name: '乙醇 (EtOH)',
      note: '重结晶/反应残留 (q + t)',
      shifts: {
        CDCl3:   [{ ppm: 3.72, m: 'q', h: 2 }, { ppm: 1.25, m: 't', h: 3 }],
        CD3OD:   [{ ppm: 3.60, m: 'q', h: 2 }, { ppm: 1.18, m: 't', h: 3 }],
        DMSO:    [{ ppm: 3.44, m: 'q', h: 2 }, { ppm: 1.06, m: 't', h: 3 }],
        D2O:     [{ ppm: 3.65, m: 'q', h: 2 }, { ppm: 1.17, m: 't', h: 3 }]
      }
    },
    {
      name: '甲醇 (MeOH)',
      note: '残留单峰 (CH₃OH)',
      shifts: {
        CDCl3:   [{ ppm: 3.49, m: 's', h: 3 }],
        CD3OD:   [{ ppm: 3.34, m: 's', h: 3 }],
        DMSO:    [{ ppm: 3.16, m: 's', h: 3 }],
        D2O:     [{ ppm: 3.34, m: 's', h: 3 }]
      }
    },
    {
      name: '乙醚 (Et₂O)',
      note: '萃取/沉淀残留 (q + t)',
      shifts: {
        CDCl3:   [{ ppm: 3.48, m: 'q', h: 4 }, { ppm: 1.21, m: 't', h: 6 }],
        CD3OD:   [{ ppm: 3.49, m: 'q', h: 4 }, { ppm: 1.18, m: 't', h: 6 }],
        DMSO:    [{ ppm: 3.38, m: 'q', h: 4 }, { ppm: 1.09, m: 't', h: 6 }],
        Acetone: [{ ppm: 3.41, m: 'q', h: 4 }, { ppm: 1.11, m: 't', h: 6 }]
      }
    },
    {
      name: '四氢呋喃 (THF)',
      note: '无水反应溶剂残留 (两组对称 m)',
      shifts: {
        CDCl3:   [{ ppm: 3.76, m: 'm', h: 4 }, { ppm: 1.85, m: 'm', h: 4 }],
        CD3OD:   [{ ppm: 3.72, m: 'm', h: 4 }, { ppm: 1.87, m: 'm', h: 4 }],
        DMSO:    [{ ppm: 3.60, m: 'm', h: 4 }, { ppm: 1.76, m: 'm', h: 4 }],
        Acetone: [{ ppm: 3.63, m: 'm', h: 4 }, { ppm: 1.79, m: 'm', h: 4 }]
      }
    },
    {
      name: '正己烷 / 石油醚 (Hexane)',
      note: '过柱洗脱剂残留 (1.26 m + 0.88 t)',
      shifts: {
        CDCl3:   [{ ppm: 1.26, m: 'm', h: 8 }, { ppm: 0.88, m: 't', h: 6 }],
        CD3OD:   [{ ppm: 1.29, m: 'm', h: 8 }, { ppm: 0.90, m: 't', h: 6 }],
        DMSO:    [{ ppm: 1.25, m: 'm', h: 8 }, { ppm: 0.86, m: 't', h: 6 }]
      }
    },
    {
      name: 'N,N-二甲基甲酰胺 (DMF)',
      note: '高沸点难除溶剂 (1 CHO + 2 N-Me)',
      shifts: {
        CDCl3:   [{ ppm: 8.02, m: 's', h: 1 }, { ppm: 2.96, m: 's', h: 3 }, { ppm: 2.88, m: 's', h: 3 }],
        CD3OD:   [{ ppm: 7.97, m: 's', h: 1 }, { ppm: 2.99, m: 's', h: 3 }, { ppm: 2.86, m: 's', h: 3 }],
        DMSO:    [{ ppm: 7.95, m: 's', h: 1 }, { ppm: 2.89, m: 's', h: 3 }, { ppm: 2.73, m: 's', h: 3 }]
      }
    },
    {
      name: '乙腈 (MeCN)',
      note: 'HPLC/制备液相残留单峰',
      shifts: {
        CDCl3:   [{ ppm: 2.10, m: 's', h: 3 }],
        CD3OD:   [{ ppm: 2.03, m: 's', h: 3 }],
        DMSO:    [{ ppm: 2.07, m: 's', h: 3 }],
        D2O:     [{ ppm: 2.06, m: 's', h: 3 }]
      }
    },
    {
      name: '甲苯 (Toluene)',
      note: '芳氢区 + 2.36 ppm 苄甲基单峰',
      shifts: {
        CDCl3:   [{ ppm: 7.21, m: 'm', h: 5 }, { ppm: 2.36, m: 's', h: 3 }],
        CD3OD:   [{ ppm: 7.16, m: 'm', h: 5 }, { ppm: 2.32, m: 's', h: 3 }],
        DMSO:    [{ ppm: 7.18, m: 'm', h: 5 }, { ppm: 2.30, m: 's', h: 3 }]
      }
    },
    {
      name: '硅脂 (Silicone Grease)',
      note: '注射器/磨口真空硅脂 (0.07 s)',
      shifts: {
        CDCl3:   [{ ppm: 0.07, m: 's', h: 6 }],
        Acetone: [{ ppm: 0.13, m: 's', h: 6 }]
      }
    },
    {
      name: '三乙胺 (Et₃N)',
      note: '缚酸剂残留 (2.53 q + 1.03 t)',
      shifts: {
        CDCl3:   [{ ppm: 2.53, m: 'q', h: 6 }, { ppm: 1.03, m: 't', h: 9 }],
        CD3OD:   [{ ppm: 2.58, m: 'q', h: 6 }, { ppm: 1.05, m: 't', h: 9 }],
        DMSO:    [{ ppm: 2.43, m: 'q', h: 6 }, { ppm: 0.93, m: 't', h: 9 }]
      }
    },
    {
      name: 'BHT 稳定剂 (来自 THF/乙醚)',
      note: 'THF 浓缩后常见抗氧剂残留',
      shifts: {
        CDCl3:   [{ ppm: 6.98, m: 's', h: 2 }, { ppm: 2.27, m: 's', h: 3 }, { ppm: 1.43, m: 's', h: 18 }]
      }
    }
  ];

  function normalizeSolventKey(raw) {
    const s = (raw || '').toUpperCase();
    if (s.includes('CD3OD') || s.includes('MEOD') || s.includes('METHANOL')) return 'CD3OD';
    if (s.includes('DMSO')) return 'DMSO';
    if (s.includes('ACETONE')) return 'Acetone';
    if (s.includes('D2O')) return 'D2O';
    return 'CDCl3';
  }

  /**
   * Screen detected multiplets against Fulmer (2010) laboratory solvent/grease impurity table.
   * Requires all signature peaks for multi-peak impurities and tight tolerance (+/- 0.045 ppm)
   * plus singlet check on single-peak solvents to minimize false positives.
   */
  Res.screenLabImpurities = function (multiplets, integrals, solventRaw) {
    if (!multiplets || !multiplets.length) return [];
    const sKey = normalizeSolventKey(solventRaw);
    const hasInt = Array.isArray(integrals) && integrals.length === multiplets.length;
    const hits = [];

    for (const imp of Res.FULMER_IMPURITIES) {
      const sigs = imp.shifts[sKey];
      if (!sigs || !sigs.length) continue;

      const matched = [];
      for (const sig of sigs) {
        const cand = multiplets.find((m) => {
          const d = Math.abs(m.centerPpm - sig.ppm);
          if (d > 0.045) return false;
          // Single-peak impurity must be singlet-like (avoid flagging a complex sample multiplet)
          if (sigs.length === 1 && sig.m === 's' && m.count > 2) return false;
          return true;
        });
        if (cand) matched.push({ sig, mult: cand });
      }

      if (matched.length === sigs.length) {
        // For single-peak impurities, only flag if sub-stoichiometric or trace-like when integrals exist,
        // or exact within 0.025 ppm
        const exactness = matched.every((x) => Math.abs(x.mult.centerPpm - x.sig.ppm) <= 0.025);
        const avgInt = hasInt
          ? matched.reduce((acc, x) => acc + integrals[multiplets.indexOf(x.mult)].relIntegral / x.sig.h, 0) / matched.length
          : null;
        if (sigs.length >= 2 || exactness || (avgInt !== null && avgInt < 0.6)) {
          hits.push({
            name: imp.name,
            note: imp.note,
            solvent: sKey,
            matchedText: matched.map((x) => `${x.mult.id} (${x.mult.centerPpm.toFixed(2)} ≈ ${x.sig.ppm})`).join(' + '),
            confidence: sigs.length >= 2 ? '高匹配' : '疑似'
          });
        }
      }
    }
    return hits;
  };

  // ---------------------------------------------------------------------------
  // 2. Multi-Journal Publication String Formatter (ACS / RSC / Wiley)
  // ---------------------------------------------------------------------------
  Res.formatPublicationString = function (mults, integrals, meta, style) {
    if (!mults || !mults.length) return '';
    const hasInt = Array.isArray(integrals) && integrals.length === mults.length;
    const nuc = (meta && meta.nucleus) || '1H';
    const freq = Math.round((meta && meta.freqMHz) || 400);
    const solv = (meta && meta.solvent) || '';
    const nucSym = nuc === '13C' ? '¹³C' : '¹H';
    const st = style || 'ACS';

    const fmtMultShort = (code) => {
      const first = code.split(/[\s(]/)[0];
      return ['s', 'd', 't', 'q', 'dd', 'dt', 'td', 'dq', 'quint', 'sext', 'sept', 'm'].includes(first) ? first : 'm';
    };

    if (st === 'RSC') {
      const sym = nuc === '13C' ? 'δC' : 'δH';
      const entries = mults.map((m, i) => {
        const mShort = fmtMultShort(m.multCode);
        const hPart = hasInt ? `${Math.max(1, Math.round(integrals[i].relIntegral))}H, ` : '';
        const jPart = m.jValues.length && mShort !== 's' ? `, J ${m.jValues.map((j) => j.toFixed(1)).join(', ')}` : '';
        return `${m.centerPpm.toFixed(2)} (${hPart}${mShort}${jPart})`;
      });
      return `${sym} (${freq} MHz${solv ? '; ' + solv : ''}) ${entries.join(', ')}.`;
    }

    const entries = mults.map((m, i) => {
      const mShort = fmtMultShort(m.multCode);
      const jPart = m.jValues.length && mShort !== 's' ? `, J = ${m.jValues.map((j) => j.toFixed(1)).join(', ')} Hz` : '';
      const hPart = hasInt ? `, ${Math.max(1, Math.round(integrals[i].relIntegral))}H` : '';
      return `${m.centerPpm.toFixed(2)} (${mShort}${jPart}${hPart})`;
    });

    if (st === 'Wiley') {
      return `${nucSym} NMR (${freq} MHz${solv ? ', ' + solv : ''}): δ = ${entries.join(', ')} ppm.`;
    }
    // Default: ACS / JOC
    return `${nucSym} NMR (${freq} MHz${solv ? ', ' + solv : ''}) δ ${entries.join(', ')}.`;
  };

  // ---------------------------------------------------------------------------
  // 3. Quantitative NMR (qNMR) Molar Ratio & Internal Standard Purity Calculator
  // ---------------------------------------------------------------------------
  Res.computeQNMR = function (areaA, nHA, areaB, nHB, stdOpts) {
    if (!(areaA > 0) || !(areaB > 0) || !(nHA > 0) || !(nHB > 0)) return null;
    const normA = areaA / nHA;
    const normB = areaB / nHB;
    const molRatioAB = normA / normB;
    const molPctA = (normA / (normA + normB)) * 100;
    const molPctB = 100 - molPctA;

    let purityPct = null;
    if (stdOpts && stdOpts.mwA > 0 && stdOpts.mwB > 0 && stdOpts.massSample > 0 && stdOpts.massStd > 0) {
      const pStd = stdOpts.purityStd > 0 ? stdOpts.purityStd : 99.0;
      purityPct = molRatioAB * (stdOpts.mwA / stdOpts.mwB) * (stdOpts.massStd / stdOpts.massSample) * pStd;
    }
    return { molRatioAB, molPctA, molPctB, purityPct };
  };

  // ---------------------------------------------------------------------------
  // 4. Main Automated Diagnosis Engine
  // ---------------------------------------------------------------------------
  Res.diagnoseSpectrum = function (analysis, integrals, meta, picked, pubStyle) {
    const mults = (analysis && analysis.multiplets) || [];
    const pairs = (analysis && analysis.coupledPairs) || [];
    const nuc = (meta && meta.nucleus) || '1H';
    const solv = (meta && meta.solvent) || '';

    const findings = [];
    const warnings = [];

    if (!mults.length) {
      return { findings, warnings: ['未检测到有效样品峰，请调低寻峰阈值或检查输入数据。'], labImpurities: [], acsText: '' };
    }

    // 1. Quality / SNR / Solvent Audit
    if (picked) {
      if (picked.snr < 30) {
        warnings.push(`信噪比偏低 (SNR ≈ ${picked.snr.toFixed(0)})，建议增强累加扫描或施加指数窗函数。`);
      }
      if (picked.solventPeaks && picked.solventPeaks.length) {
        const seenSolv = new Map();
        for (const s of picked.solventPeaks) {
          if (!seenSolv.has(s.solventTag)) seenSolv.set(s.solventTag, s.ppm.toFixed(2));
        }
        const tags = Array.from(seenSolv.entries()).map(([k, v]) => `${k} (${v} ppm)`);
        findings.push({ tag: '溶剂/内标', level: 'info', text: `自动识别并剥离：${tags.join('、')}` });
      }
    }

    const hasInt = Array.isArray(integrals) && integrals.length === mults.length;
    if (hasInt) {
      const impurities = mults.filter((_, i) => integrals[i].relIntegral > 0 && integrals[i].relIntegral < 0.48);
      if (impurities.length) {
        warnings.push(
          `发现 ${impurities.length} 组亚化学计量弱峰（积分 < 0.48 H：${impurities
            .map((m) => `${m.id} @ ${m.centerPpm.toFixed(2)} ppm`)
            .join('、')}），高度提示微量杂质、残留溶剂或少量异构体。`
        );
      }
    }

    // 2. Fulmer (2010) Lab Solvent / Grease Impurity Screening
    const labImpurities = nuc === '1H' ? Res.screenLabImpurities(mults, integrals, solv) : [];
    for (const imp of labImpurities) {
      warnings.push(
        `Fulmer 实验室常见杂质命中 [${imp.confidence}]：${imp.name}（${imp.matchedText}）— ${imp.note}`
      );
    }

    if (nuc === '1H') {
      const ald = mults.filter((m) => m.centerPpm >= 9.3 && m.centerPpm <= 10.3);
      if (ald.length) {
        findings.push({ tag: '醛基 –CHO', level: 'high', text: `在 ${ald.map((m) => m.centerPpm.toFixed(2)).join(', ')} ppm 出现特征低场峰，强烈提示醛基 (–CHO)。` });
      }
      const acid = mults.filter((m) => m.centerPpm > 10.4);
      if (acid.length) {
        findings.push({ tag: '羧酸/强氢键', level: 'high', text: `在 ${acid.map((m) => m.centerPpm.toFixed(2)).join(', ')} ppm 出现极低场信号，提示 –COOH 或分子内强氢键烯醇 –OH。` });
      }

      const arom = mults.filter((m) => m.centerPpm >= 6.5 && m.centerPpm <= 8.6);
      if (arom.length) {
        const aromH = hasInt ? arom.reduce((s, m) => s + integrals[mults.indexOf(m)].relIntegral, 0) : null;
        const intRatio =
          hasInt && arom.length === 2
            ? Math.max(integrals[mults.indexOf(arom[0])].relIntegral, integrals[mults.indexOf(arom[1])].relIntegral) /
              Math.max(0.1, Math.min(integrals[mults.indexOf(arom[0])].relIntegral, integrals[mults.indexOf(arom[1])].relIntegral))
            : 1.0;
        const twoDoublets =
          arom.length === 2 &&
          intRatio <= 1.65 &&
          arom.every((m) => m.jValues.some((j) => j >= 7.2 && j <= 9.6));
        if (twoDoublets) {
          findings.push({
            tag: '对位二取代苯',
            level: 'high',
            text: `芳环区呈现两套对称邻位双重峰 (³J ≈ 8–9 Hz, ${arom.map((m) => m.centerPpm.toFixed(2)).join(' & ')} ppm)，典型 AA′BB′ 对位二取代苯特征。`
          });
        } else {
          findings.push({
            tag: '芳香环系',
            level: 'high',
            text: `6.5–8.6 ppm 检出 ${arom.length} 组芳氢信号${aromH ? `（合计约 ${aromH.toFixed(1)} H，${Math.round(aromH) === 5 ? '提示单取代苯环' : Math.round(aromH) === 4 ? '提示二取代苯环' : '提示多取代/杂芳环'}）` : ''}。`
          });
        }
      }

      const vinyl = mults.filter((m) => m.centerPpm >= 4.7 && m.centerPpm < 6.5);
      if (vinyl.length) {
        const hasTrans = vinyl.some((m) => m.jValues.some((j) => j >= 13.5 && j <= 18.0));
        const hasAllylicFine = vinyl.some((m) => m.jValues.some((j) => j >= 0.9 && j <= 2.2));
        const extra = hasTrans
          ? '存在 14–18 Hz 大偶合常数 → 明确指示反式双键 (trans-CH=CH)。'
          : hasAllylicFine
          ? '伴随 ~1.3 Hz 精细裂分 → 典型三取代烯烃与烯丙位甲基的远程 ⁴J 耦合。'
          : '可能为烯烃质子 =CH– 或缩酮/缩醛 O–CH–O 次甲基（建议结合 HSQC δ_C 判别）。';
        findings.push({ tag: '烯烃 / O-CH-O', level: 'high', text: `4.7–6.5 ppm 检出 ${vinyl.length} 组信号 (${vinyl.map((m) => m.centerPpm.toFixed(2)).join(', ')} ppm)：${extra}` });
      }

      const oxy = mults.filter((m) => m.centerPpm >= 3.2 && m.centerPpm < 4.7);
      if (oxy.length) {
        const methoxys = oxy.filter((m) => m.count === 1 && (!hasInt || Math.abs(integrals[mults.indexOf(m)].relIntegral - 3) < 0.7));
        if (methoxys.length) {
          findings.push({ tag: '甲氧基 –OCH₃', level: 'high', text: `${methoxys.map((m) => m.centerPpm.toFixed(2)).join(', ')} ppm 尖锐单峰提示 –OCH₃ (或 N–CH₃) 基团。` });
        } else {
          findings.push({ tag: '杂原子邻位 C–H', level: 'med', text: `3.2–4.7 ppm 检出 ${oxy.length} 组去屏蔽脂肪信号，提示 –O–CH₂– / –O–CH< / 羰基 α-CH 等结构单元。` });
        }
      }

      for (const cp of pairs) {
        const a = mults.find((m) => m.id === cp.a);
        const b = mults.find((m) => m.id === cp.b);
        if (!a || !b) continue;
        if (cp.jAvg >= 6.4 && cp.jAvg <= 7.8) {
          const isQ = (m) => m.multCode.startsWith('q') || m.count === 4 || (m.count >= 4 && m.count <= 6 && m.centerPpm > 3.0 && m.centerPpm < 4.7);
          const isT = (m) => m.multCode.startsWith('t') || m.count === 3;
          if ((isQ(a) && isT(b)) || (isQ(b) && isT(a))) {
            findings.push({ tag: '乙基片段 –CH₂CH₃', level: 'high', text: `${a.id} (${a.centerPpm.toFixed(2)}) 与 ${b.id} (${b.centerPpm.toFixed(2)}) 共享 ³J ≈ ${cp.jAvg} Hz 呈四重峰+三重峰，确证独立乙基片段。` });
          } else if (
            (a.centerPpm > 3.6 && a.centerPpm < 4.5 && b.centerPpm > 5.0 && b.centerPpm < 6.0) ||
            (b.centerPpm > 3.6 && b.centerPpm < 4.5 && a.centerPpm > 5.0 && a.centerPpm < 6.0)
          ) {
            findings.push({ tag: '烯丙醇片段 =CH–CH₂O', level: 'high', text: `${a.id} 与 ${b.id} 共享 ³J ≈ ${cp.jAvg} Hz，指向烯丙醇/烯丙醚单元 =CH–CH₂–O–。` });
          } else if (
            ((a.centerPpm < 1.35 && a.multCode.startsWith('d')) ||
              (b.centerPpm < 1.35 && b.multCode.startsWith('d'))) &&
            !(a.centerPpm < 1.25 && b.centerPpm < 1.25 && hasInt && integrals[mults.indexOf(a)].relIntegral > 2.2 && integrals[mults.indexOf(b)].relIntegral > 2.2)
          ) {
            findings.push({ tag: 'CH–CH₃ 耦合单元', level: 'high', text: `${a.id} (${a.centerPpm.toFixed(2)}) ↔ ${b.id} (${b.centerPpm.toFixed(2)}) 共享 ³J ≈ ${cp.jAvg} Hz，确证 –CH–CH₃ 片段。` });
          }
        }
      }

      const gemCh2 = mults.filter((m) => m.centerPpm < 4.5 && m.jValues.some((j) => j >= 12.0 && j <= 16.5));
      if (gemCh2.length) {
        findings.push({
          tag: '非对映 CH₂ (²J)',
          level: 'med',
          text: `${gemCh2.map((m) => `${m.id} (${m.centerPpm.toFixed(2)} ppm, J=${m.jValues[0]} Hz)`).join('、')} 检出 12–16 Hz 偕偶常数，提示环状或邻近手性中心的非对映异位亚甲基。`
        });
      }
    }

    const acsText = Res.formatPublicationString(mults, integrals, meta, pubStyle || 'ACS');
    return { findings, warnings, labImpurities, acsText };
  };
})(window);
