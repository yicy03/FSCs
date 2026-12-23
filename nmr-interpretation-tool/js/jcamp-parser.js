/**
 * jcamp-parser.js
 * Pure-JS, zero-dependency parser for real experimental NMR spectrum files:
 *  - JCAMP-DX 4.24 / 5.0 / 6.0 (LINK multi-block, AFFN, PAC, SQZ, DIF, DUP compression)
 *  - CSV / TSV / Space-delimited two-column (ppm/Hz, intensity) text files
 * Plus real-spectrum noise estimation, baseline offset removal, automatic peak picking,
 * solvent/TMS recognition, and multiplet integration!
 */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});
  const JCAMP = (NMR.JCAMP = {});

  // JCAMP-DX ASDF character tables (IUPAC standard):
  // SQZ (positive): '@'->0, 'A'..'I'->1..9; (negative): 'a'..'i'->-1..-9
  // DIF (positive): '%'->0, 'J'..'R'->1..9; (negative): 'j'..'r'->-1..-9
  // DUP (repeat count): 'S'..'Z'->1..8, 's'->9
  const SQZ_POS = { '@': 0, A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, I: 9 };
  const SQZ_NEG = { a: -1, b: -2, c: -3, d: -4, e: -5, f: -6, g: -7, h: -8, i: -9 };
  const DIF_POS = { '%': 0, J: 1, K: 2, L: 3, M: 4, N: 5, O: 6, P: 7, Q: 8, R: 9 };
  const DIF_NEG = { j: -1, k: -2, l: -3, m: -4, n: -5, o: -6, p: -7, q: -8, r: -9 };
  const DUP_MAP = { S: 1, T: 2, U: 3, V: 4, W: 5, X: 6, Y: 7, Z: 8, s: 9 };

  function decodeAsdfLine(line) {
    // Strip inline $$ comments
    const commentIdx = line.indexOf('$$');
    const clean = (commentIdx >= 0 ? line.slice(0, commentIdx) : line).trim();
    if (!clean) return { xStart: null, values: [], hasDif: false };

    // Extract leading X coordinate WITHOUT letting ASDF SQZ 'E'/'e' be misread as scientific notation!
    const xMatch = clean.match(/^([+-]?\d+(?:\.\d+)?(?:[eE][+-]\d+)?)(.*)$/);
    if (!xMatch) return { xStart: null, values: [], hasDif: false };
    const xStart = parseFloat(xMatch[1]);
    const restStr = xMatch[2];

    // Tokenize remaining Y values: ASDF tokens (SQZ/DIF/DUP) or space/sign-delimited numbers
    const tokens = [];
    const re = /([@A-Ia-i%J-Rj-rS-Zs][0-9]*|[+-]?\d+(?:\.\d+)?)/g;
    let m;
    while ((m = re.exec(restStr)) !== null) {
      tokens.push(m[1]);
    }
    if (!tokens.length) return { xStart, values: [], hasDif: false };

    const values = [];
    let lastDif = 0;
    let hasDif = false;
    let prevWasDif = false;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const ch = tok[0];
      const rest = tok.slice(1);

      if (ch in SQZ_POS) {
        const val = parseInt(String(SQZ_POS[ch]) + rest, 10);
        values.push(val);
        lastDif = 0;
        prevWasDif = false;
      } else if (ch in SQZ_NEG) {
        const val = -parseInt(String(-SQZ_NEG[ch]) + rest, 10);
        values.push(val);
        lastDif = 0;
        prevWasDif = false;
      } else if (ch in DIF_POS) {
        hasDif = true;
        prevWasDif = true;
        const dif = parseInt(String(DIF_POS[ch]) + rest, 10);
        const prev = values.length ? values[values.length - 1] : 0;
        values.push(prev + dif);
        lastDif = dif;
      } else if (ch in DIF_NEG) {
        hasDif = true;
        prevWasDif = true;
        const dif = -parseInt(String(-DIF_NEG[ch]) + rest, 10);
        const prev = values.length ? values[values.length - 1] : 0;
        values.push(prev + dif);
        lastDif = dif;
      } else if (ch in DUP_MAP) {
        const count = parseInt(String(DUP_MAP[ch]) + rest, 10);
        // DUP repeats the immediately preceding operation (count - 1) additional times
        for (let r = 1; r < count; r++) {
          const prev = values.length ? values[values.length - 1] : 0;
          values.push(prevWasDif ? prev + lastDif : prev);
        }
      } else {
        const num = parseFloat(tok);
        if (Number.isFinite(num)) {
          values.push(num);
          lastDif = 0;
          prevWasDif = false;
        }
      }
    }

    return { xStart, values, lastWasDif: prevWasDif };
  }

  /**
   * Parse a JCAMP-DX (.jdx / .dx) text into { meta, xPpm, y }
   */
  JCAMP.parseJCAMP = function (text) {
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const meta = {
      title: 'Experimental NMR Spectrum',
      nucleus: '1H',
      freqMHz: 400.0,
      solvent: '',
      pulseSeq: '',
      xUnits: 'PPM',
      firstX: null,
      lastX: null,
      deltaX: null,
      xFactor: 1.0,
      yFactor: 1.0,
      nPoints: 0,
      minY: null,
      maxY: null,
      isNtuples: false,
      shiftRef: null
    };

    let inXYData = false;
    let inXYPoints = false;
    const rawY = [];
    const rawX = [];
    let isDifMode = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.startsWith('$$')) continue;

      if (line.startsWith('##')) {
        if (inXYData || inXYPoints) {
          inXYData = false;
          inXYPoints = false;
        }
        const eqIdx = line.indexOf('=');
        if (eqIdx < 0) continue;
        const rawKey = line.slice(2, eqIdx).trim().toUpperCase();
        let val = line.slice(eqIdx + 1);
        const cIdx = val.indexOf('$$');
        if (cIdx >= 0) val = val.slice(0, cIdx);
        val = val.trim();

        if (rawKey === 'TITLE' && val && meta.title === 'Experimental NMR Spectrum') {
          meta.title = val;
        } else if (rawKey === '.OBSERVE FREQUENCY' || rawKey === 'SF') {
          const f = parseFloat(val);
          if (Number.isFinite(f) && f > 1) meta.freqMHz = f;
        } else if (rawKey === '.OBSERVE NUCLEUS') {
          const cleanNuc = val.replace('^', '').trim();
          if (cleanNuc) meta.nucleus = cleanNuc;
        } else if (rawKey === '.SOLVENT NAME' || rawKey === '$SOLVENT') {
          meta.solvent = val.replace(/[<>]/g, '').trim();
        } else if (rawKey === '.PULSE SEQUENCE') {
          meta.pulseSeq = val;
        } else if (rawKey === 'XUNITS') {
          meta.xUnits = val.toUpperCase();
        } else if (rawKey === 'FIRSTX') {
          meta.firstX = parseFloat(val);
        } else if (rawKey === 'LASTX') {
          meta.lastX = parseFloat(val);
        } else if (rawKey === 'DELTAX') {
          meta.deltaX = parseFloat(val);
        } else if (rawKey === 'XFACTOR') {
          const xf = parseFloat(val);
          if (Number.isFinite(xf)) meta.xFactor = xf;
        } else if (rawKey === 'YFACTOR') {
          const yf = parseFloat(val);
          if (Number.isFinite(yf)) meta.yFactor = yf;
        } else if (rawKey === 'NPOINTS') {
          meta.nPoints = parseInt(val, 10);
        } else if (rawKey === 'MINY') {
          meta.minY = parseFloat(val);
        } else if (rawKey === 'MAXY') {
          meta.maxY = parseFloat(val);
        } else if (rawKey === 'DATA CLASS' && val.toUpperCase().includes('NTUPLES')) {
          meta.isNtuples = true;
        } else if (rawKey === '.SHIFT REFERENCE') {
          const sp = val.split(',').map((s) => s.trim());
          if (sp.length >= 4) {
            const ptIdx = parseInt(sp[2], 10);
            const refPpm = parseFloat(sp[3]);
            if (Number.isFinite(ptIdx) && Number.isFinite(refPpm)) {
              meta.shiftRef = { type: sp[0], name: sp[1], point: ptIdx, ppm: refPpm };
            }
          }
        } else if (rawKey === 'VAR_DIM' && !meta.nPoints) {
          const p0 = parseInt(val.split(',')[0], 10);
          if (Number.isFinite(p0) && p0 > 0) meta.nPoints = p0;
        } else if (rawKey === 'UNITS' && meta.isNtuples) {
          const u0 = (val.split(',')[0] || '').trim().toUpperCase();
          if (u0) meta.xUnits = u0;
        } else if (rawKey === 'FACTOR' && meta.isNtuples) {
          const fs = val.split(',').map((s) => parseFloat(s.trim()));
          if (Number.isFinite(fs[0])) meta.xFactor = fs[0];
          if (Number.isFinite(fs[1])) meta.yFactor = fs[1];
        } else if (rawKey === 'FIRST' && meta.isNtuples && meta.firstX === null) {
          const f0 = parseFloat(val.split(',')[0]);
          if (Number.isFinite(f0)) meta.firstX = f0;
        } else if (rawKey === 'LAST' && meta.isNtuples && meta.lastX === null) {
          const l0 = parseFloat(val.split(',')[0]);
          if (Number.isFinite(l0)) meta.lastX = l0;
        } else if (rawKey === 'DATA TABLE' && rawY.length === 0) {
          // Bruker TopSpin JCAMP-DX 6.0 NTUPLES: only parse real channel (R..R) or (Y..Y), skip imaginary (I..I)
          const uVal = val.toUpperCase();
          if (uVal.includes('R..R') || uVal.includes('Y..Y')) {
            inXYData = true;
            isDifMode = false;
          }
        } else if (rawKey === 'XYDATA' && rawY.length === 0) {
          inXYData = true;
          isDifMode = false;
        } else if (rawKey === 'XYPOINTS' && rawY.length === 0) {
          inXYPoints = true;
        }
        continue;
      }

      if (inXYData) {
        const decoded = decodeAsdfLine(line);
        if (!decoded.values.length) continue;
        // IUPAC JCAMP-DX spec: line k+1's first Y is a DIF checkpoint duplicating line k's last Y
        // ONLY when the LAST token of line k was a DIF operation (not merely if DIF appeared earlier)!
        const startIdx = isDifMode && rawY.length > 0 ? 1 : 0;
        for (let k = startIdx; k < decoded.values.length; k++) {
          rawY.push(decoded.values[k] * meta.yFactor);
        }
        isDifMode = decoded.lastWasDif;
      } else if (inXYPoints) {
        const pairs = line.trim().split(/[;\s]+/).filter(Boolean);
        for (const p of pairs) {
          const parts = p.split(',');
          if (parts.length >= 2) {
            const xv = parseFloat(parts[0]);
            const yv = parseFloat(parts[1]);
            if (Number.isFinite(xv) && Number.isFinite(yv)) {
              rawX.push(xv * meta.xFactor);
              rawY.push(yv * meta.yFactor);
            }
          }
        }
      }
    }

    const n = rawY.length;
    if (n < 8) {
      throw new Error('未能从 JCAMP-DX 文件中解析出有效谱图数据点 (XYDATA/XYPOINTS)。');
    }

    const xPpm = new Float64Array(n);
    const y = new Float64Array(n);
    const isHz = meta.xUnits.includes('HZ');
    const div = isHz ? meta.freqMHz : 1.0;

    if (rawX.length === n) {
      for (let i = 0; i < n; i++) {
        xPpm[i] = rawX[i] / div;
        y[i] = rawY[i];
      }
    } else {
      const fx = meta.firstX !== null ? meta.firstX : 10 * div;
      const lx = meta.lastX !== null ? meta.lastX : 0;
      const step = (lx - fx) / (n - 1);
      for (let i = 0; i < n; i++) {
        xPpm[i] = (fx + i * step) / div;
        y[i] = rawY[i];
      }
    }

    // Apply Bruker JCAMP-DX 6.0 ##.SHIFT REFERENCE calibration (point index 1-based -> exact ppm)
    if (meta.shiftRef && n > 1) {
      const refIdx = Math.max(0, Math.min(n - 1, meta.shiftRef.point - 1));
      const shiftDelta = meta.shiftRef.ppm - xPpm[refIdx];
      if (Math.abs(shiftDelta) > 1e-5) {
        for (let i = 0; i < n; i++) xPpm[i] += shiftDelta;
      }
    }

    // Ensure xPpm is in descending order (high ppm left -> low ppm right)
    if (xPpm[0] < xPpm[n - 1]) {
      xPpm.reverse();
      y.reverse();
    }

    return { meta, xPpm, y };
  };

  /**
   * Parse CSV / TSV / whitespace 2-column XY spectrum file
   */
  JCAMP.parseCSV = function (text, freqMHz, unit) {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const xs = [];
    const ys = [];
    for (const l of lines) {
      const t = l.trim();
      if (!t || t.startsWith('#')) continue;
      const parts = t.split(/[,\t;\s]+/).filter(Boolean);
      if (parts.length < 2) continue;
      const xv = parseFloat(parts[0]);
      const yv = parseFloat(parts[1]);
      if (Number.isFinite(xv) && Number.isFinite(yv)) {
        xs.push(unit === 'Hz' ? xv / (freqMHz || 400) : xv);
        ys.push(yv);
      }
    }
    if (xs.length < 8) throw new Error('CSV/TSV 数据点不足（需至少两列数值：化学位移/频率, 强度）。');
    const xPpm = Float64Array.from(xs);
    const y = Float64Array.from(ys);
    if (xPpm[0] < xPpm[xPpm.length - 1]) {
      xPpm.reverse();
      y.reverse();
    }
    return {
      meta: { title: 'Imported CSV/TSV Spectrum', nucleus: '1H', freqMHz: freqMHz || 400, solvent: '', xUnits: 'PPM', nPoints: xPpm.length },
      xPpm,
      y
    };
  };

  /**
   * Robust noise-adaptive automatic peak picker + baseline estimation + solvent/TMS tagger
   * for real experimental 1D NMR spectra (handles 65k-point Bruker spectra cleanly!).
   */
  JCAMP.autoPickPeaks = function (xPpm, y, meta, options) {
    const opts = Object.assign(
      {
        thresholdRatio: 0.025, // fraction of max non-solvent peak height (or global max)
        minSeparationHz: 0.65,
        ppmMin: -0.5,
        ppmMax: meta.nucleus === '13C' ? 230 : 13.0,
        excludeSolvent: true
      },
      options || {}
    );

    const n = y.length;
    const freqMHz = meta.freqMHz || 400;

    // 1. Estimate median baseline & MAD noise from a strided sample
    const sample = [];
    const stride = Math.max(1, Math.floor(n / 2048));
    for (let i = 0; i < n; i += stride) sample.push(y[i]);
    sample.sort((a, b) => a - b);
    const baseline = sample[Math.floor(sample.length * 0.5)];
    const absDev = sample.map((v) => Math.abs(v - baseline)).sort((a, b) => a - b);
    const mad = absDev[Math.floor(absDev.length * 0.5)] || 1e-6;
    const noiseSigma = 1.4826 * mad;

    // 2. Identify solvent/water/TMS windows to tag (and optionally exclude from max scaling!)
    const solvKey = (meta.solvent || '').toUpperCase();
    const excludeZones = [
      { name: 'TMS', min: -0.08, max: 0.08 }
    ];
    if (solvKey.includes('CDCL3') || solvKey.includes('CHLOROFORM')) {
      // Narrow CDCl3 singlet window around the actual local singlet near 7.26 ppm
      // so adjacent aromatic protons (e.g. 7.23-7.24 ppm) are preserved!
      let cdcl3Center = 7.26;
      let cdcl3Max = -1;
      for (let i = 0; i < n; i++) {
        if (xPpm[i] >= 7.23 && xPpm[i] <= 7.295 && y[i] - baseline > cdcl3Max) {
          cdcl3Max = y[i] - baseline;
          cdcl3Center = xPpm[i];
        }
      }
      excludeZones.push({ name: 'CDCl₃ 溶剂峰', min: cdcl3Center - 0.014, max: cdcl3Center + 0.014 });
      excludeZones.push({ name: 'H₂O 残余水峰', min: 1.50, max: 1.62 });
    } else if (solvKey.includes('CD3OD') || solvKey.includes('MEOD') || solvKey.includes('METHANOL')) {
      excludeZones.push({ name: 'CD₃OD 溶剂峰', min: 3.25, max: 3.37 });
      excludeZones.push({ name: 'HDO/水峰', min: 4.70, max: 5.05 });
    } else if (solvKey.includes('DMSO')) {
      excludeZones.push({ name: 'DMSO-d₆ 溶剂峰', min: 2.44, max: 2.55 });
      excludeZones.push({ name: 'H₂O 残余水峰', min: 3.26, max: 3.40 });
    } else if (solvKey.includes('D2O')) {
      excludeZones.push({ name: 'HDO/D₂O 溶剂峰', min: 4.65, max: 4.95 });
    } else if (solvKey.includes('ACETONE')) {
      excludeZones.push({ name: 'Acetone-d₆ 溶剂峰', min: 2.00, max: 2.11 });
      excludeZones.push({ name: 'H₂O 残余水峰', min: 2.74, max: 2.88 });
    }

    const tagZone = (ppm) => {
      for (const z of excludeZones) {
        if (ppm >= z.min && ppm <= z.max) return z.name;
      }
      return null;
    };

    // Find max sample peak height (excluding huge solvent peaks so weak sample peaks aren't drowned out!)
    let sampleMax = 0;
    let globalMax = 0;
    for (let i = 0; i < n; i++) {
      const ppm = xPpm[i];
      if (ppm < opts.ppmMin || ppm > opts.ppmMax) continue;
      const val = y[i] - baseline;
      if (val > globalMax) globalMax = val;
      if (!tagZone(ppm) && val > sampleMax) sampleMax = val;
    }
    const refMax = sampleMax > 10 * noiseSigma ? sampleMax : globalMax;
    const minHeight = Math.max(noiseSigma * 8, refMax * opts.thresholdRatio);
    // Use a lower threshold inside known TMS/solvent windows so weak (0.3-2%) residual solvent peaks
    // in concentrated samples are still detected for Auto-Referencing!
    const solventMinHeight = Math.max(noiseSigma * 8, refMax * 0.003);

    // 3. Local maxima detection with parabolic sub-bin interpolation
    const rawPeaks = [];
    for (let i = 2; i < n - 2; i++) {
      const ppm = xPpm[i];
      if (ppm < opts.ppmMin || ppm > opts.ppmMax) continue;
      const v = y[i] - baseline;
      const zTag = tagZone(ppm);
      if (v < (zTag ? solventMinHeight : minHeight)) continue;
      if (v >= y[i - 1] - baseline && v > y[i + 1] - baseline && v >= y[i - 2] - baseline && v >= y[i + 2] - baseline) {
        // 3-point parabolic interpolation for sub-grid frequency precision!
        const ym = y[i - 1] - baseline;
        const y0 = v;
        const yp = y[i + 1] - baseline;
        const denom = ym - 2 * y0 + yp;
        let delta = 0;
        if (Math.abs(denom) > 1e-12) {
          delta = Math.max(-0.5, Math.min(0.5, 0.5 * (ym - yp) / denom));
        }
        const ppmInterp = xPpm[i] + delta * (xPpm[i + 1] - xPpm[i]);
        rawPeaks.push({
          idx: i,
          ppm: ppmInterp,
          freqHz: ppmInterp * freqMHz,
          intensity: y0,
          solventTag: tagZone(ppmInterp)
        });
      }
    }

    // 4. Non-maximum suppression within minSeparationHz
    const peaks = [];
    for (const pk of rawPeaks) {
      if (peaks.length && Math.abs(peaks[peaks.length - 1].freqHz - pk.freqHz) < opts.minSeparationHz) {
        if (pk.intensity > peaks[peaks.length - 1].intensity) {
          peaks[peaks.length - 1] = pk;
        }
      } else {
        peaks.push(pk);
      }
    }

    const solventPeaks = peaks.filter((p) => p.solventTag);
    const samplePeaks = opts.excludeSolvent ? peaks.filter((p) => !p.solventTag) : peaks;

    return {
      baseline,
      noiseSigma,
      snr: refMax / Math.max(1e-9, noiseSigma),
      minHeight,
      allPeaks: peaks,
      solventPeaks,
      samplePeaks
    };
  };

  /**
   * Integrate each multiplet cluster directly from the real experimental XY curve
   * (using local bounds around each cluster).
   * Supports:
   *  - NMRium / TopSpin per-peak reference calibration: refCalib = { idx, targetH }
   *  - Ning Sec. 1.5.3 known total-H normalization
   *  - Robust median-filtered auto-unit fallback
   */
  JCAMP.integrateClusters = function (xPpm, y, baseline, clusters, freqMHz, knownTotalH, refCalib) {
    const n = xPpm.length;
    const rawItems = clusters.map((m) => {
      const pHigh = m.peaks[0].ppm + Math.max(0.03, (m.spanHz + 16) / (2 * freqMHz));
      const pLow = m.peaks[m.peaks.length - 1].ppm - Math.max(0.03, (m.spanHz + 16) / (2 * freqMHz));
      let area = 0;
      for (let i = 1; i < n; i++) {
        if (xPpm[i] <= pHigh && xPpm[i] >= pLow) {
          const dx = Math.abs(xPpm[i] - xPpm[i - 1]);
          const val = Math.max(0, 0.5 * (y[i] + y[i - 1]) - baseline);
          area += val * dx;
        }
      }
      return { rawArea: area, pHigh, pLow };
    });

    // Priority 1: Per-multiplet reference calibration (NMRium/TopSpin "Set M_k = N H")
    if (refCalib && Number.isInteger(refCalib.idx) && refCalib.idx >= 0 && refCalib.idx < rawItems.length && refCalib.targetH > 0) {
      const refArea = rawItems[refCalib.idx].rawArea;
      if (refArea > 0) {
        return rawItems.map((it) => ({
          ...it,
          relIntegral: (it.rawArea / refArea) * refCalib.targetH
        }));
      }
    }

    const totalArea = rawItems.reduce((a, b) => a + b.rawArea, 0);
    if (knownTotalH && knownTotalH > 0 && totalArea > 0) {
      return rawItems.map((it) => ({ ...it, relIntegral: (it.rawArea / totalArea) * knownTotalH }));
    }
    const sortedPos = rawItems.map((it) => it.rawArea).filter((a) => a > 0).sort((a, b) => a - b);
    const med = sortedPos.length ? sortedPos[Math.floor(sortedPos.length * 0.5)] : 1;
    const robustMin = sortedPos.find((a) => a >= med * 0.35) || sortedPos[0] || 1;
    return rawItems.map((it) => ({
      ...it,
      relIntegral: robustMin > 0 ? it.rawArea / robustMin : 0
    }));
  };

  /**
   * Automatic asymmetric iterative baseline correction (inspired by nmrglue proc_bl & airPLS).
   * Fast on 65k-point spectra via binned lower-quantile anchors + iterative asymmetric smoothing.
   */
  JCAMP.correctBaseline = function (y, numBins) {
    const n = y.length;
    const B = Math.min(numBins || 140, Math.max(16, Math.floor(n / 16)));
    const binSize = n / B;
    const anchors = new Float64Array(B);

    // Initial robust lower-quantile anchor per bin (ignores sharp positive NMR peaks)
    for (let b = 0; b < B; b++) {
      const s = Math.floor(b * binSize);
      const e = Math.min(n, Math.floor((b + 1) * binSize));
      const vals = [];
      const step = Math.max(1, Math.floor((e - s) / 48));
      for (let i = s; i < e; i += step) vals.push(y[i]);
      vals.sort((a, b2) => a - b2);
      anchors[b] = vals[Math.floor(vals.length * 0.15)] || 0;
    }

    // Asymmetric iterative smoothing (pulls down anchors sitting on broad peaks/humps)
    const smooth = Float64Array.from(anchors);
    for (let iter = 0; iter < 10; iter++) {
      const next = new Float64Array(B);
      next[0] = smooth[0];
      next[B - 1] = smooth[B - 1];
      for (let b = 1; b < B - 1; b++) {
        const avg = 0.25 * smooth[b - 1] + 0.5 * smooth[b] + 0.25 * smooth[b + 1];
        next[b] = Math.min(smooth[b], avg);
      }
      // Gentle symmetric smoothing pass to remove kinks
      for (let b = 1; b < B - 1; b++) {
        smooth[b] = 0.2 * next[b - 1] + 0.6 * next[b] + 0.2 * next[b + 1];
      }
      smooth[0] = next[0];
      smooth[B - 1] = next[B - 1];
    }

    // Interpolate smooth baseline back to full spectrum and subtract
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const pos = (i + 0.5) / binSize - 0.5;
      const b0 = Math.max(0, Math.min(B - 1, Math.floor(pos)));
      const b1 = Math.min(B - 1, b0 + 1);
      const frac = Math.max(0, Math.min(1, pos - b0));
      const bl = smooth[b0] * (1 - frac) + smooth[b1] * frac;
      out[i] = y[i] - bl;
    }
    return out;
  };

  /**
   * Automatic chemical shift calibration / referencing against TMS or residual deuterated solvent
   * (inspired by NMRium chemical shift referencing).
   */
  JCAMP.autoReferenceShift = function (picked, solventName) {
    if (!picked || !picked.solventPeaks || !picked.solventPeaks.length) return null;
    // Prefer TMS (0.000 ppm) if detected
    const tms = picked.solventPeaks.find((p) => p.solventTag === 'TMS');
    if (tms) {
      return { deltaPpm: 0.0 - tms.ppm, refLabel: 'TMS', fromPpm: tms.ppm, toPpm: 0.0 };
    }
    const solvKey = (solventName || '').toUpperCase();
    const targets = [
      { key: 'CDCL3', label: 'CDCl₃', target: 7.260, match: 'CDCl' },
      { key: 'CD3OD', label: 'CD₃OD', target: 3.310, match: 'CD₃OD' },
      { key: 'MEOD', label: 'CD₃OD', target: 3.310, match: 'CD₃OD' },
      { key: 'DMSO', label: 'DMSO-d₆', target: 2.500, match: 'DMSO' },
      { key: 'ACETONE', label: 'Acetone-d₆', target: 2.050, match: 'Acetone' },
      { key: 'D2O', label: 'D₂O (HDO)', target: 4.790, match: 'HDO' }
    ];
    for (const t of targets) {
      if (solvKey.includes(t.key)) {
        const cands = picked.solventPeaks.filter((p) => p.solventTag.includes(t.match));
        if (cands.length) {
          // Pick strongest line in solvent multiplet (central line of pentet/triplet or singlet)
          const strongest = cands.reduce((a, b) => (b.intensity > a.intensity ? b : a), cands[0]);
          return { deltaPpm: t.target - strongest.ppm, refLabel: t.label, fromPpm: strongest.ppm, toPpm: t.target };
        }
      }
    }
    return null;
  };

  /**
   * Downsample large 65k-point spectrum using min-max envelope preserving every sharp peak!
   * Crucial so 1D canvas renders 65,536-point Bruker spectra at 60 FPS without losing narrow singlets!
   */
  JCAMP.downsampleMinMax = function (xPpm, y, targetBins) {
    const n = xPpm.length;
    if (n <= targetBins * 2) return { x: xPpm, y };
    const binSize = n / targetBins;
    const outX = new Float64Array(targetBins * 2);
    const outY = new Float64Array(targetBins * 2);
    for (let b = 0; b < targetBins; b++) {
      const start = Math.floor(b * binSize);
      const end = Math.min(n, Math.floor((b + 1) * binSize));
      let minIdx = start, maxIdx = start;
      let minV = y[start], maxV = y[start];
      for (let i = start + 1; i < end; i++) {
        if (y[i] < minV) { minV = y[i]; minIdx = i; }
        if (y[i] > maxV) { maxV = y[i]; maxIdx = i; }
      }
      // Preserve chronological index order so line drawing stays crisp
      if (minIdx <= maxIdx) {
        outX[2 * b] = xPpm[minIdx]; outY[2 * b] = minV;
        outX[2 * b + 1] = xPpm[maxIdx]; outY[2 * b + 1] = maxV;
      } else {
        outX[2 * b] = xPpm[maxIdx]; outY[2 * b] = maxV;
        outX[2 * b + 1] = xPpm[minIdx]; outY[2 * b + 1] = minV;
      }
    }
    return { x: outX, y: outY };
  };
})(window);
