/**
 * pub-figure.js
 * Nature / Science Publication-Quality NMR Figure Generator & Interactive Studio
 * Aligned with yicy03/FSCs JV-Interpretation & XPS/IR Publication Figure architecture:
 *  - Exact journal column presets: Nature (89 / 183 mm) & Science (57 / 121 / 184 mm)
 *  - Point-based vector SVG (1 mm = 72/25.4 pt) compatible with embedded-font PDF 1.7 writer
 *  - 5 NMR publication modes: Single 1D, Stacked Multi-Spectrum, Overlay, Difference, Exp vs Predicted
 *  - Optional magnified Zoom Inset box, Integral step curve, non-overlapping δ peak callouts, solvent '*' marks
 *  - Offline exports: Editable Vector PDF (Liberation Sans), Editable SVG, 300/600/1200 dpi TIFF & PNG, Source Data CSV
 */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});
  const Pub = (NMR.PubFigure = {});

  const PT_PER_MM = 72 / 25.4;

  Pub.PRESETS = {
    N1:     { label: 'Nature · 单栏 89 mm',   width: 89,  height: 62,  journal: 'Nature' },
    N2:     { label: 'Nature · 双栏 183 mm',  width: 183, height: 105, journal: 'Nature' },
    S1:     { label: 'Science · 单栏 57 mm',  width: 57,  height: 48,  journal: 'Science' },
    S2:     { label: 'Science · 双栏 121 mm', width: 121, height: 78,  journal: 'Science' },
    S3:     { label: 'Science · 三栏 184 mm', width: 184, height: 108, journal: 'Science' },
    custom: { label: '自定义尺寸 (mm)',        width: 120, height: 75,  journal: 'Custom' }
  };

  Pub.PALETTES = {
    journal: {
      label: '期刊配色 (Journal)',
      colors: ['#1f3a5f', '#2767b4', '#d95f02', '#009585', '#7b3294', '#c51b7d', '#5b728b']
    },
    okabe: {
      label: '色觉友好 (Okabe-Ito)',
      colors: ['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#56b4e9', '#c99000', '#191919']
    },
    classic: {
      label: '经典波谱黑白 (Classic Ink)',
      colors: ['#111827', '#2767b4', '#b91c1c', '#047857', '#6b21a8', '#4b5563', '#0f766e']
    }
  };

  function escXml(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function niceStep(span, targetTicks) {
    const raw = Math.abs(span) / Math.max(2, targetTicks);
    const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, raw))));
    const norm = raw / mag;
    const mult = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10;
    return mult * mag;
  }

  function fmtTick(v, step) {
    const dec = step < 0.05 ? 2 : step < 0.99 ? 1 : 0;
    const clean = Math.abs(v) < 1e-9 ? 0 : v;
    return clean.toFixed(dec);
  }

  function csvCell(v) {
    if (v === undefined || v === null) return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    let s = String(v);
    if (/^[\s\u0000-\u001f]*[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  // Min-max envelope downsampling inside [loPpm, hiPpm] so sharp narrow NMR singlets are 100% preserved!
  function sliceAndDownsample(xPpm, y, loPpm, hiPpm, maxBins) {
    const n = xPpm.length;
    const xs = [];
    const ys = [];
    for (let i = 0; i < n; i++) {
      const x = xPpm[i];
      if (x >= loPpm && x <= hiPpm) {
        xs.push(x);
        ys.push(y[i]);
      }
    }
    const m = xs.length;
    if (m <= maxBins * 2) return { x: xs, y: ys };
    const binSize = m / maxBins;
    const outX = [];
    const outY = [];
    for (let b = 0; b < maxBins; b++) {
      const s = Math.floor(b * binSize);
      const e = Math.min(m, Math.floor((b + 1) * binSize));
      let minIdx = s, maxIdx = s, minV = ys[s], maxV = ys[s];
      for (let i = s + 1; i < e; i++) {
        if (ys[i] < minV) { minV = ys[i]; minIdx = i; }
        if (ys[i] > maxV) { maxV = ys[i]; maxIdx = i; }
      }
      if (minIdx <= maxIdx) {
        outX.push(xs[minIdx], xs[maxIdx]);
        outY.push(minV, maxV);
      } else {
        outX.push(xs[maxIdx], xs[minIdx]);
        outY.push(maxV, minV);
      }
    }
    return { x: outX, y: outY };
  }

  function sampleDescending(xPpm, y, targetPpm) {
    const n = xPpm.length;
    if (!n || targetPpm > xPpm[0] || targetPpm < xPpm[n - 1]) return 0;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xPpm[mid] >= targetPpm) lo = mid;
      else hi = mid;
    }
    const dx = xPpm[lo] - xPpm[hi] || 1e-9;
    const t = (xPpm[lo] - targetPpm) / dx;
    return y[lo] * (1 - t) + y[hi] * t;
  }

  function sanitizeTraceLabel(raw, fallback) {
    const s = String(raw || fallback || 'Spectrum').replace(/\s+/g, ' ').trim();
    return s.length > 42 ? s.slice(0, 41) + '…' : s;
  }

  function defaultXLabel(nucleus, freqMHz, solvent) {
    const sym = nucleus === '13C' ? '¹³C' : '¹H';
    const metaParts = [];
    if (freqMHz) metaParts.push(`${Math.round(freqMHz)} MHz`);
    if (solvent) metaParts.push(solvent);
    return metaParts.length
      ? `${sym} chemical shift δ (ppm) [${metaParts.join(', ')}]`
      : `${sym} chemical shift δ (ppm)`;
  }

  /**
   * Snapshot current application data into a clean read-only bundle for figure generation.
   */
  Pub.collectSnapshot = function () {
    const hook = NMR.getAppStateForFigure ? NMR.getAppStateForFigure() : null;
    if (!hook) return null;
    const { state, plot1D, plotCompare } = hook;

    // 1. Primary 1D spectrum (real experimental, manual, or preset)
    let single = null;
    if (state.dataSource1d === 'experimental' && state.realSpectrum1d) {
      const rs = state.realSpectrum1d;
      const bl = rs.picked ? rs.picked.baseline : 0;
      const yCorr = Float64Array.from(rs.y, (v) => v - bl);
      single = {
        title: rs.meta.title || 'Experimental NMR Spectrum',
        nucleus: rs.meta.nucleus || state.nucleus1d || '1H',
        freqMHz: rs.meta.freqMHz || state.freq1d || 400,
        solvent: rs.meta.solvent || '',
        xPpm: rs.xPpm,
        y: yCorr,
        multiplets: (rs.analysis && rs.analysis.multiplets) || [],
        integrals: rs.integrals || null,
        integralCurve: NMR.JCAMP.computeFullCumulativeIntegral(rs.xPpm, rs.y, bl, 1400),
        solventPeaks: (rs.picked && rs.picked.solventPeaks) || [],
        viewMin: plot1D ? (state.unit1d === 'ppm' ? plot1D.viewMin : plot1D.viewMin / (rs.meta.freqMHz || 400)) : 0,
        viewMax: plot1D ? (state.unit1d === 'ppm' ? plot1D.viewMax : plot1D.viewMax / (rs.meta.freqMHz || 400)) : 10,
        isSimulated: false
      };
    } else {
      const freq = state.freq1d || 400;
      const nuc = state.nucleus1d || '1H';
      const sticks = [];
      let title = state.preset1d ? `${state.preset1d.name} (${state.preset1d.formula})` : '1D NMR Spectrum';
      if (state.dataSource1d === 'manual' && state.customSticks1d) {
        title = `Manual ${nuc} Peak List (${freq} MHz)`;
        for (const s of state.customSticks1d.sticks) sticks.push({ ...s });
      } else if (state.preset1d) {
        for (const m of state.preset1d.multiplets) {
          if (state.d2oShake1d && m.exchangeable) continue;
          for (const l of NMR.Physics.expandMultiplet(m, freq).lines) {
            sticks.push({ ppm: l.ppm, intensity: l.intensity, lwHz: m.lw || 1.0 });
          }
        }
      }
      const pMin = nuc === '13C' ? 0 : 0;
      const pMax = nuc === '13C' ? 215 : Math.max(10.5, ...sticks.map((s) => s.ppm + 1.0));
      const N = 3600;
      const xPpm = new Float64Array(N);
      for (let i = 0; i < N; i++) xPpm[i] = pMax - (i / (N - 1)) * (pMax - pMin);
      const y = NMR.Physics.synthesizeLorentzian(sticks, xPpm, freq, nuc === '13C' ? 10 : 1.0);
      single = {
        title,
        nucleus: nuc,
        freqMHz: freq,
        solvent: state.solvent1d !== 'none' ? state.solvent1d : '',
        xPpm,
        y,
        multiplets: (state.lastAnalysis1d && state.lastAnalysis1d.multiplets) || [],
        integrals: null,
        integralCurve: NMR.JCAMP.computeFullCumulativeIntegral(xPpm, y, 0, 1400),
        solventPeaks: [],
        viewMin: plot1D ? (state.unit1d === 'ppm' ? plot1D.viewMin : plot1D.viewMin / freq) : pMin,
        viewMax: plot1D ? (state.unit1d === 'ppm' ? plot1D.viewMax : plot1D.viewMax / freq) : pMax,
        isSimulated: true
      };
    }

    // 2. Multi-spectrum compare stack
    const compareList = (state.cmpSpectra || [])
      .filter((s) => s && s.visible !== false && s.xPpm && s.y)
      .map((s) => ({
        id: s.id,
        name: s.name,
        nucleus: s.nucleus || '1H',
        freqMHz: s.freqMHz || 400,
        solvent: s.solvent || '',
        scale: s.scale || 1,
        xPpm: s.offsetPpm ? Float64Array.from(s.xPpm, (v) => v + s.offsetPpm) : s.xPpm,
        y: s.y
      }));
    const refSpec = state.cmpSpectra && state.cmpSpectra[state.cmpRefIdx];
    const tgtSpec = state.cmpSpectra && state.cmpSpectra[state.cmpTgtIdx];
    const compare = {
      traces: compareList,
      refIdx: Math.max(0, compareList.findIndex((s) => refSpec && s.id === refSpec.id)),
      tgtIdx: Math.max(0, compareList.findIndex((s) => tgtSpec && s.id === tgtSpec.id)),
      viewMin: plotCompare ? plotCompare.viewMin : 0,
      viewMax: plotCompare ? plotCompare.viewMax : 10
    };

    // 3. Experimental vs Predicted (if both exist and 1H)
    let verify = null;
    if (state.predResult && !state.predResult.empty && state.realSpectrum1d && state.realSpectrum1d.meta.nucleus === '1H') {
      const pr = state.predResult;
      const rs = state.realSpectrum1d;
      const freq = rs.meta.freqMHz || state.predFreq || 400;
      const visibleH = pr.peaks1H.filter((p) => !(state.predD2O && p.exchangeable));
      const sticks = [];
      for (const p of visibleH) {
        for (const l of NMR.Physics.expandMultiplet(p, freq).lines) {
          sticks.push({ ppm: l.ppm, intensity: l.intensity, lwHz: p.lw || 0.9 });
        }
      }
      const xMax = Math.max(10.5, ...visibleH.map((p) => p.shift + 1.0));
      const xMin = Math.min(0, ...visibleH.map((p) => p.shift - 0.5));
      const N = 3600;
      const xPpm = new Float64Array(N);
      for (let i = 0; i < N; i++) xPpm[i] = xMax - (i / (N - 1)) * (xMax - xMin);
      const yPred = NMR.Physics.synthesizeLorentzian(sticks, xPpm, freq, 0.9);
      const cmp = NMR.Predictor.comparePredictedToReal(pr, rs.analysis, rs.integrals);
      verify = {
        exp: single,
        pred: { name: `Predicted (${pr.formula})`, xPpm, y: yPred, formula: pr.formula },
        cmp
      };
    }

    return { single, compare, verify };
  };

  /**
   * Pure deterministic point-based SVG renderer for Nature/Science publication figures.
   * All coordinates and text sizes are in printer points (1 mm = 72/25.4 pt).
   */
  Pub.renderSVG = function (snapshot, cfg) {
    if (!snapshot || !snapshot.single) throw Error('No NMR spectrum available to plot.');

    const W = cfg.width * PT_PER_MM;
    const H = cfg.height * PT_PER_MM;
    const fontAxis = Number(cfg.fontAxis) || 7;
    const fontTick = Number(cfg.fontTick) || 6.5;
    const fontAnno = Number(cfg.fontAnno) || 6.0;
    const lw = Number(cfg.lw) || 0.75;
    const frameLw = Math.max(0.45, Math.min(0.75, lw * 0.75));
    const pal = (Pub.PALETTES[cfg.palette] || Pub.PALETTES.journal).colors;
    const fontFam = 'Liberation Sans, Arial, Helvetica, sans-serif';
    const warnings = [];
    const textPieces = [];

    // Journal compliance checks (matching JV-Interpretation.html)
    const presetMeta = Pub.PRESETS[cfg.preset];
    if (presetMeta && presetMeta.journal === 'Nature') {
      if (Math.max(fontAxis, fontTick, fontAnno) > 7 || Math.min(fontAxis, fontTick, fontAnno) < 5 || cfg.height > 170) {
        warnings.push('Nature 规范提示：常用字号范围为 5–7 pt，最大高度建议 ≤ 170 mm。');
      }
    }
    if (presetMeta && presetMeta.journal === 'Science' && lw < 0.5) {
      warnings.push('Science 规范提示：建议谱线与坐标轴线宽至少 0.5 pt。');
    }

    const mode = cfg.mode || 'single';
    const descending = cfg.descending !== false;
    const showBox = cfg.frame === 'box';
    const showYTicks = !!cfg.showYTicks && mode !== 'stacked' && mode !== 'verify';
    const showGrid = !!cfg.grid;
    const showPanel = (cfg.panelLetter || '').trim();

    const measureW = (t, sz, bold) =>
      NMR.FigureCodec && NMR.FigureCodec.measure
        ? NMR.FigureCodec.measure(t, sz, !!bold)
        : String(t || '').length * sz * 0.56;

    const fitLabel = (raw, maxW, sz, bold) => {
      const s = String(raw || 'Spectrum').replace(/\s+/g, ' ').trim();
      if (measureW(s, sz, bold) <= maxW) return s;
      let cut = s.length;
      while (cut > 3 && measureW(s.slice(0, cut) + '…', sz, bold) > maxW) cut--;
      return s.slice(0, Math.max(1, cut)).trimEnd() + '…';
    };

    // Margins in points (auto-size right margin for stacked right-side labels so they NEVER clip!)
    let mRight = 10;
    if (mode === 'stacked' && cfg.legendPos === 'right' && snapshot.compare.traces.length) {
      const maxNeed = Math.max(...snapshot.compare.traces.map((t, i) => measureW(sanitizeTraceLabel(t.name, `S${i + 1}`), fontAnno, true)));
      mRight = Math.min(W * 0.30, Math.max(58, maxNeed + 10));
    }
    const mLeft = (showYTicks ? 28 : 10) + (cfg.yLabel ? fontAxis + 6 : 0);
    const mTop = 8 + (showPanel ? fontAxis + 4 : 0) + (cfg.title ? fontAxis + 5 : 0);
    const mBottom = fontTick + fontAxis + 14;
    const plotX = mLeft;
    const plotY = mTop;
    const plotW = W - mLeft - mRight;
    const plotH = H - mTop - mBottom;
    if (plotW < 40 || plotH < 28) {
      throw Error('当前图幅过小，无法容纳坐标轴和文字；请增大宽高或减小字号。');
    }

    // Determine active traces & chemical shift bounds
    let xLo = Number.isFinite(cfg.xLow) ? cfg.xLow : null;
    let xHi = Number.isFinite(cfg.xHigh) ? cfg.xHigh : null;
    const refSingle = snapshot.single;
    const nuc = refSingle.nucleus || '1H';
    if (xLo === null || xHi === null) {
      if (mode === 'single') {
        const minX = Math.min(refSingle.xPpm[0], refSingle.xPpm[refSingle.xPpm.length - 1]);
        const maxX = Math.max(refSingle.xPpm[0], refSingle.xPpm[refSingle.xPpm.length - 1]);
        xLo = xLo !== null ? xLo : Math.max(nuc === '13C' ? -5 : -0.3, minX);
        xHi = xHi !== null ? xHi : Math.min(nuc === '13C' ? 225 : 10.5, maxX);
      } else if ((mode === 'stacked' || mode === 'overlay' || mode === 'diff') && snapshot.compare.traces.length) {
        const trs = snapshot.compare.traces;
        const minX = Math.min(...trs.map((t) => Math.min(t.xPpm[0], t.xPpm[t.xPpm.length - 1])));
        const maxX = Math.max(...trs.map((t) => Math.max(t.xPpm[0], t.xPpm[t.xPpm.length - 1])));
        xLo = xLo !== null ? xLo : Math.max(-0.3, minX);
        xHi = xHi !== null ? xHi : Math.min(11.0, maxX);
      } else {
        xLo = xLo !== null ? xLo : 0;
        xHi = xHi !== null ? xHi : 10;
      }
    }
    if (xLo > xHi) { const tmp = xLo; xLo = xHi; xHi = tmp; }
    if (xHi - xLo < 1e-4) throw Error('化学位移上下限区间过窄，请检查范围设置。');

    const xToPx = (ppm) => {
      const frac = descending ? (xHi - ppm) / (xHi - xLo) : (ppm - xLo) / (xHi - xLo);
      return plotX + frac * plotW;
    };

    const parts = [];
    const put = (s) => parts.push(s);
    const pushText = (x, y, txt, size, opts = {}) => {
      textPieces.push(String(txt));
      const anchor = opts.anchor || 'start';
      const weight = opts.bold ? ' font-weight="bold"' : '';
      const fill = opts.fill || '#111827';
      const rot = opts.rotate ? ` transform="rotate(${opts.rotate} ${x.toFixed(2)} ${y.toFixed(2)})"` : '';
      put(`<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-family="${fontFam}" font-size="${size.toFixed(2)}"${weight} fill="${fill}" text-anchor="${anchor}"${rot}>${escXml(txt)}</text>`);
    };

    put(`<svg xmlns="http://www.w3.org/2000/svg" width="${cfg.width}mm" height="${cfg.height}mm" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}">`);
    put(`<defs><clipPath id="nmrClipMain"><rect x="${plotX.toFixed(2)}" y="${plotY.toFixed(2)}" width="${plotW.toFixed(2)}" height="${plotH.toFixed(2)}"/></clipPath></defs>`);
    put(`<rect x="0" y="0" width="${W.toFixed(2)}" height="${H.toFixed(2)}" fill="#ffffff" stroke="none"/>`);

    // Optional panel letter ('a', 'b', 'c') in Nature/Science bold 8pt style
    if (showPanel) {
      pushText(4, fontAxis + 4, showPanel, Math.max(fontAxis + 1, 8), { bold: true, fill: '#000000' });
    }
    if (cfg.title && cfg.title.trim()) {
      pushText(plotX + plotW / 2, fontAxis + 4, cfg.title.trim(), fontAxis, { anchor: 'middle', bold: true, fill: '#111827' });
    }

    // X ticks & subtle grid
    const step = niceStep(xHi - xLo, Math.max(4, Math.floor(plotW / 32)));
    const firstTick = Math.ceil(xLo / step) * step;
    const tickLen = 2.8;
    const axisColor = '#111827';

    for (let v = firstTick; v <= xHi + step * 1e-6; v += step) {
      const px = xToPx(v);
      if (px < plotX - 0.5 || px > plotX + plotW + 0.5) continue;
      if (showGrid) {
        put(`<line x1="${px.toFixed(2)}" y1="${plotY.toFixed(2)}" x2="${px.toFixed(2)}" y2="${(plotY + plotH).toFixed(2)}" stroke="#e5e7eb" stroke-width="0.4"/>`);
      }
      put(`<line x1="${px.toFixed(2)}" y1="${(plotY + plotH).toFixed(2)}" x2="${px.toFixed(2)}" y2="${(plotY + plotH + tickLen).toFixed(2)}" stroke="${axisColor}" stroke-width="${frameLw.toFixed(2)}"/>`);
      if (showBox) {
        put(`<line x1="${px.toFixed(2)}" y1="${plotY.toFixed(2)}" x2="${px.toFixed(2)}" y2="${(plotY + tickLen).toFixed(2)}" stroke="${axisColor}" stroke-width="${frameLw.toFixed(2)}"/>`);
      }
      pushText(px, plotY + plotH + tickLen + fontTick + 1.2, fmtTick(v, step), fontTick, { anchor: 'middle', fill: '#111827' });
    }

    // Minor ticks (half-step)
    const halfStep = step / 2;
    for (let v = Math.ceil(xLo / halfStep) * halfStep; v <= xHi + halfStep * 1e-6; v += halfStep) {
      if (Math.abs(Math.round(v / step) * step - v) < halfStep * 0.1) continue;
      const px = xToPx(v);
      if (px < plotX || px > plotX + plotW) continue;
      put(`<line x1="${px.toFixed(2)}" y1="${(plotY + plotH).toFixed(2)}" x2="${px.toFixed(2)}" y2="${(plotY + plotH + tickLen * 0.55).toFixed(2)}" stroke="${axisColor}" stroke-width="${(frameLw * 0.85).toFixed(2)}"/>`);
    }

    // Helper: convert sliced trace to SVG path string
    const buildPath = (xs, ys, yMapper) => {
      const segs = [];
      for (let i = 0; i < xs.length; i++) {
        const px = xToPx(xs[i]);
        const py = yMapper(ys[i]);
        segs.push((i === 0 ? 'M' : 'L') + px.toFixed(2) + ' ' + py.toFixed(2));
      }
      return segs.join(' ');
    };

    const plottedSeries = []; // For CSV Source Data export

    // -------------------- MODE 1: SINGLE 1D SPECTRUM --------------------
    if (mode === 'single') {
      const sliced = sliceAndDownsample(refSingle.xPpm, refSingle.y, xLo, xHi, Math.max(900, Math.round(plotW * 4)));
      if (!sliced.x.length) throw Error('所选化学位移区间内无数据点。');
      let maxY = 1e-9, minY = 0;
      for (const v of sliced.y) {
        if (v > maxY) maxY = v;
        if (v < minY) minY = v;
      }
      const yPadBottom = minY < -maxY * 0.05 ? Math.abs(minY) * 1.1 : maxY * 0.04;
      const topRoom = cfg.showPeaks ? 1.24 : 1.08;
      const yMax = maxY * topRoom;
      const yMin = -yPadBottom;
      const yToPx = (val) => plotY + plotH - ((val - yMin) / (yMax - yMin)) * plotH;

      // Optional Y ticks
      if (showYTicks) {
        for (const frac of [0, 0.5, 1.0]) {
          const val = frac * maxY;
          const py = yToPx(val);
          put(`<line x1="${(plotX - tickLen).toFixed(2)}" y1="${py.toFixed(2)}" x2="${plotX.toFixed(2)}" y2="${py.toFixed(2)}" stroke="${axisColor}" stroke-width="${frameLw.toFixed(2)}"/>`);
          pushText(plotX - tickLen - 2, py + fontTick * 0.35, frac.toFixed(1), fontTick, { anchor: 'end', fill: '#111827' });
        }
      }

      const traceColor = pal[0];
      const dStr = buildPath(sliced.x, sliced.y, yToPx);
      put(`<g clip-path="url(#nmrClipMain)">`);
      put(`<path d="${dStr}" fill="none" stroke="${traceColor}" stroke-width="${lw.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"/>`);

      // Optional full-resolution integral step curve
      if (cfg.showIntegral && refSingle.integralCurve && refSingle.integralCurve.total > 0) {
        const ic = refSingle.integralCurve;
        const iPts = [];
        let maxC = 0, minC = Infinity;
        for (let i = 0; i < ic.x.length; i++) {
          if (ic.x[i] >= xLo && ic.x[i] <= xHi) {
            if (ic.cum[i] > maxC) maxC = ic.cum[i];
            if (ic.cum[i] < minC) minC = ic.cum[i];
          }
        }
        const spanC = Math.max(1e-12, maxC - minC);
        for (let i = 0; i < ic.x.length; i++) {
          if (ic.x[i] < xLo || ic.x[i] > xHi) continue;
          const px = xToPx(ic.x[i]);
          const py = plotY + plotH - 6 - ((ic.cum[i] - minC) / spanC) * (plotH * 0.58);
          iPts.push((iPts.length === 0 ? 'M' : 'L') + px.toFixed(2) + ' ' + py.toFixed(2));
        }
        if (iPts.length > 1) {
          put(`<path d="${iPts.join(' ')}" fill="none" stroke="#c51b7d" stroke-width="${Math.max(0.45, lw * 0.7).toFixed(2)}"/>`);
        }
      }

      // Optional peak δ annotations (auto top-N or manual lines) with collision avoidance
      if (cfg.showPeaks) {
        const candidates = [];
        const manualLines = (cfg.manualAnnotations || '').split('\n').map((l) => l.trim()).filter(Boolean);
        if (manualLines.length) {
          for (const line of manualLines) {
            const m = line.match(/^([+-]?\d+(?:\.\d+)?)\s*(.*)$/);
            if (!m) continue;
            const ppm = Number(m[1]);
            if (ppm < xLo || ppm > xHi) continue;
            const yVal = sampleDescending(refSingle.xPpm, refSingle.y, ppm);
            candidates.push({ ppm, yVal, label: m[2] ? `${ppm.toFixed(2)} ${m[2]}` : ppm.toFixed(2), priority: 1e9 });
          }
        } else {
          const mults = refSingle.multiplets || [];
          for (let i = 0; i < mults.length; i++) {
            const m = mults[i];
            if (m.centerPpm < xLo || m.centerPpm > xHi) continue;
            // Find local max y near multiplet range
            let localMax = 0;
            for (const p of m.peaks) {
              const v = sampleDescending(refSingle.xPpm, refSingle.y, p.ppm);
              if (v > localMax) localMax = v;
            }
            const hTxt = cfg.showIntegral && refSingle.integrals && refSingle.integrals[i]
              ? ` (${refSingle.integrals[i].relIntegral.toFixed(1)}H)`
              : '';
            candidates.push({ ppm: m.centerPpm, yVal: localMax, label: `${m.centerPpm.toFixed(2)}${hTxt}`, priority: localMax });
          }
        }

        const maxLabels = Math.max(1, Math.min(25, Number(cfg.maxLabels) || 8));
        candidates.sort((a, b) => b.priority - a.priority);
        const topCands = candidates.slice(0, maxLabels).sort((a, b) => b.ppm - a.ppm);
        const placed = [];
        const measureW = (t) => (NMR.FigureCodec && NMR.FigureCodec.measure ? NMR.FigureCodec.measure(t, fontAnno, false) : t.length * fontAnno * 0.56);

        for (const c of topCands) {
          const px = xToPx(c.ppm);
          const peakPy = yToPx(c.yVal);
          const tw = measureW(c.label) + 3;
          let ly = Math.max(plotY + fontAnno + 3, peakPy - 6);
          for (let tries = 0; tries < 5; tries++) {
            const clash = placed.some((b) => Math.abs(b.y - ly) < fontAnno + 2 && !(px + tw / 2 < b.x1 || px - tw / 2 > b.x2));
            if (!clash) break;
            ly = Math.max(plotY + fontAnno + 2, ly - (fontAnno + 2.5));
          }
          if (px - tw / 2 < plotX + 1 || px + tw / 2 > plotX + plotW - 1) continue;
          placed.push({ x1: px - tw / 2, x2: px + tw / 2, y: ly });
          put(`<line x1="${px.toFixed(2)}" y1="${Math.max(ly + 1.5, peakPy - 1.5).toFixed(2)}" x2="${px.toFixed(2)}" y2="${(ly + 1.5).toFixed(2)}" stroke="#6b7280" stroke-width="0.4" stroke-dasharray="1.2 1.2"/>`);
          pushText(px, ly, c.label, fontAnno, { anchor: 'middle', fill: '#111827' });
        }
      }

      // Optional solvent asterisk (*) markers
      if (cfg.showSolventStar && refSingle.solventPeaks && refSingle.solventPeaks.length) {
        const seen = new Set();
        for (const sp of refSingle.solventPeaks) {
          if (sp.ppm < xLo || sp.ppm > xHi || seen.has(sp.solventTag)) continue;
          seen.add(sp.solventTag);
          const px = xToPx(sp.ppm);
          const py = Math.max(plotY + fontAnno + 2, yToPx(sampleDescending(refSingle.xPpm, refSingle.y, sp.ppm)) - 3);
          pushText(px, py, '*', fontAnno + 1.5, { anchor: 'middle', bold: true, fill: '#b45309' });
        }
      }
      put('</g>');

      // Optional Magnified Zoom Inset Box (classic Nature/Science chemistry layout!)
      if (cfg.insetEnable && Number.isFinite(cfg.insetLow) && Number.isFinite(cfg.insetHigh) && cfg.insetHigh > cfg.insetLow) {
        const iLo = cfg.insetLow, iHi = cfg.insetHigh;
        const iSlice = sliceAndDownsample(refSingle.xPpm, refSingle.y, iLo, iHi, 450);
        if (iSlice.x.length >= 4) {
          const iW = plotW * 0.36;
          const iH = plotH * 0.38;
          const iX = cfg.insetPos === 'tl' ? plotX + 6 : plotX + plotW - iW - 6;
          const iY = plotY + 6;
          let iMax = 1e-9, iMin = 0;
          for (const v of iSlice.y) { if (v > iMax) iMax = v; if (v < iMin) iMin = v; }
          const iyMax = iMax * 1.32;
          const iyMin = iMin < 0 ? iMin * 1.05 : -iMax * 0.04;
          const ixToPx = (p) => iX + (descending ? (iHi - p) / (iHi - iLo) : (p - iLo) / (iHi - iLo)) * iW;
          const iyToPx = (v) => iY + iH - ((v - iyMin) / (iyMax - iyMin)) * iH;

          put(`<rect x="${iX.toFixed(2)}" y="${iY.toFixed(2)}" width="${iW.toFixed(2)}" height="${iH.toFixed(2)}" fill="#ffffff" stroke="#374151" stroke-width="0.55"/>`);
          const iPath = iSlice.x.map((x, idx) => (idx === 0 ? 'M' : 'L') + ixToPx(x).toFixed(2) + ' ' + iyToPx(iSlice.y[idx]).toFixed(2)).join(' ');
          put(`<path d="${iPath}" fill="none" stroke="${traceColor}" stroke-width="${Math.max(0.5, lw * 0.9).toFixed(2)}" stroke-linejoin="round"/>`);

          // Inset tick labels (left & right endpoints)
          const iStep = niceStep(iHi - iLo, 3);
          const iFont = Math.max(4.8, fontTick - 0.8);
          for (let v = Math.ceil(iLo / iStep) * iStep; v <= iHi + iStep * 1e-6; v += iStep) {
            const px = ixToPx(v);
            if (px < iX + 2 || px > iX + iW - 2) continue;
            put(`<line x1="${px.toFixed(2)}" y1="${(iY + iH).toFixed(2)}" x2="${px.toFixed(2)}" y2="${(iY + iH + 2).toFixed(2)}" stroke="#374151" stroke-width="0.45"/>`);
            pushText(px, iY + iH + iFont + 1.8, fmtTick(v, iStep), iFont, { anchor: 'middle', fill: '#374151' });
          }
          pushText(iX + 3, iY + iFont + 2, `${iHi.toFixed(2)}–${iLo.toFixed(2)} ppm`, iFont, { fill: '#374151' });
        }
      }

      plottedSeries.push({ name: sanitizeTraceLabel(refSingle.title, '1D_NMR'), x: sliced.x, y: sliced.y });
    }

    // -------------------- MODE 2: STACKED MULTI-SPECTRUM --------------------
    else if (mode === 'stacked') {
      const trs = snapshot.compare.traces;
      if (!trs.length) throw Error('多谱图对比列表中无可见谱图，请先在「多谱图对比」加载至少 2 张谱图。');
      const k = trs.length;
      const gapFrac = Number(cfg.stackGap) || 0.78;
      const bandH = plotH / (1 + (k - 1) * gapFrac);
      const scaleH = bandH * Math.min(0.84, gapFrac * 0.88);

      put(`<g clip-path="url(#nmrClipMain)">`);
      trs.forEach((tr, ti) => {
        const sliced = sliceAndDownsample(tr.xPpm, tr.y, xLo, xHi, Math.max(800, Math.round(plotW * 3.5)));
        if (!sliced.x.length) return;
        let maxY = 1e-9;
        for (const v of sliced.y) if (Math.abs(v) > maxY) maxY = Math.abs(v);
        const baseY = plotY + plotH - 4 - ti * bandH * gapFrac;
        const yToPx = (val) => baseY - (val / maxY) * scaleH;
        const col = pal[ti % pal.length];
        put(`<path d="${buildPath(sliced.x, sliced.y, yToPx)}" fill="none" stroke="${col}" stroke-width="${lw.toFixed(2)}" stroke-linejoin="round"/>`);
        if (cfg.legendPos === 'left') {
          pushText(plotX + 3, baseY - scaleH * 0.28, fitLabel(tr.name, plotW * 0.45, fontAnno, true), fontAnno, { bold: true, fill: col });
        }
        plottedSeries.push({ name: sanitizeTraceLabel(tr.name, `Trace_${ti + 1}`), x: sliced.x, y: sliced.y });
      });
      put('</g>');

      if (cfg.legendPos !== 'left' && cfg.legendPos !== 'none') {
        const labelMaxW = Math.max(30, mRight - 8);
        trs.forEach((tr, ti) => {
          const baseY = plotY + plotH - 4 - ti * bandH * gapFrac;
          const col = pal[ti % pal.length];
          pushText(plotX + plotW + 4, baseY - 2, fitLabel(tr.name, labelMaxW, fontAnno, true), fontAnno, { bold: true, fill: col });
        });
      }
    }

    // -------------------- MODE 3: OVERLAY MULTI-SPECTRUM --------------------
    else if (mode === 'overlay') {
      const trs = snapshot.compare.traces;
      if (!trs.length) throw Error('多谱图对比列表中无可见谱图。');
      const slicedAll = trs.map((tr) => sliceAndDownsample(tr.xPpm, tr.y, xLo, xHi, Math.max(800, Math.round(plotW * 3.5))));
      let globalMax = 1e-9;
      for (const sl of slicedAll) for (const v of sl.y) if (v > globalMax) globalMax = v;
      const yMax = globalMax * 1.12;
      const yMin = -globalMax * 0.04;
      const yToPx = (val) => plotY + plotH - ((val - yMin) / (yMax - yMin)) * plotH;

      put(`<g clip-path="url(#nmrClipMain)">`);
      trs.forEach((tr, ti) => {
        const sl = slicedAll[ti];
        if (!sl.x.length) return;
        const col = pal[ti % pal.length];
        put(`<path d="${buildPath(sl.x, sl.y, yToPx)}" fill="none" stroke="${col}" stroke-width="${lw.toFixed(2)}" stroke-linejoin="round"/>`);
        plottedSeries.push({ name: sanitizeTraceLabel(tr.name, `Trace_${ti + 1}`), x: sl.x, y: sl.y });
      });
      put('</g>');

      if (cfg.legendPos !== 'none') {
        const lx = cfg.legendPos === 'left' ? plotX + 6 : plotX + plotW - 6;
        const anchor = cfg.legendPos === 'left' ? 'start' : 'end';
        trs.forEach((tr, ti) => {
          const ly = plotY + fontAnno + 4 + ti * (fontAnno + 3.2);
          const col = pal[ti % pal.length];
          if (anchor === 'start') {
            put(`<line x1="${lx.toFixed(2)}" y1="${(ly - fontAnno * 0.35).toFixed(2)}" x2="${(lx + 10).toFixed(2)}" y2="${(ly - fontAnno * 0.35).toFixed(2)}" stroke="${col}" stroke-width="${Math.max(1.0, lw).toFixed(2)}"/>`);
            pushText(lx + 13, ly, sanitizeTraceLabel(tr.name, `S${ti + 1}`), fontAnno, { fill: '#111827' });
          } else {
            put(`<line x1="${(lx - 10).toFixed(2)}" y1="${(ly - fontAnno * 0.35).toFixed(2)}" x2="${lx.toFixed(2)}" y2="${(ly - fontAnno * 0.35).toFixed(2)}" stroke="${col}" stroke-width="${Math.max(1.0, lw).toFixed(2)}"/>`);
            pushText(lx - 13, ly, sanitizeTraceLabel(tr.name, `S${ti + 1}`), fontAnno, { anchor: 'end', fill: '#111827' });
          }
        });
      }
    }

    // -------------------- MODE 4: DIFFERENCE (TARGET - REF) --------------------
    else if (mode === 'diff') {
      const trs = snapshot.compare.traces;
      if (trs.length < 2) throw Error('差谱模式需要多谱对比列表中至少有 2 条可见谱图。');
      const refS = trs[snapshot.compare.refIdx] || trs[0];
      const tgtS = trs[snapshot.compare.tgtIdx] || trs[1];
      const N = 1600;
      const xs = [];
      const ys = [];
      let maxAbs = 1e-9;
      for (let i = 0; i < N; i++) {
        const ppm = xHi - (i / (N - 1)) * (xHi - xLo);
        const d = sampleDescending(tgtS.xPpm, tgtS.y, ppm) * (tgtS.scale || 1) - sampleDescending(refS.xPpm, refS.y, ppm) * (refS.scale || 1);
        xs.push(ppm);
        ys.push(d);
        if (Math.abs(d) > maxAbs) maxAbs = Math.abs(d);
      }
      const midY = plotY + plotH * 0.5;
      const yToPx = (val) => midY - (val / (maxAbs * 1.15)) * (plotH * 0.44);

      put(`<g clip-path="url(#nmrClipMain)">`);
      put(`<line x1="${plotX.toFixed(2)}" y1="${midY.toFixed(2)}" x2="${(plotX + plotW).toFixed(2)}" y2="${midY.toFixed(2)}" stroke="#9ca3af" stroke-width="0.45" stroke-dasharray="2.5 2"/>`);
      put(`<path d="${buildPath(xs, ys, yToPx)}" fill="none" stroke="${pal[0]}" stroke-width="${lw.toFixed(2)}" stroke-linejoin="round"/>`);
      put('</g>');
      pushText(plotX + 4, plotY + fontAnno + 3, `Diff: ${sanitizeTraceLabel(tgtS.name, 'Target')} − ${sanitizeTraceLabel(refS.name, 'Ref')}`, fontAnno, { fill: '#374151' });
      plottedSeries.push({ name: 'Difference_Target_minus_Ref', x: xs, y: ys });
    }

    // -------------------- MODE 5: EXPERIMENTAL VS PREDICTED --------------------
    else if (mode === 'verify') {
      if (!snapshot.verify) throw Error('实测 vs 预测出图需要已加载 1D ¹H 实测谱图与分子结构预测结果。');
      const exp = snapshot.verify.exp;
      const pred = snapshot.verify.pred;
      const cmp = snapshot.verify.cmp;
      const halfH = plotH * 0.46;
      const topBase = plotY + halfH;
      const botBase = plotY + plotH - 4;

      const slExp = sliceAndDownsample(exp.xPpm, exp.y, xLo, xHi, Math.max(900, Math.round(plotW * 3.5)));
      const slPred = sliceAndDownsample(pred.xPpm, pred.y, xLo, xHi, Math.max(900, Math.round(plotW * 3.5)));
      let maxE = 1e-9, maxP = 1e-9;
      for (const v of slExp.y) if (v > maxE) maxE = v;
      for (const v of slPred.y) if (v > maxP) maxP = v;

      put(`<g clip-path="url(#nmrClipMain)">`);
      put(`<path d="${buildPath(slExp.x, slExp.y, (v) => topBase - (v / maxE) * (halfH * 0.88))}" fill="none" stroke="${pal[0]}" stroke-width="${lw.toFixed(2)}" stroke-linejoin="round"/>`);
      put(`<path d="${buildPath(slPred.x, slPred.y, (v) => botBase - (v / maxP) * (halfH * 0.88))}" fill="none" stroke="${pal[2] || '#d95f02'}" stroke-width="${lw.toFixed(2)}" stroke-linejoin="round"/>`);
      put('</g>');
      pushText(plotX + 4, plotY + fontAnno + 3, `Experimental (${sanitizeTraceLabel(exp.title, '1H')})`, fontAnno, { bold: true, fill: pal[0] });
      const maeStr = cmp && cmp.mae !== null ? ` · MAE ${cmp.mae.toFixed(3)} ppm` : '';
      pushText(plotX + 4, topBase + fontAnno + 5, `Predicted ${pred.formula}${maeStr}`, fontAnno, { bold: true, fill: pal[2] || '#d95f02' });
      plottedSeries.push({ name: 'Experimental', x: slExp.x, y: slExp.y });
      plottedSeries.push({ name: `Predicted_${pred.formula}`, x: slPred.x, y: slPred.y });
    }

    // Frame / Axes
    if (showBox) {
      put(`<rect x="${plotX.toFixed(2)}" y="${plotY.toFixed(2)}" width="${plotW.toFixed(2)}" height="${plotH.toFixed(2)}" fill="none" stroke="${axisColor}" stroke-width="${frameLw.toFixed(2)}"/>`);
    } else {
      // Classic publication NMR baseline-only axis (bottom X axis, optional left Y axis if Y ticks enabled)
      put(`<line x1="${plotX.toFixed(2)}" y1="${(plotY + plotH).toFixed(2)}" x2="${(plotX + plotW).toFixed(2)}" y2="${(plotY + plotH).toFixed(2)}" stroke="${axisColor}" stroke-width="${frameLw.toFixed(2)}"/>`);
      if (showYTicks) {
        put(`<line x1="${plotX.toFixed(2)}" y1="${plotY.toFixed(2)}" x2="${plotX.toFixed(2)}" y2="${(plotY + plotH).toFixed(2)}" stroke="${axisColor}" stroke-width="${frameLw.toFixed(2)}"/>`);
      }
    }

    // X & Y axis titles
    const xLabel = (cfg.xLabel && cfg.xLabel.trim()) || defaultXLabel(nuc, refSingle.freqMHz, refSingle.solvent);
    pushText(plotX + plotW / 2, H - 3.5, xLabel, fontAxis, { anchor: 'middle', fill: '#111827' });
    if (cfg.yLabel && cfg.yLabel.trim()) {
      pushText(fontAxis + 3, plotY + plotH / 2, cfg.yLabel.trim(), fontAxis, { anchor: 'middle', rotate: -90, fill: '#111827' });
    }

    put('</svg>');

    // Check embedded PDF font glyph compatibility
    let pdfFontCompatible = true;
    if (NMR.FigureCodec && NMR.FigureCodec.canPrint) {
      for (const t of textPieces) {
        if (!NMR.FigureCodec.canPrint(t, false)) {
          pdfFontCompatible = false;
          warnings.push('图中包含内嵌西文字体未覆盖的字符（如中文）；导出 PDF 时将提示改用浏览器「另存为 PDF」或改用英文标签。');
          break;
        }
      }
    }

    return {
      svg: parts.join('\n'),
      widthPt: W,
      heightPt: H,
      warnings,
      pdfFontCompatible,
      plottedSeries,
      xRange: [xLo, xHi]
    };
  };

  /**
   * Build Nature Source Data CSV for the exact currently plotted traces.
   */
  Pub.buildCSV = function (figResult, cfg) {
    const rows = [
      ['# NMR Publication Figure Source Data', `Preset=${cfg.preset}`, `Size=${cfg.width}x${cfg.height}mm`, `Mode=${cfg.mode}`],
      ['Series', 'Chemical_Shift_ppm', 'Intensity']
    ];
    for (const s of figResult.plottedSeries || []) {
      for (let i = 0; i < s.x.length; i++) {
        rows.push([s.name, Number(s.x[i].toFixed(5)), Number(s.y[i].toFixed(6))]);
      }
    }
    return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  };

  // ---------------------------------------------------------------------------
  // Interactive Nature / Science Publication Figure Studio Modal
  // ---------------------------------------------------------------------------
  let studioDlg = null;
  let currentFig = null;
  let currentSnap = null;

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function triggerPrintFallback(svgStr, widthMM, heightMM) {
    let area = document.getElementById('nmr-pub-print-area');
    let styleEl = document.getElementById('nmr-pub-print-style');
    if (!area) {
      area = document.createElement('div');
      area.id = 'nmr-pub-print-area';
      document.body.appendChild(area);
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'nmr-pub-print-style';
      document.head.appendChild(styleEl);
    }
    area.innerHTML = svgStr.replace(/nmrClipMain/g, 'nmrPrintClip');
    styleEl.textContent = `@page { size: ${widthMM}mm ${heightMM}mm; margin: 0; }
@media print {
  body > *:not(#nmr-pub-print-area) { display: none !important; }
  #nmr-pub-print-area { display: block !important; width: ${widthMM}mm !important; height: ${heightMM}mm !important; margin: 0; padding: 0; overflow: hidden; }
}`;
    window.print();
  }

  function ensureDialog() {
    if (studioDlg) return studioDlg;
    studioDlg = document.createElement('dialog');
    studioDlg.id = 'dlg-pub-figure';
    studioDlg.className = 'pub-studio-dialog';
    document.body.appendChild(studioDlg);
    studioDlg.addEventListener('click', (e) => {
      if (e.target === studioDlg) studioDlg.close();
    });
    return studioDlg;
  }

  Pub.open = function (initialMode) {
    const snap = Pub.collectSnapshot();
    if (!snap || !snap.single) return;
    currentSnap = snap;
    const dlg = ensureDialog();

    const hasCmp = snap.compare.traces.length >= 1;
    const hasDiff = snap.compare.traces.length >= 2;
    const hasVerify = !!snap.verify;
    const startMode =
      initialMode === 'stacked' && hasCmp ? 'stacked'
      : initialMode === 'verify' && hasVerify ? 'verify'
      : 'single';

    const defPreset = startMode === 'stacked' ? 'N2' : 'N1';
    const defW = Pub.PRESETS[defPreset].width;
    const defH = Pub.PRESETS[defPreset].height;
    const nuc = snap.single.nucleus || '1H';
    const defaultX = defaultXLabel(nuc, snap.single.freqMHz, snap.single.solvent);

    const optHtml = (entries, sel) =>
      entries.map(([k, v]) => `<option value="${escXml(k)}" ${k === sel ? 'selected' : ''}>${escXml(v)}</option>`).join('');

    const modeOpts = [['single', '单谱 1D NMR']];
    if (hasCmp) {
      modeOpts.push(['stacked', '多谱层叠 (Stacked)']);
      modeOpts.push(['overlay', '多谱叠加 (Overlay)']);
    }
    if (hasDiff) modeOpts.push(['diff', '差谱 (Target − Ref)']);
    if (hasVerify) modeOpts.push(['verify', '实测 vs 预测比对']);

    const presetOpts = Object.entries(Pub.PRESETS).map(([k, v]) => [k, v.label]);
    const palOpts = Object.entries(Pub.PALETTES).map(([k, v]) => [k, v.label]);

    dlg.innerHTML = `
      <div class="pub-head">
        <div>
          <h3>📐 期刊投稿出图工作室 · Nature / Science Publication Figure</h3>
          <div class="pub-sub">物理毫米尺寸 · 点坐标矢量 SVG/PDF（内嵌 Liberation Sans 字体）· 300/600/1200 dpi 无压缩 TIFF / PNG · Source Data CSV</div>
        </div>
        <div class="btn-group">
          <button class="btn btn-sm" id="pf-reset">重置版式</button>
          <button class="btn btn-sm" id="pf-close">关闭</button>
        </div>
      </div>
      <div class="pub-body">
        <div class="pub-stage">
          <div class="pub-stage-bar">
            <span class="tag tag-blue" id="pf-dim-badge">${defW} × ${defH} mm</span>
            <span class="mono" style="font-size:11.5px;color:var(--muted)" id="pf-px-badge"></span>
          </div>
          <div class="pub-paper" id="pf-preview"></div>
          <div id="pf-warnings" class="pub-warnings"></div>
        </div>
        <aside class="pub-controls">
          <details open>
            <summary>版式与期刊规范 (Nature / Science)</summary>
            <div class="pub-grid">
              <label class="pf-full">图形模式<select id="pf-mode">${optHtml(modeOpts, startMode)}</select></label>
              <label class="pf-full">期刊栏宽预设<select id="pf-preset">${optHtml(presetOpts, defPreset)}</select></label>
              <label>宽度 (mm)<input type="number" id="pf-w" min="45" max="250" step="1" value="${defW}" /></label>
              <label>高度 (mm)<input type="number" id="pf-h" min="35" max="220" step="1" value="${defH}" /></label>
              <label>轴标题 (pt)<input type="number" id="pf-font-axis" min="4" max="16" step="0.5" value="7" /></label>
              <label>刻度字号 (pt)<input type="number" id="pf-font-tick" min="4" max="16" step="0.5" value="6.5" /></label>
              <label>标注/图例 (pt)<input type="number" id="pf-font-anno" min="4" max="16" step="0.5" value="6" /></label>
              <label>谱线线宽 (pt)<input type="number" id="pf-lw" min="0.25" max="3" step="0.05" value="0.75" /></label>
              <label>分图编号<input type="text" id="pf-panel" maxlength="4" placeholder="a" value="" /></label>
              <label>图例位置<select id="pf-legend">${optHtml([['right', '右侧'], ['left', '左上/左对齐'], ['none', '隐藏']], 'right')}</select></label>
            </div>
          </details>

          <details open>
            <summary>坐标轴与化学位移区间</summary>
            <div class="pub-grid">
              <label class="pf-full">快捷位移窗口<select id="pf-region">${optHtml([
                ['full', '全谱范围'],
                ['view', '当前工作区缩放视窗'],
                ['arom', '芳环区 (9.0–6.0 ppm)'],
                ['aliph', '脂肪区 (5.0–0.0 ppm)'],
                ['custom', '自定义上下限']
              ], 'full')}</select></label>
              <label>低场上限 δ_high<input type="number" id="pf-xhi" step="0.1" placeholder="自动" /></label>
              <label>高场下限 δ_low<input type="number" id="pf-xlo" step="0.1" placeholder="自动" /></label>
              <label class="pf-full">横轴标题（建议英文以直出矢量 PDF）<input type="text" id="pf-xlabel" maxlength="90" value="${escXml(defaultX)}" /></label>
              <label class="pf-full">纵轴标题（留空符合多数 NMR 期刊风格）<input type="text" id="pf-ylabel" maxlength="60" placeholder="Intensity (a.u.)" value="" /></label>
              <label class="pf-full">图标题（可选）<input type="text" id="pf-title" maxlength="90" placeholder="留空" value="" /></label>
            </div>
          </details>

          <details open>
            <summary>配色、边框、积分与峰标注</summary>
            <div class="pub-grid">
              <label class="pf-full">配色方案<select id="pf-palette">${optHtml(palOpts, 'journal')}</select></label>
              <label class="pf-full">边框样式<select id="pf-frame">${optHtml([['bottom', '仅底轴（经典 NMR 期刊风格）'], ['box', '四边封闭外框 (Nature/Science Box)']], 'bottom')}</select></label>
              <label class="pf-chk"><input type="checkbox" id="pf-desc" checked /> 降序 X 轴 (IUPAC)</label>
              <label class="pf-chk"><input type="checkbox" id="pf-yticks" /> 显示纵轴刻度</label>
              <label class="pf-chk"><input type="checkbox" id="pf-grid" /> 显示淡网格线</label>
              <label class="pf-chk"><input type="checkbox" id="pf-integral" /> 叠加积分曲线</label>
              <label class="pf-chk"><input type="checkbox" id="pf-peaks" checked /> 标注峰位 δ</label>
              <label class="pf-chk"><input type="checkbox" id="pf-star" checked /> 溶剂峰标星 (*)</label>
              <label>最多标注峰数<input type="number" id="pf-maxlabels" min="1" max="25" step="1" value="8" /></label>
              <label>叠谱间距<input type="number" id="pf-stackgap" min="0.3" max="1.2" step="0.05" value="0.78" /></label>
              <label class="pf-full">自定义峰标注（可选，每行 <code>位移 标签</code> 如 <code>7.85 H6</code>）<textarea id="pf-manual" rows="2" placeholder="留空则自动标注主峰"></textarea></label>
            </div>
          </details>

          <details>
            <summary>局部放大插图 (Zoom Inset · 单谱模式)</summary>
            <div class="pub-grid">
              <label class="pf-chk pf-full"><input type="checkbox" id="pf-inset" /> 启用局部放大插图框</label>
              <label>插图上限 δ_high<input type="number" id="pf-ihi" step="0.05" value="8.0" /></label>
              <label>插图下限 δ_low<input type="number" id="pf-ilo" step="0.05" value="6.5" /></label>
              <label class="pf-full">插图位置<select id="pf-ipos">${optHtml([['tr', '右上角'], ['tl', '左上角']], 'tr')}</select></label>
            </div>
          </details>
        </aside>
      </div>
      <div class="pub-foot">
        <div class="btn-group">
          <button class="btn btn-sm" id="pf-csv">📊 导出 Source Data CSV</button>
          <button class="btn btn-sm" id="pf-quick-svg">⚡ 快速 SVG</button>
        </div>
        <div class="btn-group">
          <select id="pf-format" style="width:auto;min-width:190px">
            <option value="pdf">PDF · 可编辑矢量图 (内嵌字体)</option>
            <option value="svg">SVG · 可编辑矢量图</option>
            <option value="tiff">TIFF · 无压缩 RGB 位图 (Nature/Science)</option>
            <option value="png">PNG · 无损 RGB 位图</option>
          </select>
          <select id="pf-dpi" style="width:auto;min-width:95px">
            <option value="300">300 dpi</option>
            <option value="600" selected>600 dpi</option>
            <option value="1200">1200 dpi</option>
          </select>
          <button class="btn primary" id="pf-export">⬇ 导出投稿图</button>
        </div>
      </div>
    `;

    const q = (id) => dlg.querySelector('#' + id);

    const readCfg = () => {
      const reg = q('pf-region').value;
      let xLow = null, xHigh = null;
      if (reg === 'view') {
        const src = q('pf-mode').value === 'single' ? currentSnap.single : currentSnap.compare;
        xLow = src.viewMin;
        xHigh = src.viewMax;
      } else if (reg === 'arom') {
        xLow = 6.0; xHigh = 9.0;
      } else if (reg === 'aliph') {
        xLow = 0.0; xHigh = 5.0;
      } else if (reg === 'custom') {
        const lo = parseFloat(q('pf-xlo').value);
        const hi = parseFloat(q('pf-xhi').value);
        if (Number.isFinite(lo)) xLow = lo;
        if (Number.isFinite(hi)) xHigh = hi;
      }
      return {
        mode: q('pf-mode').value,
        preset: q('pf-preset').value,
        width: Math.max(45, Math.min(250, Number(q('pf-w').value) || 89)),
        height: Math.max(35, Math.min(220, Number(q('pf-h').value) || 62)),
        fontAxis: Number(q('pf-font-axis').value) || 7,
        fontTick: Number(q('pf-font-tick').value) || 6.5,
        fontAnno: Number(q('pf-font-anno').value) || 6,
        lw: Number(q('pf-lw').value) || 0.75,
        panelLetter: q('pf-panel').value,
        legendPos: q('pf-legend').value,
        xLow,
        xHigh,
        xLabel: q('pf-xlabel').value,
        yLabel: q('pf-ylabel').value,
        title: q('pf-title').value,
        palette: q('pf-palette').value,
        frame: q('pf-frame').value,
        descending: q('pf-desc').checked,
        showYTicks: q('pf-yticks').checked,
        grid: q('pf-grid').checked,
        showIntegral: q('pf-integral').checked,
        showPeaks: q('pf-peaks').checked,
        showSolventStar: q('pf-star').checked,
        maxLabels: Number(q('pf-maxlabels').value) || 8,
        stackGap: Number(q('pf-stackgap').value) || 0.78,
        manualAnnotations: q('pf-manual').value,
        insetEnable: q('pf-inset').checked,
        insetHigh: parseFloat(q('pf-ihi').value),
        insetLow: parseFloat(q('pf-ilo').value),
        insetPos: q('pf-ipos').value
      };
    };

    const refreshPreview = () => {
      const cfg = readCfg();
      const dpi = Number(q('pf-dpi').value) || 600;
      const fmt = q('pf-format').value;
      q('pf-dpi').style.display = fmt === 'png' || fmt === 'tiff' ? '' : 'none';
      q('pf-dim-badge').textContent = `${cfg.width} × ${cfg.height} mm · ${(Pub.PRESETS[cfg.preset] || Pub.PRESETS.custom).journal}`;
      q('pf-px-badge').textContent =
        fmt === 'png' || fmt === 'tiff'
          ? `${Math.round((cfg.width * dpi) / 25.4)} × ${Math.round((cfg.height * dpi) / 25.4)} px @ ${dpi} dpi`
          : 'Vector (pt exact)';
      try {
        currentFig = Pub.renderSVG(currentSnap, cfg);
        q('pf-preview').innerHTML = currentFig.svg;
        q('pf-warnings').innerHTML = currentFig.warnings.length
          ? currentFig.warnings.map((w) => `<div class="callout callout-warn" style="margin:4px 0;padding:6px 10px;font-size:11.8px">⚠️ ${escXml(w)}</div>`).join('')
          : '<div style="font-size:11.8px;color:var(--good)">✓ 尺寸、字号与线宽符合目标期刊常用投稿标准（内嵌字体可直出矢量 PDF）。</div>';
        q('pf-export').disabled = false;
      } catch (err) {
        currentFig = null;
        q('pf-preview').innerHTML = `<div style="padding:24px;color:var(--bad);font-size:13px">${escXml(err.message)}</div>`;
        q('pf-warnings').innerHTML = '';
        q('pf-export').disabled = true;
      }
    };

    q('pf-preset').addEventListener('change', () => {
      const p = Pub.PRESETS[q('pf-preset').value];
      if (p && q('pf-preset').value !== 'custom') {
        q('pf-w').value = String(p.width);
        q('pf-h').value = String(p.height);
      }
      refreshPreview();
    });
    q('pf-w').addEventListener('input', () => { q('pf-preset').value = 'custom'; refreshPreview(); });
    q('pf-h').addEventListener('input', () => { q('pf-preset').value = 'custom'; refreshPreview(); });
    q('pf-xlo').addEventListener('input', () => { q('pf-region').value = 'custom'; refreshPreview(); });
    q('pf-xhi').addEventListener('input', () => { q('pf-region').value = 'custom'; refreshPreview(); });
    dlg.querySelectorAll('input, select, textarea').forEach((el) => {
      if (['pf-preset', 'pf-w', 'pf-h', 'pf-xlo', 'pf-xhi'].includes(el.id)) return;
      el.addEventListener('input', refreshPreview);
      el.addEventListener('change', refreshPreview);
    });

    q('pf-close').addEventListener('click', () => dlg.close());
    q('pf-reset').addEventListener('click', () => Pub.open(startMode));
    q('pf-csv').addEventListener('click', () => {
      if (!currentFig) return;
      const cfg = readCfg();
      const csv = Pub.buildCSV(currentFig, cfg);
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `NMR_SourceData_${cfg.mode}.csv`);
    });
    q('pf-quick-svg').addEventListener('click', () => {
      if (!currentFig) return;
      const cfg = readCfg();
      downloadBlob(new Blob([currentFig.svg], { type: 'image/svg+xml;charset=utf-8' }), `NMR_Figure_${cfg.preset}_${cfg.mode}.svg`);
    });
    q('pf-export').addEventListener('click', async () => {
      if (!currentFig) return;
      const cfg = readCfg();
      const fmt = q('pf-format').value;
      const dpi = Number(q('pf-dpi').value) || 600;
      const baseName = `NMR_Figure_${cfg.preset}_${cfg.mode}`;
      const btn = q('pf-export');
      btn.disabled = true;
      btn.textContent = '生成中…';
      try {
        if (fmt === 'svg') {
          downloadBlob(new Blob([currentFig.svg], { type: 'image/svg+xml;charset=utf-8' }), `${baseName}.svg`);
        } else if (fmt === 'pdf') {
          if (!currentFig.pdfFontCompatible) {
            triggerPrintFallback(currentFig.svg, cfg.width, cfg.height);
          } else {
            const svgDoc = new DOMParser().parseFromString(currentFig.svg, 'image/svg+xml').documentElement;
            const blob = NMR.FigureCodec.pdf(svgDoc);
            downloadBlob(blob, `${baseName}.pdf`);
          }
        } else if (fmt === 'png' || fmt === 'tiff') {
          const blob = await NMR.FigureCodec.raster(currentFig.svg, cfg.width, cfg.height, dpi, fmt);
          downloadBlob(blob, `${baseName}_${dpi}dpi.${fmt}`);
        }
      } catch (err) {
        if (/FONT/.test(String(err.message))) {
          triggerPrintFallback(currentFig.svg, cfg.width, cfg.height);
        } else {
          q('pf-warnings').innerHTML = `<div class="callout callout-warn">导出失败：${escXml(err.message)}</div>`;
        }
      } finally {
        btn.disabled = false;
        btn.textContent = '⬇ 导出投稿图';
      }
    });

    if (!dlg.open) dlg.showModal();
    refreshPreview();
  };

  // Wire header/toolbar buttons cleanly after DOM ready
  document.addEventListener('DOMContentLoaded', () => {
    const bind = (id, mode) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', () => Pub.open(mode));
    };
    bind('btn-open-pubfig', 'single');
    bind('btn-1d-pubfig', 'single');
    bind('btn-cmp-pubfig', 'stacked');
    bind('btn-pred-pubfig', 'verify');
  });
})(window);
