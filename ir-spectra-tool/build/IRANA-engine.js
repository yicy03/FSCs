/* =====================================================================
   IRANA - browser runtime
   Peak finding, structural reasoning and the mineral classifier.
   Translated from irana/peakfind.py and irana/interpret.py so the browser
   and the command line tool agree.
   ===================================================================== */

/* ---------------------------------------------------------------------
   Reading a spectrum
   --------------------------------------------------------------------- */
function parseSpectrum(text, fileName) {
  const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  const isJcamp = /\.(dx|jdx|jcm)$/i.test(fileName || "") ||
                  /##(XYDATA|TITLE)/i.test(text.slice(0, 4000));
  if (isJcamp) return parseJcamp(text, fileName);

  const xs = [], ys = [];
  for (const line of text.split(/\r?\n/)) {
    const row = line.trim();
    if (!row) continue;
    const parts = row.split(/[,;\s]+/);
    if (parts.length < 2) continue;
    if (!parts.every(token => number.test(token))) continue;
    const a = Number(parts[0]), b = Number(parts[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    xs.push(a); ys.push(b);
  }
  if (!xs.length) throw new Error("no numeric data found in " + (fileName || "the file"));
  const idx = xs.map((v, i) => i).sort((a, b) => xs[b] - xs[a]);
  return { x: idx.map(i => xs[i]), y: idx.map(i => ys[i]) };
}

/* A JCAMP-DX reader that follows the FORMAT, not a subset of it.

   Four things the earlier reader got wrong, each of which makes a REAL
   published spectrum unreadable or mis-read:

   1. PACKED DATA - the compact `##XYDATA=(X++(Y..Y))` form stores one X
      per line followed by several Y values.  NIST, most instruments and
      every Coblentz card use it; the old reader threw "packed data are
      not supported" on all of them.
   2. `##XFACTOR` scales the X values and `##DELTAX` gives the increment.
   3. `##XUNITS=MICROMETERS` means the file stores WAVELENGTH, so the axis
      must become 10000/lambda.
   4. In the packed form the printed X belongs to the FIRST Y of its line
      and the rest step by DELTAX - but a card digitised from hard copy
      has a printed axis that drifts, so the header's FIRSTX/DELTAX/NPOINTS
      can be trusted where the printed X cannot. */
function parseJcamp(text, fileName) {
  const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  const head = {};
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("##XYDATA=")) break;
    if (!line.startsWith("##")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(2, eq).trim().toUpperCase();
    head[key] = line.slice(eq + 1).trim();
  }
  const num = (key) => {
    if (!(key in head)) return null;
    const v = Number(head[key]);
    return Number.isFinite(v) ? v : null;
  };
  const xfactor = num("XFACTOR") !== null ? num("XFACTOR") : (num("XFACT") !== null ? num("XFACT") : 1);
  let xfactorApplied = xfactor;
  const yfactor = num("YFACTOR") !== null ? num("YFACTOR") : (num("YFACT") !== null ? num("YFACT") : 1);
  const xunits = (head["XUNITS"] || "1/CM").toUpperCase();
  let deltax = num("DELTAX");
  let firstx = num("FIRSTX");
  let lastx = num("LASTX");
  const npoints = num("NPOINTS");

  const parts = text.split("##XYDATA=");
  if (parts.length < 2) throw new Error("no XYDATA table in " + (fileName || "the file"));
  const body = parts[1];
  const table = (body.split(/\r?\n/)[0] || "").trim();
  const packed = /\(\s*X\s*\+\+\s*\(/.test(table);
  const yonly = /\(\s*\.\.\s*Y/.test(table);

  const rows = [];
  /* JCAMP lets a sign act as the DELIMITER between two values, with no
     space around it: the NIST acetonitrile vapour (56419 points) writes
     a row as
         3842.01 2027903 748094-27262 2254399 2505522 2371385
     where "748094-27262" is TWO values, 748094 and -27262.  Without
     this the reader stopped at that row and silently returned the first
     2208 points of a 56419-point spectrum. */
  const numberAnywhere = /[+-]?\d*\.?\d+(?:[eE][+-]?\d+)?/g;
  const parseRow = (row) => {
    const out = [];
    for (const token of row.split(/[,;\s]+/).filter(Boolean)) {
      if (number.test(token)) { out.push(Number(token)); continue; }
      const parts = token.match(numberAnywhere);
      numberAnywhere.lastIndex = 0;
      if (parts && parts.length >= 2 && parts.join("") === token) {
        for (const p of parts) out.push(Number(p));
        continue;
      }
      return null;
    }
    return out;
  };
  for (const line of body.split(/\r?\n/).slice(1)) {
    const row = line.split("$$")[0].trim();
    if (!row) continue;
    if (row.startsWith("##")) break;
    const values = parseRow(row);
    if (!values) break;
    rows.push(values);
  }

  let xs = [], ys = [];
  if (packed) {
    const printed = [], values = [];
    for (const row of rows) {
      if (!row.length) continue;
      printed.push(row[0]);
      for (let i = 1; i < row.length; i++) values.push(row[i]);
    }
    const n = values.length;
    if (!n) throw new Error("no Y values in " + (fileName || "the file"));
    if (deltax === null && firstx !== null && lastx !== null && npoints === n && n > 1) {
      firstx /= xfactor; lastx /= xfactor;
      deltax = (lastx - firstx) / (n - 1);
    }
    const candA = [];
    for (const row of rows) {
      if (!row.length) continue;
      for (let j = 0; j < row.length - 1; j++) candA.push(row[0] + j * (deltax || 0));
    }
    let candB = null;
    if (firstx !== null && deltax !== null) {
      candB = [];
      for (let i = 0; i < n; i++) candB.push(firstx + i * deltax);
    }
    if (candB && firstx !== null && lastx !== null) {
      const spanOk = Math.abs((lastx - firstx) - deltax * (n - 1)) <= Math.abs(deltax) * 2;
      if ((npoints === null || Math.abs(npoints - n) <= 2) && spanOk) {
        let drift = 0;
        for (let i = 0; i < n; i++) drift = Math.max(drift, Math.abs(candA[i] - candB[i]));
        xs = drift > Math.abs(deltax) ? candB : candA;
      } else xs = candA;
    } else if (candB) xs = candB; else xs = candA;
    ys = values;
  } else if (yonly) {
    if (deltax === null) throw new Error("Y-only JCAMP data need ##DELTAX");
    for (const row of rows) for (const v of row) ys.push(v);
    /* FIRSTX and DELTAX are already in the final units */
    const first = firstx !== null ? firstx : 0;
    for (let i = 0; i < ys.length; i++) xs.push(first + i * deltax);
    xfactorApplied = 1;
  } else {
    for (const row of rows) {
      if (row.length >= 2) { xs.push(row[0]); ys.push(row[1]); }
    }
  }
  if (!xs.length || !ys.length) throw new Error("no numeric data found in " + (fileName || "the file"));

  xs = xs.map(v => v * xfactorApplied);
  ys = ys.map(v => v * yfactor);
  if (xunits.indexOf("MICRO") >= 0 || xunits.indexOf("WAVELENGTH") >= 0) {
    xs = xs.map(v => 10000 / v);
  }
  const idx = xs.map((v, i) => i).sort((a, b) => xs[b] - xs[a]);
  const y = idx.map(i => ys[i]);
  if (/^(?:gas|vapou?r)\b/i.test(head.STATE || "")) y.phase = "gas";
  const unit = (head.YUNITS || "").split("$$")[0].trim().toLowerCase();
  y.dispersion = unit === 'dispersion index';
  y.resolution = xunits === '1/CM' ? num('RESOLUTION') : null;
  const label = (head.YLABEL || "").split("$$")[0].trim().toLowerCase();
  // Mayo Ch. 1 IX.A.1: “log10(1/T) = A = εcl”; low T means high A.
  if (unit === "transmittance" || (!unit && label === "% transmission"))
    y.declaredOrientation = "transmittance";
  else if (["absorbance", "(micromol/mol)-1m-1 (base 10)", "reflectance"].includes(unit))
    y.declaredOrientation = "absorbance";
  return { x: idx.map(i => xs[i]), y, yUnits: head.YUNITS || "" };
}

/* ---------------------------------------------------------------------
   Orientation: absorbance bands point up, %T bands point down
   --------------------------------------------------------------------- */
function quantile(sorted, fraction) {
  const pos = (sorted.length - 1) * fraction, lower = Math.floor(pos);
  return sorted[lower] + (pos - lower) * (sorted[Math.ceil(pos)] - sorted[lower]);
}

function roundEven(value) {
  const lower = Math.floor(value);
  return value - lower === 0.5 && lower % 2 === 0 ? lower : Math.round(value);
}

function decimalRound(value, digits) {
  if (Math.abs(value * 2 ** (digits + 1)) % 2 === 1)
    return roundEven(value * 10 ** digits) / 10 ** digits;
  return Number(value.toFixed(digits));
}

function detectOrientation(y) {
  if (y.declaredOrientation) return y.declaredOrientation;
  if (y.length < 10) return "absorbance";
  const sorted = y.slice().sort((a,b) => a-b);
  let low = quantile(sorted, 0.05), high = quantile(sorted, 0.95);
  if (high <= low) { low = sorted[0]; high = sorted[sorted.length - 1]; }
  if (high <= low) return "absorbance";
  const above = y.filter(value => value > low + (high - low) / 2).length;
  return above <= y.length - above ? "absorbance" : "transmittance";
}

function steps(values) {
  return values.slice(1).map((value,index) => Math.abs(value - values[index])).sort((a,b) => a-b);
}

/* The noise level of a trace.

   The MEDIAN of the absolute first differences describes how quiet the
   trace usually is, which is the wrong statistic for a trace whose noise
   is BURSTY - a digitised raster is smooth where the line is shallow and
   quantised where it is steep, so the median collapses towards zero while
   the real jitter is large, the thresholds fall below the noise, and every
   wiggle is read as a band. A high PERCENTILE of the differences says how
   far the trace moves when it moves at all. On a clean spectrum it is
   still tiny, so the thresholds there are unchanged. */
function estimateNoise(y) {
  if (y.length < 10) return 0;
  const diffs = steps(y);
  if (!diffs.length) return 0;
  const mad = quantile(diffs, 0.5) * 1.4826;
  const burst = quantile(diffs, 0.75) * 1.4826;
  return Math.max(mad, burst * 0.5);
}

/* How many times the noise a band must stand above before it can
   establish a group on its own. */
const NOISE_FLOOR_MULTIPLE = 8.0;

/* Bucket a noise ratio to a power of two.

   The ratio is only ever compared with a threshold (8 times the noise),
   and the two engines compute the prominence slightly differently, so
   the ratio is bucketed: a band that sits exactly on a boundary (the
   two engines differ by about one part in a thousand) could still fall
   in different buckets in the two, so the DECISION is taken once, in
   the peak finder, and carried as a flag. */
function noiseBucket(ratio) {
  if (!(ratio > 0)) return 0;
  return Math.pow(2, Math.round(Math.log2(ratio)));
}

function findPeaks(x, y, orientation = detectOrientation(y), prominencePercent = 0) {
  const signal = orientation === "transmittance" ? y.map(v => -v) : y;
  let low = Infinity, high = -Infinity;
  for (const value of signal) { low = Math.min(low, value); high = Math.max(high, value); }
  const span = high - low || 1;
  const noise = y.length < 10 ? 0 : estimateNoise(signal);
  /* The floors must be measured against the trace's own NOISE, not scaled
     to the spectrum's strongest band: the NIST benzene vapour's 673.9
     cm^-1 band is at 1.43e-2 and its aromatic ring bands near 1500 are
     at 1.07e-4, a hundredth of the span, so the whole ring disappeared.
     The floors were chosen by MEASUREMENT (tests/experiment_floors2.py). */
  const minHeight = low + Math.max(4.0 * noise, 0.004 * span);
  const minProm = Math.max(4.0 * noise, 0.004 * span, span * prominencePercent / 100);
  const spacing = x.length > 1 ? quantile(steps(x), 0.5) : 1;
  const distance = Math.max(1, roundEven(3 / (spacing || 1)));
  const maxima = [];
  for (let start = 1; start < signal.length - 1; start++) {
    if (signal[start] < minHeight || signal[start - 1] >= signal[start]) continue;
    let end = start;
    while (end + 1 < signal.length && signal[end + 1] === signal[start]) end++;
    if (signal[end + 1] < signal[start]) maxima.push(Math.floor((start + end) / 2));
    start = end;
  }
  maxima.sort((a,b) => signal[b] - signal[a] || b-a);
  const chosen = [], blocked = new Uint8Array(signal.length);
  for (const index of maxima) {
    if (blocked[index]) continue;
    chosen.push(index);
    blocked.fill(1, Math.max(0,index-distance+1), Math.min(signal.length,index+distance));
  }
  const peaks = [];
  for (const index of chosen.sort((a,b) => a-b)) {
    const bases = [-1,1].map(direction => {
      let base = signal[index];
      for (let pos = index + direction; pos >= 0 && pos < signal.length && signal[pos] <= signal[index]; pos += direction)
        base = Math.min(base, signal[pos]);
      return base;
    });
    const prom = signal[index] - Math.max(...bases);
    if (prom < minProm) continue;
    peaks.push({wavenumber: decimalRound(x[index], 2), intensity: decimalRound(signal[index], 6),
                relative: decimalRound(((signal[index]-low)/span), 4), index,
                prominence: decimalRound(prom, 6),
                /* how far this band stands above the trace's own noise: a
                   band can be weak beside the spectrum's STRONGEST band
                   and still be real (the NIST acetonitrile vapour's C#N is
                   at relative 0.036 but stands many times the noise above
                   the baseline).  The value is BUCKETED to a power of two because it is
                   only ever compared with a threshold, and the browser
                   computes its own prominence, so the two agree only to
                   about one part in a thousand. */
                noiseMultiple: noise > 0 ? noiseBucket(prom / noise) : null,
                /* the DECISION, taken once here so that the two engines
                   cannot disagree about it */
                aboveNoise: noise > 0
                  ? prom >= NOISE_FLOOR_MULTIPLE * noise : false});
  }
  const merged = mergeSplitBands(peaks, x, signal, noise);
  if (merged.length > 150) { merged.sort((a,b) => b.intensity-a.intensity); merged.length = 150; }
  merged.sort((a,b) => b.wavenumber-a.wavenumber);
  return {peaks: merged, orientation};
}

function mergeSplitBands(peaks, x, signal, noiseFloor = 0) {
  /* Merge two bands that are really ONE band with a shallow dip between.

     A broad band with noise on it is reported as two maxima.  Two maxima
     are ONE band when the valley between them is shallow COMPARED WITH THE
     NOISE, and the valley is measured against the STRAIGHT LINE joining the
     two maxima: a gas-phase vapour trace is not flat, so the raw value of
     the dip says nothing.  Without this the rotational fine structure of
     the NIST gas spectra - the acetonitrile C-H cluster - was collapsed
     into a single band. */
  if (peaks.length < 2) return peaks;
  const out = [];
  for (const peak of peaks) {
    if (out.length) {
      const previous = out[out.length - 1];
      const gap = previous.wavenumber - peak.wavenumber;
      /* The gap limit must be TIGHT: at 60 cm^-1 the merge joined the
         NIST acetonitrile's C#N (whose maximum is at 2267) to a
         neighbouring maximum and reported the band at 2282 - 15 cm^-1
         off, and outside the 2250 +/- 10 window the book prints. */
      if (gap > 0 && gap <= 20) {
        const hi = Math.max(previous.index, peak.index);
        const loI = Math.min(previous.index, peak.index);
        let dip = signal[loI], dipIndex = loI;
        for (let pos = loI + 1; pos < hi; pos++) {
          if (signal[pos] < dip) { dip = signal[pos]; dipIndex = pos; }
        }
        const higher = Math.max(previous.intensity, peak.intensity);
        const lower = Math.min(previous.intensity, peak.intensity);
        const spanX = x[hi] - x[loI];
        const baselineHere = spanX > 0
          ? signal[loI] + ((x[dipIndex] - x[loI]) / spanX) * (signal[hi] - signal[loI])
          : Math.min(signal[loI], signal[hi]);
        const depth = lower - (baselineHere - dip);
        if (depth <= 12.0 * noiseFloor) {
          /* the centroid weights must be BASELINE-CORRECTED */
          let sum = 0, weighted = 0, base = Infinity;
          for (let pos = loI; pos <= hi; pos++) base = Math.min(base, signal[pos]);
          for (let pos = loI; pos <= hi; pos++) {
            const weight = signal[pos] - base;
            sum += weight; weighted += x[pos] * weight;
          }
          const centre = sum > 0 ? weighted / sum : x[loI];
          out[out.length - 1] = {
            wavenumber: decimalRound(centre, 2),
            intensity: decimalRound(higher, 6),
            relative: previous.relative,
            index: loI,
            prominence: decimalRound(Math.max(previous.prominence, peak.prominence), 6),
            noiseMultiple: Math.max(previous.noiseMultiple || 0,
                                    peak.noiseMultiple || 0) || null,
            aboveNoise: Boolean(previous.aboveNoise || peak.aboveNoise)
          };
          continue;
        }
      }
    }
    out.push(peak);
  }
  return out;
}

function measureShape(x, y, wavenumber, orientation = detectOrientation(y)) {
  const unknown = {width: null, asymmetry: null, shape: "unknown"};
  if (x.length < 10) return unknown;
  const index = x.reduce((best, value, pos) =>
    Math.abs(value - wavenumber) < Math.abs(x[best] - wavenumber) ? pos : best, 0);
  const sign = orientation === "transmittance" ? -1 : 1;
  const local = y.filter((_,pos) => Math.abs(x[pos]-x[index]) <= 48).map(value => value*sign).sort((a,b) => a-b);
  if (local.length < 5) return unknown;
  const base = quantile(local, 0.1), peak = sign * y[index];
  if (peak <= base) return unknown;
  const half = (base+peak)/2, edges = [];
  for (const direction of [-1,1]) {
    let pos = index;
    while (pos+direction >= 0 && pos+direction < x.length && sign*y[pos+direction] >= half) pos += direction;
    const other = pos+direction;
    if (other < 0 || other >= x.length) return unknown;
    edges.push(x[pos]+(x[other]-x[pos])*(half-sign*y[pos])/(sign*(y[other]-y[pos])));
  }
  const left = Math.min(...edges), right = Math.max(...edges), width = right-left;
  const asym = width ? ((x[index]-left)-(right-x[index]))/width : 0;
  return {width: decimalRound(width, 1), asymmetry: decimalRound(asym, 3),
          shape: width < 22 ? "sharp" : width < 55 ? "blunt" : "broad"};
}

/* ---------------------------------------------------------------------
   Preprocessing (Wartewig Ch. 10, 2003)

   10.1  rubberband baseline: the spectrum is divided into n equal ranges
          (n = the number of baseline points, default 64); the minimum of
          each range is taken; the minima are joined with straight lines;
          "starting from 'below', a rubber band is stretched over this
          curve. The rubber band is the baseline."
   10.3  transmittance -> absorbance: A = -log10(T). "Transmittance values
          below 10^-5 are set to 5 absorbance units."
   10.9.3/10.9.4  ATR: "the depth of penetration is inversely proportional
          to the wavenumber", so ATR = AB * x/1000 (eq. 10.14) and
          AB = ATR * 1000/x (eq. 10.15), x the wavenumber in cm^-1.
   --------------------------------------------------------------------- */
const MIN_TRANSMITTANCE = 1e-5;

function toAbsorbance(y, scale) {
  /* A measured %T spectrum routinely EXCEEDS 100% - the baseline drifts
     and the noise adds. Python clips the transmittance from BELOW only
     (t = clip(y/scale, 1e-5, None)) and JS used to clip from above as well
     (min(1, ...)), so the two engines read DIFFERENT spectra and the
     relative intensities diverged. Clip from below only, as Wartewig
     Sec. 10.3 asks for. */
  const maxY = Math.max(...y);
  const s = scale === undefined ? (maxY > 2 ? 100 : 1) : scale;
  return y.map(v => -Math.log10(Math.max(MIN_TRANSMITTANCE, v / s)));
}

function rubberbandBaseline(x, y, nPoints = 64) {
  const n = x.length;
  const baseline = new Array(n).fill(0);
  if (n < 10) return y.slice();
  const step = Math.max(1, Math.floor(n / nPoints));
  const points = [];
  for (let start = 0; start < n; start += step) {
    const stop = Math.min(n, start + step);
    if (stop <= start) continue;
    let minIdx = start, minVal = y[start];
    for (let j = start + 1; j < stop; j++)
      if (y[j] < minVal) { minVal = y[j]; minIdx = j; }
    points.push({i: minIdx, y: minVal});
  }
  if (!points.length || points[points.length - 1].i !== n - 1)
    points.push({i: n - 1, y: y[n - 1]});
  /* lower convex hull in index space (the axis is monotonic, so a hull edge
     in index space is a straight line in wavenumber space too) */
  const hull = [];
  for (const p of points) {
    while (hull.length >= 2) {
      const a = hull[hull.length - 2], b = hull[hull.length - 1];
      const cross = (b.i - a.i) * (p.y - a.y) - (b.y - a.y) * (p.i - a.i);
      if (cross <= 0) hull.pop(); else break;
    }
    hull.push(p);
  }
  let h = 0;
  for (let i = 0; i < n; i++) {
    while (h + 1 < hull.length - 1 && hull[h + 1].i < i) h++;
    const a = hull[h], b = hull[Math.min(h + 1, hull.length - 1)];
    baseline[i] = (b.i === a.i) ? a.y : a.y + (b.y - a.y) * (i - a.i) / (b.i - a.i);
  }
  return baseline;
}

function preprocessSpectrum(x, y, opts = {}) {
  const notes = [];
  let orientation = detectOrientation(y);
  let procY = y.slice();
  if (y.dispersion) {
    if (opts.auto_abs ?? true) {
      const down = orientation === 'transmittance';
      const edge = y.reduce((old, val) => down ? Math.max(old, val) : Math.min(old, val), y[0]);
      procY = y.map(val => down ? edge - val : val - edge);
      orientation = 'absorbance';
    }
    notes.push('First table is dispersion index, not absorption. No transmittance or ATR conversion applied. Band positions and assignments are provisional; use an absorption trace to confirm them.');
    return {x, y: procY, orientation, notes};
  }
  /* 1. transmittance -> absorbance (Wartewig 10.3) */
  if (orientation === "transmittance" && (opts.auto_abs ?? true)) {
    procY = toAbsorbance(procY);
    orientation = "absorbance";
    notes.push("converted %T to absorbance (A = -log10 T, Wartewig Sec. 10.3)");
  }
  /* 2. rubberband baseline (Wartewig 10.1) */
  if (opts.baseline && orientation === "absorbance") {
    const base = rubberbandBaseline(x, procY, opts.baseline_points ?? 64);
    procY = procY.map((v, i) => v - base[i]);
    notes.push("rubberband baseline subtracted (64 baseline points, Wartewig Sec. 10.1)");
  }
  /* 3. ATR penetration depth (Wartewig 10.9.3-10.9.4, eq. 10.14) */
  if (opts.atr && orientation === "absorbance") {
    procY = procY.map((v, i) => v * (x[i] / 1000));
    notes.push("ATR penetration-depth corrected (A * wn/1000, Wartewig eq. 10.14)");
  }
  return {x: x, y: procY, orientation: orientation, notes: notes};
}

/* ---------------------------------------------------------------------
   Structural reasoning - the rules from the books
   --------------------------------------------------------------------- */
function bandMatches(peaks, lo, hi, tol) {
  tol = tol === undefined ? 8 : tol;
  if (lo > hi) { const t = lo; lo = hi; hi = t; }
  return peaks.filter(p => p.wavenumber >= lo - tol && p.wavenumber <= hi + tol);
}
function hasBand(peaks, lo, hi, tol) {
  return bandMatches(peaks, lo, hi, tol).length > 0;
}

/* does a rule match? */
function ruleMatches(rule, peaks, tol = 8, carbonyl = new Set(), overtones = new Map(), widths = null, assigned = null) {
  tol = rule.tolerance ?? tol;
  if (rule.exclude_assigned && [...(assigned || new Map()).values()].some(group => rule.exclude_assigned.includes(group))) return null;
  widths = widths || new Map();
  if ((rule.exclude_significant || []).some(([lo, hi, floor]) =>
    bandMatches(peaks, lo, hi, tol).some(p => p.relative >= floor))) return null;
  if ((rule.exclude || []).some(w => hasBand(peaks, ...w, tol))) return null;
  if (rule.single_amide_nh && [...(assigned || [])].filter(([wn, group]) =>
      wn >= 3180 && wn <= 3550 && group === "nh_stretch").length !== 1) return null;
  if (rule.nh_count && new Set(bandMatches(peaks, 3200, 3500, tol).map(p => p.wavenumber)).size !== rule.nh_count) return null;
  if (rule.no_olefin_oop && [[885, 895], [905, 915], [960, 970], [985, 995]].some(
      w => hasBand(peaks, ...w, tol))) return null;
  const windows = rule.strong_band ? [rule.strong_band] : (rule.bands || []).map(w => [w]);
  if (!windows.length) return null;
  if (rule.require_c_c) windows.push([[1630, 1680]]);
  const optional = [];
  for (const w of rule.support || []) (rule.support_optional ? optional : windows).push([w]);
  const options = [];
  for (const [index, alternatives] of [...windows, ...optional].entries()) {
    let hits = [...new Map(alternatives.flatMap(w => bandMatches(peaks, ...w, tol))
      .map(p => [p.wavenumber, p])).values()];
    if (rule.require_above_noise) hits = hits.filter(p => p.aboveNoise);
    const group = rule.assigned_groups?.[index];
    if (group) hits = hits.filter(p => assigned?.get(p.wavenumber) === group);
    const compatible = rule.compatible_assignment?.[index];
    if (compatible) hits = hits.filter(p => !assigned?.has(p.wavenumber) || assigned.get(p.wavenumber) === compatible);
    if (rule.no_carbonyl || (index === 1 && rule.require_c_c))
      hits = hits.filter(p => !carbonyl.has(p.wavenumber));
    if (index === 0 && rule.no_overtone) hits = hits.filter(p => !overtones.has(p.wavenumber));
    if (index === 0 && (rule.count || rule.strong_fraction)) {
      if (hits.length < (rule.count ?? 1)) return null;
      const strong = hits.filter(p => p.relative >= (rule.min_relative ?? 0.6)).length;
      if (strong < (rule.strong_fraction ?? 0) * hits.length) return null;
    }
    /* min_relative qualifies the PRIMARY band (window 0). It must not floor
       the PARTNER windows: a partner band is evidence that the group is
       there, not a measure of it, and several partners are weak by nature
       (the 2600 cm^-1 acid sum tones, the Amide II band). A rule states a
       floor for each partner with partner_min_relative. */
    let floor;
    if (index === 0) {
      floor = rule.min_relative ?? 0;
    } else {
      const partnerFloors = rule.partner_min_relative || [];
      floor = (index - 1 < partnerFloors.length) ? partnerFloors[index - 1] : 0;
    }
    if (index === 0 && rule.intensity === "weak") hits = hits.filter(p => p.relative < 0.25);
    if (index === 0 && rule.intensity === "medium-to-strong") floor = Math.max(floor, 0.25);
    hits = hits.filter(p => p.relative >= floor && p.relative <= (rule.max_relative ?? 1));
    options.push(new Map(hits.sort((a,b) => b.relative - a.relative).map(p => [p.wavenumber, p])));
  }
  const required = options.slice(0, windows.length).map(opts => [...opts.keys()]);
  let chosen = null;
  if (rule.broader_than_primary) {
    // Mayo Ch. 9 III.B.2: the SiMe3 pair is "broader than 1270 cm-1".
    const width = wn => widths instanceof Map ? widths.get(wn) : widths[wn];
    for (const wn of required[0]) {
      if (!width(wn) || width(wn) >= (rule.max_primary_width ?? Infinity)) continue;
      const eligible = required.map((hits, i) => rule.broader_than_primary.includes(i)
        ? hits.filter(w => width(w) > width(wn)) : hits);
      eligible[0] = [wn];
      chosen = distinctMatches(eligible);
      if (chosen !== null) break;
    }
  } else {
    chosen = distinctMatches(required);
  }
  if (chosen === null) return null;
  const matched = chosen.map((wn, index) => [options[index].get(wn)]);
  if (rule.count || rule.strong_fraction) {
    matched[0] = [...options[0].values()];
    if (matched[0].length < (rule.count ?? 1)) return null;
  }
  for (let index = windows.length; index < options.length; index++) {
    const opts = options[index];
    const width = wn => widths instanceof Map ? widths.get(wn) : widths[wn];
    const extra = [...opts.keys()].find(wn => !chosen.includes(wn) &&
      (!rule.broader_than_primary?.includes(index) || width(wn) > width(chosen[0])));
    if (extra !== undefined) { matched.push([opts.get(extra)]); chosen.push(extra); }
  }
  if (rule.weaker_first && matched[0][0].relative >= matched[1][0].relative) return null;
  if (rule.split_primary) {
    const anchor = matched[0][0].wavenumber;
    const radius = ((widths instanceof Map ? widths.get(anchor) : widths?.[anchor]) || 0) / 2;
    const lobes = peaks.filter(peak => peak.wavenumber !== anchor && Math.abs(peak.wavenumber-anchor) <= radius && peak.relative >= rule.min_relative);
    if (!lobes.length) return null;
    matched[0].push(...lobes);
  }
  if (rule.exclude_carbonate && familyOfPeaks(peaks) === "carbonate") return null;
  /* A rule's PARTNER band may be excluded by a signature: the partner
     window of the amide rule (the NH2 scissoring, 1590-1640) also holds
     the aromatic v8a band of a benzene ring, so a ring could otherwise
     satisfy it and an aryl ketone's C=O be read as an amide. */
  const partnerEx = rule.exclude_signature_partner;
  if (partnerEx) {
    const present = (partnerEx.bands || []).every(w => bandMatches(peaks, w[0], w[1], tol).length);
    if (present) {
      const blocked = new Set();
      for (const w of (partnerEx.bands || [])) {
        for (const pk of bandMatches(peaks, w[0], w[1], tol)) blocked.add(pk.wavenumber);
      }
      for (let wi = 1; wi < windows.length; wi++) {
        const kept = new Map();
        for (const [wn, v] of options[wi]) if (!blocked.has(wn)) kept.set(wn, v);
        options[wi] = kept;
      }
    }
  }
  /* a rule may be excluded by a SIGNATURE: a set of bands that together
     identify a different group (the ketone rule is excluded by the
     carboxylic-acid dimer signature). The rule is excluded only when the
     WHOLE signature is present - a missing window means the signature is
     absent, so the rule still applies. */
  const signature = rule.exclude_signature;
  if (signature) {
    let allPresent = true;
    for (const w of (signature.bands || [])) {
      if (!bandMatches(peaks, w[0], w[1], tol).length) { allPresent = false; break; }
    }
    /* The signature may state how STRONG its bands must be and how WIDE
       they must be.  Without those the signature is a window alone, and
       a window alone is not a group: the carboxylic acid's O-H envelope
       is 2500-3300, which also holds every C-H stretch, so a spectrum
       with a C-H band at 2881 and an amide carbonyl was being read as
       an acid.  Mayo Ch. 6 IV.B calls the acid's O-H "VERY broad", so
       the signature asks for a BAND, and the measured width is what
       tells it apart from a C-H stretch. */
    if (allPresent && signature.min_relative !== undefined) {
      let best = 0;
      for (const w of (signature.bands || [])) {
        for (const p of bandMatches(peaks, w[0], w[1], tol)) best = Math.max(best, p.relative || 0);
      }
      if (best < signature.min_relative) allPresent = false;
    }
    if (allPresent && (signature.max_width !== undefined || signature.min_width !== undefined)) {
      let widest = 0;
      for (const w of (signature.bands || [])) {
        for (const p of bandMatches(peaks, w[0], w[1], tol)) {
          const wd = widths.get ? widths.get(p.wavenumber) : widths[p.wavenumber];
          widest = Math.max(widest, wd || 0);
        }
      }
      if (signature.max_width !== undefined && widest <= signature.max_width) allPresent = false;
      if (signature.min_width !== undefined && widest < signature.min_width) allPresent = false;
    }
    if (allPresent) return null;
  }
  return matched;
}

function irDemotions(peak, tol) {
  const rules = KB.structural_diagnostics.strength_and_shape?.rules || [];
  return Object.fromEntries(rules.filter(rule => rule.demote_ir && ruleMatches(rule, [peak], tol))
    .map(rule => [rule.demote_ir, rule.then]));
}

function acidEnvelope(x, y, orientation) {
  // Mayo Ch. 6 IV.B: "O-H stretch, ~3000 cm-1, vb, vs."
  const sign = orientation === "transmittance" ? -1 : 1;
  const levels = [];
  for (const [lo, hi] of [[2300,2450], [2700,2800], [2900,3000], [3100,3200], [3500,3650]]) {
    const values = y.filter((v, i) => x[i] >= lo && x[i] <= hi);
    if (!values.length) return false;
    levels.push(sign * quantile(values.sort((a,b) => a-b), 0.5));
  }
  const [low, left, center, right, high] = levels;
  const span = y.reduce((a,b) => Math.max(a,b), -Infinity) - y.reduce((a,b) => Math.min(a,b), Infinity);
  const baseline = Math.max(low, high), height = center - baseline;
  const floor = KB._policy.min_relative_for_reliable * span;
  return Math.min(height, Math.max(left, right) - baseline) > floor && Math.min(left, right) > baseline + 0.25 * height;
}

function hasRingSupport(peaks, tol) {
  const bands = [...bandMatches(peaks, 1570, 1610, tol), ...bandMatches(peaks, 1490, 1510, tol)];
  return bands.some(p => p.relative >= 0.08) || (bands.length > 0 && hasBand(peaks, 3010, 3110, tol));
}

function inferStructure(peaks, assignments, tol = 8, spectrum = "ir", opts = {}, widths = {}, hasAcidEnvelope = null) {
  const findings = [], seen = new Set();
  /* the classes the user said the sample contains (unknown keys are dropped) */
  const expect = (opts.expect || []).filter(key => Object.hasOwn(expectedClasses(), key));
  function add(topic, conclusion, confidence) {
    const key = topic + "||" + conclusion;
    if (seen.has(key)) return;
    seen.add(key);
    const finding = {topic: topic, conclusion: conclusion, confidence: confidence};
    /* which functional-group class this finding asserts, and whether the user
       said the sample contains it. An advisory finding asserts no class, and
       with no expectation there is nothing to compare against, so `expected`
       is null in both cases. */
    const classes = classesOf(finding);
    finding.classes = classes;
    finding.expected = null;
    if (expect.length && classes.length)
      finding.expected = classes.some(name => expect.includes(name));
    findings.push(finding);
  }
  function record(category, rule, matched, ambiguous = false) {
    const refined = rule.corroborated;
    if (refined && (!refined.phase || refined.phase === opts.phase)) {
      const witnesses = ruleMatches(refined, peaks, tol, undefined, undefined, widths, assigned);
      if (witnesses) { rule = refined; matched = witnesses; }
    }
    const wns = [...new Set(matched.flat().map(p => p.wavenumber))].sort((a,b) => a-b);
    let conclusion = rule.then;
    if (wns.length > 1) conclusion += "  (bands at " + wns.join(", ") + " cm^-1)";
    else if (!/^(possible|a weak band)/i.test(conclusion)) conclusion = "Possible interpretation: " + conclusion;
    if (ambiguous) conclusion = "Alternative substitution pattern (shared C=C band): " + conclusion;
    let confidence = wns.length > 1 && !ambiguous ? (rule.confidence || "high") : "low";
    if (confidence === "high" && rule.high_assigned_groups?.some((group, i) =>
        assigned.get(matched[i][0].wavenumber) !== group)) confidence = "medium";
    add(category.replace(/_/g, " "), conclusion, confidence);
    for (const assignment of assignments || []) if (wns.includes(assignment.wavenumber))
      assignment.structureNotes.push({then: conclusion, bands: wns});
  }
  const readings = assignments ?? assignBands(peaks, spectrum, null, tol, opts, widths);
  const assigned = new Map();
  for (const assignment of readings) {
    assignment.structureNotes = [];
    for (const c of assignment.candidates)
      if (!c.broad) assigned.set(assignment.wavenumber, c.groupId);
  }
  const positions = peaks.map(p => p.wavenumber), overtones = new Map();
  /* The overtone lookup must see the band heights: the overtone range carries
     a floor on its PARTNER band (requires_min_relative), and without the
     heights that floor is silently ignored. */
  const relatives = {};
  for (const p of peaks) relatives[p.wavenumber] = p.relative === undefined ? 1 : p.relative;
  for (const wn of positions) {
    const hit = lookup(wn, "ir", positions, "overtone", opts, relatives)
      .find(h => h.group.id === "oop_overtone" && h.supported);
    if (hit) overtones.set(wn, hit.range);
  }
  const carbonylPeaks = peaks.filter(p => spectrum !== "ir" || !irDemotions(p, tol).carbonyl);
  hasAcidEnvelope ??= bandMatches(peaks, 2950, 3050, tol).some(p => p.relative >= 0.6);
  let contour = false;
  const carbonyl = new Set(), amidePartners = new Set();
  for (const category of ["carbonyl_type", "carbonyl_below_1700"]) {
    for (const rule of KB.structural_diagnostics[category]?.rules || []) {
      if (rule.spectrum && rule.spectrum !== spectrum) continue;
      if (rule.phase && rule.phase !== opts.phase) continue;
      const matched = ruleMatches(rule, carbonylPeaks, tol, new Set(), overtones, widths, assigned);
      if (!matched) continue;
      matched.slice(0, rule.carbonyl_bands || 1).flat().forEach(p => carbonyl.add(p.wavenumber));
      contour ||= rule.contour;
      if (rule.amide_pair) matched[1].forEach(p => amidePartners.add(p.wavenumber));
    }
  }
  let aromatic = null;
  const olefinPatterns = new Map();
  const ringSupported = hasRingSupport(peaks, tol);
  for (const [category, block] of Object.entries(KB.structural_diagnostics)) {
    for (const rule of block.rules) {
      if (rule.spectrum && rule.spectrum !== spectrum) continue;
      if (rule.phase && rule.phase !== opts.phase) continue;
      if (rule.requires_acid_envelope && !hasAcidEnvelope) continue;
      let available = ["nitrogen_oxygen", "carboxylate_nitro", "amine_type"].includes(category)
        ? peaks.filter(p => !amidePartners.has(p.wavenumber)) : peaks;
      if (["carbonyl_type", "carbonyl_below_1700"].includes(category)) available = carbonylPeaks;
      if (spectrum !== "ir" && rule.demote_ir) continue;
      const matched = ruleMatches(rule, available, tol, carbonyl, overtones, widths, assigned);
      if (!matched) continue;
      if (category === "aromatic_substitution") {
        if (!ringSupported) continue;
        const strength = matched[0][0].relative;
        if (!aromatic || strength > aromatic.strength ||
            (strength === aromatic.strength && matched.length > aromatic.matched.length))
          aromatic = {strength, matched, rule};
      } else if (rule.alkene_pattern) {
        const witness = matched[1][0].wavenumber;
        if (!olefinPatterns.has(witness)) olefinPatterns.set(witness, []);
        olefinPatterns.get(witness).push({rule, matched});
      } else record(category, rule, matched);
    }
  }
  for (const patterns of olefinPatterns.values()) {
    const ambiguous = new Set(patterns.map(p => p.rule.alkene_pattern)).size > 1;
    for (const p of patterns) record("alkene_substitution", p.rule, p.matched, ambiguous);
  }
  if (aromatic) record("aromatic substitution", aromatic.rule, aromatic.matched);
  /* ---- the 3300 cm^-1 band SHAPE (Ning Ch. 5.5.1.1) -------------------
     "an alkyne group, a hydroxyl group, or a primary amine group produces
     an absorption band at about 3300 cm^-1. However, they can be recognized
     from their band shapes. The alkyne group shows a sharp band, while the
     hydroxyl group a blunt band, and the primary amine group a blunt and
     branched band." (Ning Ch. 5.5.1.1)
     Ning Ch. 5.4.1.1: "If two blunt bands formed in a saddle shape appear at
     about 3300 cm^-1, the conclusion that a primary amino group exist can be
     drawn immediately." */
  const xh = (assignments || []).filter(a =>
    a.wavenumber >= 3200 && a.wavenumber <= 3500 && (a.relative ?? 1) >= 0.15);
  if (xh.length >= 2) {
    add("3300 cm^-1 band shape",
      "Two bands in 3200-3500 cm^-1 (" + xh.map(a => wnText(a.wavenumber)).join(", ") +
      " cm^-1) form the doublet of a primary -NH2 group: the two N-H bonds give a " +
      "symmetric and an antisymmetric stretch (Ning Ch. 5.5.1.1, Ch. 5.4.1.1).", "medium");
  } else if (xh.length === 1) {
    const band = xh[0];
    const shape = band.shape ? band.shape.shape : null;
    const width = band.shape?.width?.toFixed(1);
    const wn = band.wavenumber;
    if (shape === "sharp" && wn >= 3260 && wn <= 3350) {
      add("3300 cm^-1 band shape",
        "A sharp single band at " + wnText(wn) + " cm^-1 (FWHM " + width +
        " cm^-1) points to a terminal alkyne =C-H stretch, which is sharper than the O-H " +
        "and N-H bands near here; look for the C#C partner near 2100-2260 cm^-1 " +
        "(Ning Ch. 5.5.1.1).", "medium");
    } else if (shape === "blunt" || shape === "broad") {
      add("3300 cm^-1 band shape",
        "A single " + shape + " band at " + wnText(wn) + " cm^-1 (FWHM " + width +
        " cm^-1) points to an associated O-H (confirm with the C-O band in 1050-1250 " +
        "cm^-1) or to a secondary N-H (Ning Ch. 5.5.1.1, Ch. 5.4.1.1).", "medium");
    }
  }

  const terminalTriple = positions.some(wn => lookup(wn, "ir", [], "C#C", opts).some(
    hit => hit.group.id === "cc_triple" && hit.range.terminal));
  const above = positions.filter(wn => wn > 3000 && (wn <= 3100 || (terminalTriple &&
    lookup(wn, "ir", [], "C-H stretch", opts).some(hit => hit.group.id === "ch_sp"))));
  const below = positions.filter(wn => wn >= 2800 && wn < 3000);
  if (above.length && below.length) {
    add("hybridisation",
      "Bands above 3000 (" + above.join(", ") +
      " cm^-1) and below 3000 (" + below.join(", ") +
      " cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line " +
      "(Ch. 2, Ch. 3 I.A).", "high");
  }

  for (const [wn, band] of overtones)
    add("overtone check", "Band at " + wn + " cm^-1: " + band.note, "high");

  /* the methyl position (Table 2.4) - the reading rests on ONE band, so the
     policy floor applies: a band at or under the noise cannot establish a
     group on its own */
  const methylFloor = (KB._policy && KB._policy.min_relative_for_reliable) || 0;
  for (const p of bandMatches(peaks, 1355, 1400, 10)) {
    if (methylFloor && (p.relative === undefined ? 1 : p.relative) < methylFloor && !p.aboveNoise) continue;
    const hits = methylHeteroatom(p.wavenumber, 10);
    if (hits.length) {
      add("methyl position",
        "The CH3 symmetric (umbrella) deformation at " + Math.trunc(p.wavenumber) +
        " cm^-1 is consistent with a methyl on " +
        hits.map(h => h[0] + " (CH3-X near " + h[1] + ")").join(", ") +
        " (Table 2.4).", "medium");
    }
  }

  /* the secondary-amide contour (Ch. 8 I.D.2c) */
  if (contour) {
    add("secondary amide",
      "The Amide I / Amide II contour near 1650 and 1550 cm^-1 is unique to " +
      "secondary amides and should be committed to memory (Ch. 8 I.D.2c). Note " +
      "that 1550 cm^-1 occurs only for trans secondary amides; lactams never " +
      "show it (Ch. 8 I.D.2c).", "high");
  }

  /* the mineral family -- but only for an inorganic sample.
     The reliable discriminator is the CH bending PAIR: an organic compound
     shows the methyl umbrella near 1375 together with the CH2/CH3 deformation
     near 1450-1465. Only 4 % of the 965 reference mineral spectra have that
     pair, while every organic compound does. */
  /* The Python side uses two different tests: the CH bending PAIR is an
     exact window test, while the aromatic-ring test goes through _has and
     so carries the +/- 8 cm^-1 tolerance.  They must match exactly, or the
     two engines gate the mineral classifier on different bands. */
  function anyIn(lo, hi) { return positions.some(w => w >= lo && w <= hi); }
  function anyNear(lo, hi) { return positions.some(w => w >= lo - 8 && w <= hi + 8); }
  const hasChPair = anyIn(1360, 1400) && anyIn(1435, 1480);
  /* The envelope test must NOT require a strong band: a gas-phase organic
     has a WEAK C-H stretch (ethanol's 2978 cm^-1 band is relative 0.89 of
     its own strongest band but only 0.19 of the spectrum), and the old
     `relative >= 0.35` floor let ethanol, aniline, phenol and ethyl
     acetate straight through to the mineral classifier, which then called
     them borate, carbonate and nitrate. The PRESENCE of a C-H stretch band
     in 2800-3000 cm^-1 is the signature; its height is not. */
  /* The C-H stretch ENVELOPE: an organic compound has SEVERAL C-H bands
     close together just below 3000 cm^-1.  A mineral's bands in the same
     region are isolated and belong to OH, NH4 or lattice vibrations -
     natrite's are 106 cm^-1 apart (2968 and 2862), which is no envelope.
     The test is therefore for the CLUSTER, not for any one band. */
  const chBands = peaks.filter(p => p.wavenumber >= 2800 && p.wavenumber <= 3000)
      .map(p => p.wavenumber).sort((a, b) => a - b);
  let hasChStretch = false;
  for (let i = 0; i < chBands.length; i++) {
    if (chBands.slice(i + 1).some(other => other - chBands[i] <= 40)) {
      hasChStretch = true; break;
    }
  }
  /* an S-H stretch at 2565 is a characteristic organic band (a thiol or
     thiophenol), so its presence also means the sample is not a mineral */
  const hasSH = anyIn(2540, 2590);
  /* An AROMATIC ring skeleton is an organic signature too: the ring
     stretches near 1600 and 1500 cm^-1 belong to a benzene or heteroaromatic
     ring, and no mineral anion has them. Phenol and aniline have no
     detected C-H stretch band at all, so without this test they reached
     the classifier and were called carbonate. */
  /* Mayo Ch. 5 II.B.3 gives the v19a and v19b bands as a PAIR near
     1500 and 1450 cm^-1, degenerate in benzene, where they produce a
     very strong IR band near 1485 cm^-1 - so the window reaches 1483,
     but a lone band in the fingerprint region is not a ring: the natrite
     and kainite spectra have bands there too.
     So the ring is recognised by its SIGNATURE - the aromatic C-H stretch
     just above 3000 cm^-1 together with a ring band in the fingerprint
     region.  The natrite and kainite spectra have no band above 3000 that
     belongs to a ring, so they are not caught by this test. */
  const aromaticCH = peaks.some(p => p.wavenumber >= 3000 && p.wavenumber <= 3120);
  const ringStretch = anyNear(1570, 1610) || anyNear(1480, 1510)
    || anyNear(1440, 1470);
  const hasAromaticRing = aromaticCH && ringStretch;
  /* A C=O stretch is an organic signature: no mineral anion has one.
     Mayo Ch. 7 Table 7.7 gives the carbonyl frequencies of the organic
     classes, and the mineral anions of Chukanov et al. have none.  It must
     be a STRONG band: natrite has a weak band at 1778 cm^-1 (the carbonate
     combination band) at relative 0.11, while a real carbonyl is 0.63-1.0.
     The C-O window (1000-1300) cannot be used: the sulphate, phosphate and
     silicate anions have their strongest bands exactly there. */
  const hasCarbonyl = peaks.some(p =>
      p.wavenumber >= 1650 && p.wavenumber <= 1800 && p.relative >= 0.3);
  /* A FREE O-H stretch above 3600 cm^-1 together with a C-O stretch near
     1080 cm^-1 is an organic signature: Mayo Ch. 6 III.A.1.b says "Any
     fundamental IR band above 3500 cm^-1 in an unknown can be confidently
     assigned to the OH group", Ch. 6 IV.A.3.b gives the alcohol's C-O
     stretch, and Ch. 8 III.C/IV.A give the C-O centre at 1080 cm^-1 for an
     aliphatic alcohol.  The mineral OH bands are at 3510-3570 (they are
     hydrogen bonded, so they sit LOW) and their 1040-1250 cm^-1 bands are
     anion stretches, not a C-O.  The 3600 cm^-1 cut and the narrow 1040-
     1100 cm^-1 C-O window keep the two apart. */
  const hasFreeOH = peaks.some(p => p.wavenumber > 3600) &&
      peaks.some(p => p.wavenumber >= 1040 && p.wavenumber <= 1100);
  /* A STRONG S=O or P=O stretch is an organic signature: the mineral
     anions of Chukanov et al. have their strongest bands in the
     1000-1150 cm^-1 region, but the sulphoxide, sulphone, phosphine oxide
     and nitro groups are not mineral anions.  The band must be strong,
     because a mineral's own anion stretch sits in the same region.  The
     window reaches 1200 cm^-1 because the S=O stretches of the NIST
     dimethyl sulphone vapour are at 1162 and 1174 cm^-1.
     /* The gate must not fire on a MINERAL, and the mineral anions have their
     strongest bands in exactly this window - so the band has to be
     identified as an ORGANIC one, not merely a strong one.  The organic
     signature for a sulphur or phosphorus double bond is the C-H stretch
     that goes with it: an S=O in a sulphone or a sulphoxide is bonded
     to carbon.  So the gate looks for a C-H stretch as well, which every
     one of these organic compounds has and no mineral anion has. */
  const hasCHorNH = peaks.some(p => p.wavenumber >= 2800 && p.wavenumber <= 3100);
  const hasPolarDoubleBond = hasCHorNH && peaks.some(p =>
      p.wavenumber >= 1000 && p.wavenumber <= 1200 && p.relative >= 0.45);
  const hasSiliconMethyl = findings.some(f => f.topic === "silicon methyl");
  const isOrganic = hasSiliconMethyl || hasChPair || hasChStretch || hasSH || hasAromaticRing ||
      hasCarbonyl || hasFreeOH || hasPolarDoubleBond;

  const fam = isOrganic || opts.phase === 'gas' ? [] : identifyMineral(peaks);
  if (fam.length) {
    const f = fam[0];
    /* A family that HAS a co-occurrence pattern must clear the pattern
       margin. A family with NO pattern (fluoride, chloride, hydroxide) can
       still be reported when its likelihood is strong enough, and the finding
       says so - otherwise three of the nine families, one of them 224
       reference minerals, could never be reported at all. */
    const hasPattern = Boolean(f.patterns && f.patterns.length);
    let reportable = hasPattern
      ? f.pattern_margin >= MINERAL_POLICY.report_margin
      : f.combined >= (MINERAL_POLICY.report_margin_without_pattern ?? 0.9);
    if (f.family === "borate") {
      const stretch = MINERAL_POLICY.borate_stretch;
      const floor = stretch.min_relative * Math.max(...peaks.map(p => p.relative));
      reportable = reportable && bandMatches(peaks, ...stretch.window, 0).some(p => p.relative >= floor);
    }
    if (reportable) {
      /* The OBSERVED bands, not the family's reference bins: the reader must
         be able to see which peaks of THEIR spectrum drove the call. */
      const observed = [...new Set(peaks.map(p => Math.round(p.wavenumber)))].sort((a,b) => a-b);
      const bands = observed.slice(0, 8).join(", ");
      /* How far ahead of the runner-up is this family? A call that is only
         just ahead of the second family is NOT a confident one, however good
         the absolute score is. */
      let gap = null, runnerUp = null;
      if (fam.length > 1) {
        gap = decimalRound(fam[0].combined - fam[1].combined, 4);
        runnerUp = fam[1].name;
      }
      let text;
      if (hasPattern) {
        text = "The observed bands at " + bands + " cm^-1 match the " + f.name +
          " signature (log-likelihood " + (f.llr >= 0 ? "+" : "") + decimalRound(f.llr, 2).toFixed(2) +
          ", " + f.n_hits + " of the family's characteristic bands present). " +
          "An mineral anion is identified by a SET of fingerprint-region bands, " +
          "never by a single band: the carbonate nu3 near 1410 cm^-1, for instance, " +
          "occurs in 42 % of carbonates but 60 % of all other minerals " +
          "(Chukanov et al., 'IR Spectra of Minerals and Related Compounds').";
      } else {
        text = "The observed bands at " + bands + " cm^-1 are most consistent with the " +
          f.name + " (log-likelihood " + (f.llr >= 0 ? "+" : "") + decimalRound(f.llr, 2).toFixed(2) +
          ", " + f.n_hits + " of the family's characteristic bands present). " +
          "This family has no band-set pattern of its own, so the reading rests on the " +
          "likelihood of the band set alone and is weaker than one backed by a " +
          "co-occurrence pattern (Chukanov et al.).";
      }
      if (runnerUp && gap !== null && gap < 0.15) {
        text += (" The next family, " + runnerUp + ", is only +" +
                 gap.toFixed(3) + " behind, so this assignment is not settled by the bands alone.");
      }
      let confidence = hasPattern ? ((f.combined >= 0.8) ? "high" : "medium") : "medium";
      if (gap !== null && gap < 0.15) confidence = "low";
      add("mineral family", text, confidence);
    }
  }

  /* the 1550 cm^-1 three-way discrimination (Ch. 8 I.D.2b).
     Only worth stating when the partner band is actually near 1350-1360
     and the amide reading has not already settled the question. */
  const strongPartners = peaks.filter(p => p.relative >= 0.25);
  if (hasBand(strongPartners, 1530, 1570) && hasBand(strongPartners, 1330, 1380) && !amidePartners.size) {
    add("1550 cm^-1 discrimination",
      "A band near 1550 with a second band near 1360 is a carboxylate ion; with " +
      "a second band near 1350 it is a nitro group; the secondary amide needs " +
      "Amide I near 1650 (Ch. 8 I.D.2b).", "medium");
  }

  /* the alkene substitution class (Ch. 3 II.A).
     A C=C conclusion requires that the 1630-1680 band is NOT better explained
     as a carbonyl: Ning Ex. 5.1 reads a 1649 band as an amide carbonyl, and
     Mayo Ch. 8 puts the amide C=O at 1650. */
  const olefinBands = bandMatches(peaks, 1630, 1680, tol).filter(p => !carbonyl.has(p.wavenumber));
  const strongOlefin = olefinBands.filter(p => p.relative >= 0.25);
  const weakOlefin = olefinBands.filter(p => p.relative < 0.25);
  if (strongOlefin.length) {
    add("alkene",
      "Possible C=C stretch; the medium-to-strong band at " +
      strongOlefin.map(p => Math.trunc(p.wavenumber)).join(", ") +
      " cm^-1 points to a vinyl, cis or vinylidene olefin (Ch. 3 II.A).", "medium");
  } else if (weakOlefin.length) {
    const oop = peaks.filter(p => p.relative >= 0.08);
    const paired = weakOlefin.some(p => p.relative >= 0.04) &&
      (hasBand(oop, 885, 915, tol) || hasBand(oop, 960, 995, tol));
    const ambiguous = weakOlefin.some(p => new Set((olefinPatterns.get(p.wavenumber) || [])
      .map(item => item.rule.alkene_pattern)).size > 1);
    add("alkene",
      "Possible C=C stretch at " + weakOlefin.map(p => Math.trunc(p.wavenumber)).join(", ") +
      " cm^-1. A weak stretch alone does not resolve substitution (Ch. 3 II.A)." +
      (ambiguous ? " " + expectedClasses().alkene.ambiguous_wags : ""), paired ? "medium" : "low");
  }

  for (const key of [...new Set(readings.flatMap(band => band.limitations || []))].sort())
    add("assignment limit", expectedClasses()[key].needs, "advisory");
  return findings;
}

function methylHeteroatom(wn, tol) {
  const out = [];
  const map = KB.methyl_heteroatom.map || {};
  for (const el of Object.keys(map))
    if (Math.abs(map[el] - wn) <= tol) out.push([el, map[el]]);
  return out;
}

/* ---------------------------------------------------------------------
   The mineral family classifier (Chukanov et al.)
   --------------------------------------------------------------------- */
function scoreMineralFamily(peaks, family, tol = MINERAL_POLICY.tol) {
  const spec = MINERAL_CLASSIFIER[family];
  if (!spec) return null;
  const positions = peaks.map(p => p.wavenumber), present = new Set();
  for (const wn of positions) {
    const nearest = Math.ceil(wn / 10 - 0.5) * 10;
    if (Math.abs(wn - nearest) <= tol) present.add(nearest);
  }
  const hits = [], patterns = [];
  let total = 0, margin = 0;
  for (const wn of [...present].sort((a,b) => a-b)) {
    const llr = spec.log_likelihood_ratio[wn] ?? 0;
    total += llr;
    if (llr > 0.25) hits.push({wn, llr});
  }
  for (const pat of MINERAL_PATTERNS[family]?.patterns || []) {
    const options = pat.windows.map(w => positions.filter(wn => wn >= Math.min(...w) && wn <= Math.max(...w)));
    if (distinctMatches(options) !== null) { patterns.push(pat); margin = Math.max(margin, pat.margin); }
  }
  hits.sort((a,b) => b.llr - a.llr);
  return {family, name: spec.name, hits: hits.slice(0,8), n_hits: hits.length,
          llr: decimalRound(total, 3), llr_per_band: decimalRound((total / (present.size || 1)), 4),
          n_minerals: spec.n_minerals, patterns, pattern_margin: decimalRound(margin, 3)};
}

function identifyMineral(peaks, tol = MINERAL_POLICY.tol, limit = 4) {
  const out = [];
  for (const family of Object.keys(MINERAL_CLASSIFIER)) {
    const ranked = scoreMineralFamily(peaks, family, tol);
    if (ranked.n_hits < MINERAL_POLICY.min_bands || ranked.llr < MINERAL_POLICY.min_llr) continue;
    const trust = Math.min(1, ranked.n_minerals / MINERAL_POLICY.min_minerals);
    ranked.pattern_weight = decimalRound((ranked.pattern_margin * trust), 4);
    ranked.combined = decimalRound((2 * ranked.pattern_weight + ranked.llr_per_band), 4);
    out.push(ranked);
  }
  out.sort((a,b) => b.combined - a.combined || b.pattern_margin - a.pattern_margin || b.llr - a.llr);
  return out.slice(0, limit);
}

function familyOfPeaks(peaks, tol) {
  const r = identifyMineral(peaks, tol);
  return r.length ? r[0].family : null;
}

/* ---------------------------------------------------------------------
   The region walkthrough (Ning Ch. 5.5.2)
   --------------------------------------------------------------------- */
function regionWalkthrough(peaks, assignments) {
  const out = [], previous = new Set();
  for (const region of (KB.regions ? KB.regions.list : [])) {
    const lo = Math.min(region.lo, region.hi), hi = Math.max(region.lo, region.hi);
    const inRegion = peaks.filter(p => p.wavenumber >= lo && p.wavenumber <= hi && !previous.has(p.wavenumber));
    inRegion.forEach(p => previous.add(p.wavenumber));
    const bands = [];
    for (const p of inRegion) {
      const a = assignments.find(x => x.wavenumber === p.wavenumber);
      const prim = a ? a.candidates.filter(c => !c.broad).map(c => c.name) : [];
      bands.push({ wavenumber: p.wavenumber, relative: p.relative,
                   assignments: prim, shape: a && a.shape ? a.shape.shape : "" });
    }
    let summary = "no bands in this region";
    if (inRegion.length) {
      const strong = inRegion.reduce((m, p) => p.relative > m.relative ? p : m, inRegion[0]);
      summary = inRegion.length + " band(s); strongest at " +
        roundEven(strong.wavenumber) + " cm^-1 (relative " + decimalRound(strong.relative, 2).toFixed(2) + ")";
    }
    out.push({ region: hi + "-" + lo + " cm^-1", name: region.name,
               content: region.content, read: region.read, bands: bands, summary: summary });
  }
  return out;
}

function wnText(wn) {
  /* Python's _wn_text keeps the decimals unless the value is a whole
     number; Math.trunc always truncated, so the two engines printed
     "3364" and "3364.49" for the same band. */
  return Number.isInteger(wn) ? String(wn) : String(wn);
}

/* ---------------------------------------------------------------------
   The full analysis
   --------------------------------------------------------------------- */
function analyzeSpectrum(x, y, spectrum, tol = 6, ramanPeaks, opts = {}) {
  opts = {phase: y.phase, resolution: y.resolution > 0 && y.resolution <= tol ? y.resolution : 0, ...opts};
  spectrum = spectrum || "ir";
  /* the preprocessing switches (Wartewig Ch. 10) apply to the IR spectrum */
  const processed = spectrum === "ir" ? preprocessSpectrum(x, y, opts)
                                      : {x: x, y: y, orientation: detectOrientation(y), notes: []};
  const px = processed.x, py = processed.y;
  const fp = findPeaks(px, py, processed.orientation, opts.prominence_percent || 0);
  /* Ning Ch. 5.5.1.1: frequency, intensity AND band shape must all agree.
     The shape is measured BEFORE the assignment, because the assignment
     reads it: the width is what separates an isocyanate from a nitrile,
     and the two share the 2250 cm^-1 region (Mayo Ch. 4). */
  const widths = {};
  const shapes = {};
  for (const p of fp.peaks) {
    shapes[p.wavenumber] = measureShape(px, py, p.wavenumber, fp.orientation);
    widths[p.wavenumber] = shapes[p.wavenumber].width;
  }
  const assignments = assignBands(fp.peaks, spectrum, ramanPeaks, tol, opts, widths, shapes);
  for (const a of assignments) a.shape = shapes[a.wavenumber] || measureShape(px, py, a.wavenumber, fp.orientation);
  const findings = inferStructure(fp.peaks, assignments, tol, spectrum, opts, widths,
                                  acidEnvelope(px, py, fp.orientation));
  const walkthrough = regionWalkthrough(fp.peaks, assignments);
  /* what the user said the sample contains, checked against the evidence */
  const expectedCheck = checkExpected(assignments, findings, opts.expect);
  return {
    n_peaks: fp.peaks.length,
    ramanNotes: ramanNotes(ramanPeaks || []),
    peaks: fp.peaks,
    assignments: assignments,
    findings: findings,
    expected_check: expectedCheck,
    walkthrough: walkthrough,
    orientation: fp.orientation,
    prepNotes: processed.notes,
    spectrumX: px,
    spectrumY: py
  };
}

function ramanNotes(peaks) {
  const notes = new Map(), table = KB.ir_raman_complementarity;
  for (const {wavenumber: wn} of peaks) {
    for (const hit of lookup(wn, "raman")) {
      const mode = hit.group.raman_mode;
      if (!mode || notes.has(mode)) continue;
      const contrast = table.weak_ir_strong_raman.includes(mode) ? "may be weak in IR" :
        table.strong_in_both.includes(mode) ? "can be strong in both IR and Raman" : null;
      if (contrast) notes.set(mode, `Raman line at ${wn} cm^-1 is consistent with ${mode}; this mode ${contrast} (Mayo Table 12.1).`);
    }
  }
  return [...notes.values()];
}
