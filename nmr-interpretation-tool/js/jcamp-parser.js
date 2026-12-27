/**
 * jcamp-parser.js
 * Pure-JS, zero-dependency parser for real experimental NMR spectrum files:
 *  - JCAMP-DX 4.24 / 5.0 / 6.0 (single/multi-block, NTUPLES, AFFN, PAC, SQZ, DIF, DUP)
 *  - CSV / TSV / Space-delimited two-column (ppm/Hz, intensity) text files
 * Plus scale-invariant noise estimation, asymmetric baseline correction,
 * non-overlapping valley-bounded multiplet integration, and TMS/solvent referencing.
 */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});
  const JCAMP = (NMR.JCAMP = {});

  const MAX_EXPANDED_POINTS = 2000000;

  // JCAMP-DX ASDF character tables (IUPAC standard):
  // SQZ (positive): '@'->0, 'A'..'I'->1..9; (negative): 'a'..'i'->-1..-9
  // DIF (positive): '%'->0, 'J'..'R'->1..9; (negative): 'j'..'r'->-1..-9
  // DUP (repeat count): 'S'..'Z'->1..8, 's'->9
  const SQZ_POS = { '@': 0, A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, I: 9 };
  const SQZ_NEG = { a: -1, b: -2, c: -3, d: -4, e: -5, f: -6, g: -7, h: -8, i: -9 };
  const DIF_POS = { '%': 0, J: 1, K: 2, L: 3, M: 4, N: 5, O: 6, P: 7, Q: 8, R: 9 };
  const DIF_NEG = { j: -1, k: -2, l: -3, m: -4, n: -5, o: -6, p: -7, q: -8, r: -9 };
  const DUP_MAP = { S: 1, T: 2, U: 3, V: 4, W: 5, X: 6, Y: 7, Z: 8, s: 9 };

  function normalizeNucleus(raw) {
    const s = String(raw || '').replace(/[\^\s]/g, '').toUpperCase();
    if (!s) return '1H';
    if (s === '1H' || s === 'H1' || s === 'H' || s === 'PROTON') return '1H';
    if (s === '13C' || s === 'C13' || s === 'C' || s === 'CARBON') return '13C';
    return s;
  }

  function detectExperimentType(nucleus, pulseSeq) {
    const ps = String(pulseSeq || '').toLowerCase();
    if (nucleus === '13C') {
      if (ps.includes('dept135') || ps.includes('dept_135') || ps.includes('dept-135')) return 'DEPT-135';
      if (ps.includes('dept')) return 'DEPT';
      if (ps.includes('zgig') || ps.includes('invgate') || ps.includes('quant')) return '13C quantitative';
      if (ps.includes('zggd') || ps.includes('coupled')) return '13C coupled';
      return '13C{1H}';
    }
    if (nucleus === '1H') return '1H';
    return 'unsupported';
  }

  function decodeAsdfLine(line, lineNo, maxRemaining) {
    // Strip inline $$ comments
    const commentIdx = line.indexOf('$$');
    const clean = (commentIdx >= 0 ? line.slice(0, commentIdx) : line).trim();
    if (!clean) return { xStart: null, values: [], lastWasDif: false };

    // Extract leading X coordinate (supports AFFN scientific notation and leading-dot decimals)
    const xMatch = clean.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]\d+)?)(.*)$/);
    if (!xMatch) {
      throw new Error(`JCAMP-DX 第 ${lineNo} 行无法解析起始 X 坐标: "${clean.slice(0, 40)}"`);
    }
    const xStart = Number(xMatch[1]);
    if (!Number.isFinite(xStart)) {
      throw new Error(`JCAMP-DX 第 ${lineNo} 行 X 坐标无效: "${xMatch[1]}"`);
    }
    const restStr = xMatch[2];

    // Strict left-to-right tokenizer distinguishing AFFN scientific notation from ASDF tokens
    const values = [];
    let lastDif = 0;
    let prevWasDif = false;
    let pos = 0;
    const len = restStr.length;

    while (pos < len) {
      // Skip whitespace and AFFN separators (comma / semicolon)
      const ws = restStr.slice(pos).match(/^[\s,;]+/);
      if (ws) {
        pos += ws[0].length;
        if (pos >= len) break;
      }

      const slice = restStr.slice(pos);
      if (slice[0] === '?') {
        throw new Error(`JCAMP-DX 第 ${lineNo} 行包含缺失值标记 '?'，无法安全重建连续谱图。`);
      }

      // 1. AFFN number (including scientific notation like 1E-03, .5, -2.4e+2) — matched BEFORE ASDF letters
      const affn = slice.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]\d+)?)/);
      if (affn) {
        const num = Number(affn[1]);
        if (!Number.isFinite(num)) {
          throw new Error(`JCAMP-DX 第 ${lineNo} 行数值非法: "${affn[1]}"`);
        }
        values.push(num);
        lastDif = 0;
        prevWasDif = false;
        pos += affn[1].length;
        if (values.length > maxRemaining) {
          throw new Error(`JCAMP-DX 数据点数超出安全上限 (${MAX_EXPANDED_POINTS})，已中止解析。`);
        }
        continue;
      }

      // 2. ASDF token (SQZ / DIF / DUP)
      const asdf = slice.match(/^([@A-Ia-i%J-Rj-rS-Zs])([0-9]*)/);
      if (asdf) {
        const ch = asdf[1];
        const rest = asdf[2];
        pos += asdf[0].length;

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
          prevWasDif = true;
          const dif = parseInt(String(DIF_POS[ch]) + rest, 10);
          const prev = values.length ? values[values.length - 1] : 0;
          values.push(prev + dif);
          lastDif = dif;
        } else if (ch in DIF_NEG) {
          prevWasDif = true;
          const dif = -parseInt(String(-DIF_NEG[ch]) + rest, 10);
          const prev = values.length ? values[values.length - 1] : 0;
          values.push(prev + dif);
          lastDif = dif;
        } else if (ch in DUP_MAP) {
          if (!values.length) {
            throw new Error(`JCAMP-DX 第 ${lineNo} 行 DUP 编码 "${asdf[0]}" 缺少前导数据点。`);
          }
          const count = parseInt(String(DUP_MAP[ch]) + rest, 10);
          if (!Number.isSafeInteger(count) || count < 1 || count - 1 > maxRemaining - values.length) {
            throw new Error(`JCAMP-DX 第 ${lineNo} 行 DUP 重复次数异常 (${asdf[0]})，超出安全点数上限。`);
          }
          for (let r = 1; r < count; r++) {
            const prev = values[values.length - 1];
            values.push(prevWasDif ? prev + lastDif : prev);
          }
        }
        if (values.length > maxRemaining) {
          throw new Error(`JCAMP-DX 数据点数超出安全上限 (${MAX_EXPANDED_POINTS})，已中止解析。`);
        }
        continue;
      }

      throw new Error(`JCAMP-DX 第 ${lineNo} 行存在未识别数据字符: "${slice.slice(0, 20)}"`);
    }

    return { xStart, values, lastWasDif: prevWasDif };
  }

  /**
   * Parse a JCAMP-DX (.jdx / .dx) text into { meta, xPpm, y }
   * Isolates blocks cleanly, validates NTUPLES symbols/factors, rejects time-domain FID,
   * verifies DIF cross-line checkpoints, point counts, and SHIFT REFERENCE bounds.
   */
  JCAMP.parseJCAMP = function (text) {
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const sharedMeta = {
      title: '',
      nucleus: '1H',
      freqMHz: 400.0,
      solvent: '',
      pulseSeq: ''
    };

    const makeBlock = () => ({
      meta: {
        title: sharedMeta.title || 'Experimental NMR Spectrum',
        nucleus: sharedMeta.nucleus,
        experimentType: '1H',
        dataType: '',
        freqMHz: sharedMeta.freqMHz,
        solvent: sharedMeta.solvent,
        pulseSeq: sharedMeta.pulseSeq,
        xUnits: '',
        firstX: null,
        lastX: null,
        deltaX: null,
        xFactor: 1.0,
        yFactor: 1.0,
        nPoints: 0,
        minY: null,
        maxY: null,
        isNtuples: false,
        shiftRef: null,
        parseWarnings: []
      },
      ntuples: { symbols: [], varNames: [], units: [], factors: [], firsts: [], lasts: [], dims: [], xCol: 0, yCol: 1 },
      rawY: [],
      rawX: [],
      hasData: false,
      isTimeDomain: false
    });

    let cur = makeBlock();
    const completedBlocks = [];
    let inXYData = false;
    let inXYPoints = false;
    let isDifMode = false;
    let lastRawUnscaledY = null;
    let expectedXCol = 0;
    let expectedYCol = 1;

    const finalizeBlock = (blk) => {
      if (blk.hasData && blk.rawY.length > 0) {
        completedBlocks.push(blk);
      }
    };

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

        if (rawKey === 'TITLE') {
          if (cur.hasData) {
            finalizeBlock(cur);
            cur = makeBlock();
          }
          if (val) {
            cur.meta.title = val;
            if (!sharedMeta.title) sharedMeta.title = val;
          }
        } else if (rawKey === 'END') {
          if (cur.hasData) {
            finalizeBlock(cur);
            cur = makeBlock();
          }
          continue;
        } else if (rawKey === 'DATA TYPE') {
          cur.meta.dataType = val.toUpperCase();
          if (cur.meta.dataType.includes('FID')) {
            cur.isTimeDomain = true;
          }
        } else if (rawKey === '.OBSERVE FREQUENCY' || rawKey === 'SF') {
          const f = parseFloat(val);
          if (Number.isFinite(f) && f > 1) {
            cur.meta.freqMHz = f;
            sharedMeta.freqMHz = f;
          }
        } else if (rawKey === '.OBSERVE NUCLEUS') {
          const cleanNuc = normalizeNucleus(val);
          cur.meta.nucleus = cleanNuc;
          sharedMeta.nucleus = cleanNuc;
        } else if (rawKey === '.SOLVENT NAME' || rawKey === '$SOLVENT') {
          const s = val.replace(/[<>]/g, '').trim();
          if (s) {
            cur.meta.solvent = s;
            sharedMeta.solvent = s;
          }
        } else if (rawKey === '.PULSE SEQUENCE') {
          cur.meta.pulseSeq = val;
          sharedMeta.pulseSeq = val;
        } else if (rawKey === 'XUNITS') {
          cur.meta.xUnits = val.toUpperCase();
          if (/\b(SEC|SECONDS|S|TIME|MS)\b/.test(cur.meta.xUnits)) {
            cur.isTimeDomain = true;
          }
        } else if (rawKey === 'FIRSTX') {
          const v = Number(val);
          if (Number.isFinite(v)) cur.meta.firstX = v;
        } else if (rawKey === 'LASTX') {
          const v = Number(val);
          if (Number.isFinite(v)) cur.meta.lastX = v;
        } else if (rawKey === 'DELTAX') {
          const v = Number(val);
          if (Number.isFinite(v)) cur.meta.deltaX = v;
        } else if (rawKey === 'XFACTOR') {
          const xf = Number(val);
          if (Number.isFinite(xf)) cur.meta.xFactor = xf;
        } else if (rawKey === 'YFACTOR') {
          const yf = Number(val);
          if (Number.isFinite(yf)) cur.meta.yFactor = yf;
        } else if (rawKey === 'NPOINTS') {
          const np = parseInt(val, 10);
          if (Number.isFinite(np) && np > 0) cur.meta.nPoints = np;
        } else if (rawKey === 'MINY') {
          cur.meta.minY = parseFloat(val);
        } else if (rawKey === 'MAXY') {
          cur.meta.maxY = parseFloat(val);
        } else if (rawKey === 'DATA CLASS' && val.toUpperCase().includes('NTUPLES')) {
          cur.meta.isNtuples = true;
        } else if (rawKey === '.SHIFT REFERENCE') {
          const sp = val.split(',').map((s) => s.trim());
          if (sp.length >= 4) {
            const ptIdx = parseInt(sp[2], 10);
            const refPpm = Number(sp[3]);
            if (Number.isFinite(ptIdx) && Number.isFinite(refPpm)) {
              cur.meta.shiftRef = { type: sp[0], name: sp[1], point: ptIdx, ppm: refPpm };
            }
          }
        } else if (rawKey === 'SYMBOL' && cur.meta.isNtuples) {
          cur.ntuples.symbols = val.split(',').map((s) => s.trim().toUpperCase());
        } else if (rawKey === 'VAR_NAME' && cur.meta.isNtuples) {
          cur.ntuples.varNames = val.split(',').map((s) => s.trim().toUpperCase());
        } else if (rawKey === 'VAR_DIM' && cur.meta.isNtuples) {
          cur.ntuples.dims = val.split(',').map((s) => parseInt(s.trim(), 10));
        } else if (rawKey === 'UNITS' && cur.meta.isNtuples) {
          cur.ntuples.units = val.split(',').map((s) => s.trim().toUpperCase());
        } else if (rawKey === 'FACTOR' && cur.meta.isNtuples) {
          cur.ntuples.factors = val.split(',').map((s) => Number(s.trim()));
        } else if (rawKey === 'FIRST' && cur.meta.isNtuples) {
          cur.ntuples.firsts = val.split(',').map((s) => Number(s.trim()));
        } else if (rawKey === 'LAST' && cur.meta.isNtuples) {
          cur.ntuples.lasts = val.split(',').map((s) => Number(s.trim()));
        } else if (rawKey === 'DATA TABLE' && !cur.hasData) {
          const uVal = val.toUpperCase();
          // Determine NTUPLES column mapping from SYMBOL/VAR_NAME and DATA TABLE declaration
          const symMatch = uVal.match(/\(\s*([A-Z0-9]+)\+\+\(\s*([A-Z0-9]+)\.\.([A-Z0-9]+)\s*\)\s*\)/);
          let isRealTable = uVal.includes('R..R') || uVal.includes('Y..Y');
          expectedXCol = 0;
          expectedYCol = 1;
          if (symMatch && cur.ntuples.symbols.length) {
            const xSym = symMatch[1];
            const ySym = symMatch[2];
            const xi = cur.ntuples.symbols.indexOf(xSym);
            const yi = cur.ntuples.symbols.indexOf(ySym);
            if (xi >= 0) expectedXCol = xi;
            if (yi >= 0) expectedYCol = yi;
            const yVarName = (cur.ntuples.varNames[expectedYCol] || '').toUpperCase();
            if (ySym === 'I' || yVarName.includes('IMAG')) {
              isRealTable = false;
            } else if (ySym === 'R' || ySym === 'Y' || yVarName.includes('REAL')) {
              isRealTable = true;
            }
          }
          if (isRealTable) {
            const nt = cur.ntuples;
            const xUnit = nt.units[expectedXCol] || '';
            if (xUnit) {
              cur.meta.xUnits = xUnit;
              if (/\b(SEC|SECONDS|S|TIME|MS)\b/.test(xUnit)) cur.isTimeDomain = true;
            }
            if (Number.isFinite(nt.factors[expectedXCol])) cur.meta.xFactor = nt.factors[expectedXCol];
            if (Number.isFinite(nt.factors[expectedYCol])) cur.meta.yFactor = nt.factors[expectedYCol];
            if (cur.meta.firstX === null && Number.isFinite(nt.firsts[expectedXCol])) cur.meta.firstX = nt.firsts[expectedXCol];
            if (cur.meta.lastX === null && Number.isFinite(nt.lasts[expectedXCol])) cur.meta.lastX = nt.lasts[expectedXCol];
            if (!cur.meta.nPoints && Number.isFinite(nt.dims[expectedXCol]) && nt.dims[expectedXCol] > 0) {
              cur.meta.nPoints = nt.dims[expectedXCol];
            }
            if (!cur.isTimeDomain) {
              inXYData = true;
              isDifMode = false;
              lastRawUnscaledY = null;
            }
          }
        } else if (rawKey === 'XYDATA' && !cur.hasData) {
          if (!cur.isTimeDomain) {
            inXYData = true;
            isDifMode = false;
            lastRawUnscaledY = null;
          }
        } else if (rawKey === 'XYPOINTS' && !cur.hasData) {
          if (!cur.isTimeDomain) {
            inXYPoints = true;
          }
        }
        continue;
      }

      if (inXYData) {
        const limit = cur.meta.nPoints > 0
          ? Math.min(MAX_EXPANDED_POINTS, cur.meta.nPoints + 16384)
          : MAX_EXPANDED_POINTS;
        const remaining = limit - cur.rawY.length;
        if (remaining <= 0) {
          throw new Error(`JCAMP-DX 解码点数超过允许上限 (${limit})，文件可能损坏。`);
        }
        const decoded = decodeAsdfLine(line, i + 1, remaining + 2);
        if (!decoded.values.length) continue;

        let startIdx = 0;
        if (isDifMode && cur.rawY.length > 0) {
          // IUPAC JCAMP-DX DIF checkpoint validation: first Y of line k+1 MUST equal last Y of line k
          const chk = decoded.values[0];
          const tol = Math.max(1e-6, Math.abs(lastRawUnscaledY) * 1e-4);
          if (Math.abs(chk - lastRawUnscaledY) > tol) {
            throw new Error(
              `JCAMP-DX 第 ${i + 1} 行 DIF 跨行校验点不一致（期望 ${lastRawUnscaledY}，实得 ${chk}），数据可能已截断或损坏。`
            );
          }
          startIdx = 1;
        }
        for (let k = startIdx; k < decoded.values.length; k++) {
          cur.rawY.push(decoded.values[k] * cur.meta.yFactor);
        }
        lastRawUnscaledY = decoded.values[decoded.values.length - 1];
        isDifMode = decoded.lastWasDif;
        cur.hasData = true;
      } else if (inXYPoints) {
        const pairs = line.trim().split(/[;\s]+/).filter(Boolean);
        for (const p of pairs) {
          const parts = p.split(',');
          if (parts.length >= 2) {
            const xv = Number(parts[0]);
            const yv = Number(parts[1]);
            if (Number.isFinite(xv) && Number.isFinite(yv)) {
              if (cur.rawY.length >= MAX_EXPANDED_POINTS) {
                throw new Error(`JCAMP-DX XYPOINTS 点数超出安全上限 (${MAX_EXPANDED_POINTS})。`);
              }
              cur.rawX.push(xv * cur.meta.xFactor);
              cur.rawY.push(yv * cur.meta.yFactor);
              cur.hasData = true;
            }
          }
        }
      }
    }

    finalizeBlock(cur);

    // Pick first valid processed 1D frequency-domain spectrum block
    const chosen = completedBlocks.find((b) => !b.isTimeDomain && b.rawY.length >= 8);
    if (!chosen) {
      if (completedBlocks.some((b) => b.isTimeDomain) || cur.isTimeDomain) {
        throw new Error('检测到未傅里叶变换的时域 NMR FID 数据，请先在 TopSpin/MestReNova 中执行 FT 后导出频域 1D 谱图。');
      }
      throw new Error('未能从 JCAMP-DX 文件中解析出有效频域谱图数据点 (XYDATA/XYPOINTS)。');
    }

    const { meta, rawY, rawX } = chosen;
    meta.experimentType = detectExperimentType(meta.nucleus, meta.pulseSeq);
    const n = rawY.length;

    // Validate declared NPOINTS / VAR_DIM against decoded point count
    if (meta.nPoints > 0 && n !== meta.nPoints) {
      throw new Error(`JCAMP-DX 点数校验失败：文件声明 ${meta.nPoints} 点，实际解码 ${n} 点。`);
    }
    meta.nPoints = n;

    const xPpm = new Float64Array(n);
    const y = new Float64Array(n);
    const xUnitsUpper = (meta.xUnits || 'PPM').toUpperCase();
    const isHz = xUnitsUpper.includes('HZ');
    if (xUnitsUpper && !isHz && !xUnitsUpper.includes('PPM') && !xUnitsUpper.includes('DELTA') && !xUnitsUpper.includes('ARBITRARY')) {
      throw new Error(`不支持的 JCAMP-DX 横轴单位: "${meta.xUnits}"（仅支持 PPM 或 HZ 频域谱图）。`);
    }
    const div = isHz ? meta.freqMHz : 1.0;

    if (rawX.length === n) {
      for (let i = 0; i < n; i++) {
        xPpm[i] = rawX[i] / div;
        y[i] = rawY[i];
      }
    } else {
      if (meta.firstX === null || meta.lastX === null || !Number.isFinite(meta.firstX) || !Number.isFinite(meta.lastX)) {
        throw new Error('JCAMP-DX 缺少有效的 FIRSTX / LASTX 坐标边界，无法可靠构建化学位移轴。');
      }
      const fx = meta.firstX;
      const lx = meta.lastX;
      const step = (lx - fx) / (n - 1);
      if (meta.deltaX !== null && Number.isFinite(meta.deltaX) && Math.abs(step) > 1e-12) {
        const relErr = Math.abs(step - meta.deltaX) / Math.max(Math.abs(step), Math.abs(meta.deltaX));
        if (relErr > 0.02) {
          throw new Error(`JCAMP-DX X 轴步长不一致：DELTAX=${meta.deltaX}，但 (LASTX-FIRSTX)/(N-1)=${step.toFixed(6)}。`);
        }
      }
      for (let i = 0; i < n; i++) {
        xPpm[i] = (fx + i * step) / div;
        y[i] = rawY[i];
      }
    }

    // Apply Bruker JCAMP-DX 6.0 ##.SHIFT REFERENCE calibration (strictly validating 1-based point index)
    if (meta.shiftRef && n > 1) {
      const pt = meta.shiftRef.point;
      if (!Number.isInteger(pt) || pt < 1 || pt > n) {
        throw new Error(`JCAMP-DX ##.SHIFT REFERENCE 参考点索引越界 (${pt}，有效范围 1–${n})。`);
      }
      const refIdx = pt - 1;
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
   * Preserves empty columns in delimited files, strictly validates numbers, and ensures monotonic descending X.
   */
  JCAMP.parseCSV = function (text, freqMHz, unit, nucleus) {
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const numRe = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
    const pairs = [];
    let skippedRows = 0;

    for (const l of lines) {
      const t = l.trim();
      if (!t || t.startsWith('#')) continue;
      let cols;
      if (t.includes('\t')) cols = t.split('\t');
      else if (t.includes(',')) cols = t.split(',');
      else if (t.includes(';')) cols = t.split(';');
      else cols = t.split(/\s+/);

      if (cols.length < 2) continue;
      const c0 = cols[0].trim();
      const c1 = cols[1].trim();
      if (!numRe.test(c0) || !numRe.test(c1)) {
        // Header or malformed/missing column row
        if (pairs.length > 0) skippedRows++;
        continue;
      }
      const xv = Number(c0);
      const yv = Number(c1);
      if (Number.isFinite(xv) && Number.isFinite(yv)) {
        pairs.push([unit === 'Hz' ? xv / (freqMHz || 400) : xv, yv]);
      }
    }
    if (pairs.length < 8) {
      throw new Error('CSV/TSV 有效数值对不足（需至少 8 行两列纯数值：化学位移/频率, 强度）。');
    }

    // Check monotonicity; sort descending if non-monotonic so downstream interpolation & binary search stay exact
    let asc = true;
    let desc = true;
    for (let i = 1; i < pairs.length; i++) {
      if (pairs[i][0] < pairs[i - 1][0]) asc = false;
      if (pairs[i][0] > pairs[i - 1][0]) desc = false;
    }
    const warnings = [];
    if (skippedRows > 0) {
      warnings.push(`CSV 导入时跳过了 ${skippedRows} 行缺失或非纯数值行。`);
    }
    if (!asc && !desc) {
      pairs.sort((a, b) => b[0] - a[0]);
      warnings.push('检测到 CSV 横坐标非单调排列，已按化学位移降序自动重排。');
    } else if (asc && !desc) {
      pairs.reverse();
    }

    const xPpm = new Float64Array(pairs.length);
    const y = new Float64Array(pairs.length);
    for (let i = 0; i < pairs.length; i++) {
      xPpm[i] = pairs[i][0];
      y[i] = pairs[i][1];
    }
    const nuc = normalizeNucleus(nucleus || '1H');
    return {
      meta: {
        title: 'Imported CSV/TSV Spectrum',
        nucleus: nuc,
        experimentType: detectExperimentType(nuc, ''),
        freqMHz: freqMHz || 400,
        solvent: '',
        xUnits: 'PPM',
        nPoints: xPpm.length,
        parseWarnings: warnings
      },
      xPpm,
      y
    };
  };

  /**
   * Build deuterated solvent / internal standard exclusion zones for 1H or 13C.
   */
  function getSolventZones(xPpm, y, baseline, solventRaw, nucleus) {
    const n = xPpm.length;
    const solvKey = (solventRaw || '').toUpperCase();
    const zones = [];

    if (nucleus === '13C') {
      zones.push({ name: 'TMS', min: -0.35, max: 0.35 });
      if (solvKey.includes('CDCL3') || solvKey.includes('CHLOROFORM')) {
        zones.push({ name: 'CDCl₃ 溶剂峰', min: 76.4, max: 77.9 });
      } else if (solvKey.includes('CD3OD') || solvKey.includes('MEOD') || solvKey.includes('METHANOL')) {
        zones.push({ name: 'CD₃OD 溶剂峰', min: 48.2, max: 49.8 });
      } else if (solvKey.includes('DMSO')) {
        zones.push({ name: 'DMSO-d₆ 溶剂峰', min: 38.7, max: 40.4 });
      } else if (solvKey.includes('ACETONE')) {
        zones.push({ name: 'Acetone-d₆ 溶剂峰', min: 29.0, max: 30.6 });
        zones.push({ name: 'Acetone-d₆ 羰基峰', min: 205.5, max: 207.2 });
      } else if (solvKey.includes('C6D6') || solvKey.includes('BENZENE')) {
        zones.push({ name: 'C₆D₆ 溶剂峰', min: 127.4, max: 128.8 });
      }
      return zones;
    }

    // 1H: Narrow TMS zone [-0.045, +0.045] so silicone grease at 0.07 ppm (Fulmer 2010) is NOT misclassified as TMS!
    zones.push({ name: 'TMS', min: -0.045, max: 0.045 });
    if (solvKey.includes('CDCL3') || solvKey.includes('CHLOROFORM')) {
      let cdcl3Center = 7.26;
      let cdcl3Max = -1;
      for (let i = 0; i < n; i++) {
        if (xPpm[i] >= 7.23 && xPpm[i] <= 7.295 && y[i] - baseline > cdcl3Max) {
          cdcl3Max = y[i] - baseline;
          cdcl3Center = xPpm[i];
        }
      }
      zones.push({ name: 'CDCl₃ 溶剂峰', min: cdcl3Center - 0.014, max: cdcl3Center + 0.014 });
      zones.push({ name: 'H₂O 残余水峰', min: 1.50, max: 1.62 });
    } else if (solvKey.includes('CD3OD') || solvKey.includes('MEOD') || solvKey.includes('METHANOL')) {
      zones.push({ name: 'CD₃OD 溶剂峰', min: 3.25, max: 3.37 });
      zones.push({ name: 'HDO/水峰', min: 4.70, max: 5.05 });
    } else if (solvKey.includes('DMSO')) {
      zones.push({ name: 'DMSO-d₆ 溶剂峰', min: 2.44, max: 2.55 });
      zones.push({ name: 'H₂O 残余水峰', min: 3.26, max: 3.40 });
    } else if (solvKey.includes('D2O')) {
      zones.push({ name: 'HDO/D₂O 溶剂峰', min: 4.65, max: 4.95 });
    } else if (solvKey.includes('ACETONE')) {
      zones.push({ name: 'Acetone-d₆ 溶剂峰', min: 2.00, max: 2.11 });
      zones.push({ name: 'H₂O 残余水峰', min: 2.74, max: 2.88 });
    } else if (solvKey.includes('C6D6') || solvKey.includes('BENZENE')) {
      zones.push({ name: 'C₆D₆ 溶剂峰', min: 7.10, max: 7.22 });
    } else if (solvKey.includes('CD3CN') || solvKey.includes('ACETONITRILE')) {
      zones.push({ name: 'CD₃CN 溶剂峰', min: 1.88, max: 2.00 });
      zones.push({ name: 'H₂O 残余水峰', min: 2.08, max: 2.20 });
    }
    return zones;
  }

  /**
   * Robust scale-invariant noise-adaptive automatic peak picker + solvent/TMS tagger
   */
  JCAMP.autoPickPeaks = function (xPpm, y, meta, options) {
    const nuc = normalizeNucleus((meta && meta.nucleus) || '1H');
    const opts = Object.assign(
      {
        thresholdRatio: 0.025,
        minSeparationHz: nuc === '13C' ? 2.0 : 0.65,
        ppmMin: nuc === '13C' ? -15 : -0.5,
        ppmMax: nuc === '13C' ? 235 : 14.5,
        excludeSolvent: true
      },
      options || {}
    );

    const n = y.length;
    const freqMHz = (meta && meta.freqMHz) || 400;

    // 1. Scale-invariant median baseline & MAD noise estimation
    const sample = [];
    const stride = Math.max(1, Math.floor(n / 2048));
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (let i = 0; i < n; i += stride) {
      const v = y[i];
      sample.push(v);
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    sample.sort((a, b) => a - b);
    const baseline = sample[Math.floor(sample.length * 0.5)] || 0;
    const absDev = sample.map((v) => Math.abs(v - baseline)).sort((a, b) => a - b);
    const dynRange = Math.max(maxVal - minVal, 0);
    const rawMad = absDev[Math.floor(absDev.length * 0.5)] || 0;
    const mad = rawMad > 0 ? rawMad : Math.max(dynRange * 1e-6, 1e-12);
    const noiseSigma = 1.4826 * mad;

    // 2. Identify solvent/water/TMS windows
    const excludeZones = getSolventZones(xPpm, y, baseline, meta && meta.solvent, nuc);
    const tagZone = (ppm) => {
      for (const z of excludeZones) {
        if (ppm >= z.min && ppm <= z.max) return z.name;
      }
      return null;
    };

    // Find max sample peak height (excluding huge solvent peaks)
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
    if (!(refMax > 0)) {
      return {
        baseline,
        noiseSigma,
        snr: 0,
        minHeight: 0,
        allPeaks: [],
        solventPeaks: [],
        samplePeaks: [],
        excludeZones,
        excludedSolvent: !!opts.excludeSolvent
      };
    }

    const minHeight = Math.max(noiseSigma * 8, refMax * opts.thresholdRatio);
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
        const ym = y[i - 1] - baseline;
        const y0 = v;
        const yp = y[i + 1] - baseline;
        const denom = ym - 2 * y0 + yp;
        let delta = 0;
        if (Math.abs(denom) > 1e-12) {
          delta = Math.max(-0.5, Math.min(0.5, (0.5 * (ym - yp)) / denom));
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
      snr: refMax / Math.max(1e-12, noiseSigma),
      minHeight,
      allPeaks: peaks,
      solventPeaks,
      samplePeaks,
      excludeZones,
      excludedSolvent: !!opts.excludeSolvent
    };
  };

  /**
   * Integrate each multiplet cluster directly from the real experimental XY curve
   * using strictly NON-OVERLAPPING valley-clipped bounds and signed baseline-corrected trapezoid rule!
   * Supports:
   *  - Stable per-peak reference calibration by centerPpm (or fallback idx): refCalib = { centerPpm, targetH, idx }
   *  - Known total-H normalization
   *  - Robust median-filtered auto-unit fallback
   *  - Optional solvent exclusion zones so masked solvent centers are NOT silently summed into sample peaks!
   */
  JCAMP.integrateClusters = function (xPpm, y, baseline, clusters, freqMHz, knownTotalH, refCalib, excludeZones) {
    const n = xPpm.length;
    if (!clusters || !clusters.length) return [];

    // Order clusters by descending ppm so adjacent pairs can be split cleanly at local valleys
    const ordered = clusters.map((m, origIdx) => {
      const margin = Math.max(0.025, Math.min(0.08, (m.spanHz + 14) / (2 * freqMHz)));
      const pHigh = m.peaks[0].ppm + margin;
      const pLow = m.peaks[m.peaks.length - 1].ppm - margin;
      return { origIdx, m, pHigh, pLow, clipped: false, solventExcluded: false };
    });
    ordered.sort((a, b) => b.m.centerPpm - a.m.centerPpm);

    // Helper: find local intensity minimum (valley) between ppmLo and ppmHi in descending xPpm
    const findValleyPpm = (hiPpm, loPpm) => {
      let bestPpm = 0.5 * (hiPpm + loPpm);
      let bestY = Infinity;
      for (let i = 0; i < n; i++) {
        const x = xPpm[i];
        if (x <= hiPpm && x >= loPpm) {
          if (y[i] < bestY) {
            bestY = y[i];
            bestPpm = x;
          }
        }
      }
      return bestPpm;
    };

    // Enforce strictly disjoint bounds between adjacent multiplets
    for (let k = 0; k < ordered.length - 1; k++) {
      const left = ordered[k];      // higher ppm
      const right = ordered[k + 1]; // lower ppm
      if (left.pLow < right.pHigh) {
        const innerHi = left.m.peaks[left.m.peaks.length - 1].ppm;
        const innerLo = right.m.peaks[0].ppm;
        const splitPpm = innerHi > innerLo ? findValleyPpm(innerHi, innerLo) : 0.5 * (left.m.centerPpm + right.m.centerPpm);
        left.pLow = splitPpm;
        right.pHigh = splitPpm;
        left.clipped = true;
        right.clipped = true;
      }
    }

    const activeExcl = Array.isArray(excludeZones) ? excludeZones : [];
    const inExcludedZone = (ppm) => {
      for (const z of activeExcl) {
        if (ppm >= z.min && ppm <= z.max) return true;
      }
      return false;
    };

    const rawItems = new Array(clusters.length);
    for (const item of ordered) {
      let area = 0;
      let hitSolvent = false;
      for (let i = 1; i < n; i++) {
        const midX = 0.5 * (xPpm[i] + xPpm[i - 1]);
        if (midX <= item.pHigh && midX >= item.pLow) {
          if (activeExcl.length && inExcludedZone(midX)) {
            hitSolvent = true;
            continue;
          }
          const dx = Math.abs(xPpm[i] - xPpm[i - 1]);
          const val = 0.5 * (y[i] + y[i - 1]) - baseline;
          area += val * dx;
        }
      }
      rawItems[item.origIdx] = {
        rawArea: Math.max(0, area),
        pHigh: item.pHigh,
        pLow: item.pLow,
        clipped: item.clipped,
        solventExcluded: hitSolvent
      };
    }

    // Priority 1: Per-multiplet reference calibration (match by stable centerPpm first, fallback to idx)
    if (refCalib && refCalib.targetH > 0) {
      let refIdx = -1;
      if (Number.isFinite(refCalib.centerPpm)) {
        let bestD = Infinity;
        clusters.forEach((m, i) => {
          const d = Math.abs(m.centerPpm - refCalib.centerPpm);
          if (d < bestD && d <= 0.08) {
            bestD = d;
            refIdx = i;
          }
        });
      } else if (Number.isInteger(refCalib.idx) && refCalib.idx >= 0 && refCalib.idx < rawItems.length) {
        refIdx = refCalib.idx;
      }
      if (refIdx >= 0 && rawItems[refIdx].rawArea > 0) {
        const refArea = rawItems[refIdx].rawArea;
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
   * Automatic asymmetric iterative baseline correction (lower-quantile binned anchors + asymmetric smoothing).
   * Safely handles short arrays without creating empty bins or artificial ramps.
   */
  JCAMP.correctBaseline = function (y, numBins) {
    const n = y.length;
    const out = new Float64Array(n);
    if (n === 0) return out;

    // For very short arrays, subtract a single constant lower-quantile baseline to avoid empty-bin artifacts
    if (n < 32) {
      const sorted = Array.from(y).sort((a, b) => a - b);
      const base = sorted[Math.floor(sorted.length * 0.15)] || 0;
      for (let i = 0; i < n; i++) out[i] = y[i] - base;
      return out;
    }

    const B = Math.min(numBins || 140, Math.max(2, Math.floor(n / 16)));
    const binSize = n / B;
    const anchors = new Float64Array(B);

    for (let b = 0; b < B; b++) {
      const s = Math.floor(b * binSize);
      const e = Math.max(s + 1, Math.min(n, Math.floor((b + 1) * binSize)));
      const vals = [];
      const step = Math.max(1, Math.floor((e - s) / 48));
      for (let i = s; i < e; i += step) vals.push(y[i]);
      vals.sort((a, b2) => a - b2);
      anchors[b] = vals[Math.floor(vals.length * 0.15)];
    }

    const smooth = Float64Array.from(anchors);
    for (let iter = 0; iter < 10; iter++) {
      const next = new Float64Array(B);
      next[0] = smooth[0];
      next[B - 1] = smooth[B - 1];
      for (let b = 1; b < B - 1; b++) {
        const avg = 0.25 * smooth[b - 1] + 0.5 * smooth[b] + 0.25 * smooth[b + 1];
        next[b] = Math.min(smooth[b], avg);
      }
      for (let b = 1; b < B - 1; b++) {
        smooth[b] = 0.2 * next[b - 1] + 0.6 * next[b] + 0.2 * next[b + 1];
      }
      smooth[0] = next[0];
      smooth[B - 1] = next[B - 1];
    }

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
   * Automatic chemical shift calibration / referencing against TMS or residual deuterated solvent.
   * Picks the STRONGEST central candidate (not the first sideband!), avoids misidentifying
   * silicone grease (0.07 ppm in CDCl3) as TMS, and supports both 1H and 13C solvent anchors.
   */
  JCAMP.autoReferenceShift = function (picked, solventName, nucleus) {
    if (!picked || !picked.solventPeaks || !picked.solventPeaks.length) return null;
    const nuc = normalizeNucleus(nucleus || '1H');

    // 1. Prefer strongest TMS candidate strictly within narrow 0.000 ± 0.045 ppm (1H) or ± 0.35 ppm (13C)
    const tmsCands = picked.solventPeaks.filter((p) => p.solventTag === 'TMS');
    if (tmsCands.length) {
      const strongestTms = tmsCands.reduce((a, b) => (b.intensity > a.intensity ? b : a), tmsCands[0]);
      return {
        deltaPpm: 0.0 - strongestTms.ppm,
        refLabel: 'TMS',
        fromPpm: strongestTms.ppm,
        toPpm: 0.0
      };
    }

    const solvKey = (solventName || '').toUpperCase();
    const targets = nuc === '13C'
      ? [
          { keys: ['CDCL3', 'CHLOROFORM'], label: 'CDCl₃ (¹³C)', target: 77.16, match: 'CDCl' },
          { keys: ['CD3OD', 'MEOD', 'METHANOL'], label: 'CD₃OD (¹³C)', target: 49.00, match: 'CD₃OD' },
          { keys: ['DMSO'], label: 'DMSO-d₆ (¹³C)', target: 39.52, match: 'DMSO' },
          { keys: ['ACETONE'], label: 'Acetone-d₆ (¹³C)', target: 29.84, match: 'Acetone' },
          { keys: ['C6D6', 'BENZENE'], label: 'C₆D₆ (¹³C)', target: 128.06, match: 'C₆D₆' }
        ]
      : [
          { keys: ['CDCL3', 'CHLOROFORM'], label: 'CDCl₃', target: 7.260, match: 'CDCl' },
          { keys: ['CD3OD', 'MEOD', 'METHANOL'], label: 'CD₃OD', target: 3.310, match: 'CD₃OD' },
          { keys: ['DMSO'], label: 'DMSO-d₆', target: 2.500, match: 'DMSO' },
          { keys: ['ACETONE'], label: 'Acetone-d₆', target: 2.050, match: 'Acetone' },
          { keys: ['D2O'], label: 'D₂O (HDO)', target: 4.790, match: 'HDO' },
          { keys: ['C6D6', 'BENZENE'], label: 'C₆D₆', target: 7.160, match: 'C₆D₆' },
          { keys: ['CD3CN', 'ACETONITRILE'], label: 'CD₃CN', target: 1.940, match: 'CD₃CN' }
        ];

    for (const t of targets) {
      if (t.keys.some((k) => solvKey.includes(k))) {
        const cands = picked.solventPeaks.filter((p) => p.solventTag.includes(t.match));
        if (cands.length) {
          const strongest = cands.reduce((a, b) => (b.intensity > a.intensity ? b : a), cands[0]);
          return { deltaPpm: t.target - strongest.ppm, refLabel: t.label, fromPpm: strongest.ppm, toPpm: t.target };
        }
      }
    }
    return null;
  };

  /**
   * Compute cumulative integral curve on full-resolution data, then downsample for accurate Canvas rendering!
   */
  JCAMP.computeFullCumulativeIntegral = function (xPpm, y, baseline, targetPoints) {
    const n = xPpm.length;
    if (n < 2) return { x: xPpm, cum: new Float64Array(n) };
    // Integrate right-to-left (low ppm -> high ppm) in standard NMR step-up direction
    const cumFull = new Float64Array(n);
    let acc = 0;
    for (let i = n - 2; i >= 0; i--) {
      const dx = Math.abs(xPpm[i] - xPpm[i + 1]);
      const val = Math.max(0, 0.5 * (y[i] + y[i + 1]) - baseline);
      acc += val * dx;
      cumFull[i] = acc;
    }
    if (n <= (targetPoints || 2000)) {
      return { x: xPpm, cum: cumFull, total: acc };
    }
    const m = targetPoints || 2000;
    const outX = new Float64Array(m);
    const outC = new Float64Array(m);
    for (let k = 0; k < m; k++) {
      const idx = Math.min(n - 1, Math.round((k * (n - 1)) / (m - 1)));
      outX[k] = xPpm[idx];
      outC[k] = cumFull[idx];
    }
    return { x: outX, cum: outC, total: acc };
  };

  /**
   * Downsample large 65k-point spectrum using min-max envelope preserving every sharp peak!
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
