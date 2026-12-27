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
                  /##(XY|XYDATA|TITLE)/i.test(text.slice(0, 4000));
  if (isJcamp) return parseJcamp(text, fileName);

  const xs = [], ys = [];
  let yUnits = "";
  for (const line of text.split(/\r?\n/)) {
    const row = line.trim();
    if (!row) continue;
    if (!xs.length && /^"?(?:wave[ -]?number|wn|cm-1)\b/i.test(row.replace(/_/g, " "))) {
      const header = row.split(/[,;\t]/);
      if (header[1]) yUnits = header[1].trim().replace(/"/g, "");
    }
    const parts = row.split(/[,;\s]+/).filter(Boolean);
    if (parts.length < 2) continue;
    if (!parts.every(token => number.test(token) && Number.isFinite(Number(token)))) continue;
    const a = Number(parts[0]), b = Number(parts[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    xs.push(a); ys.push(b);
  }
  if (!xs.length) throw new Error("no numeric data found in " + (fileName || "the file"));
  const idx = xs.map((v, i) => i).sort((a, b) => xs[b] - xs[a]);
  const y = idx.map(i => ys[i]);
  const unit = yUnits.toLowerCase().replace(/[ _-]/g, "");
  if (["transmittance","transmission","%t","%transmission","%transmittance",
       "transmittancepercent","transmittance(%)","transmittance%"].includes(unit)) {
    y.declaredOrientation = "transmittance";
    y.percentT = unit.includes("%") || unit.includes("percent");
  } else if (["absorbance","abs","reflectance"].includes(unit)) {
    y.declaredOrientation = "absorbance";
    y.reflectance = unit === "reflectance";
  } else if (unit === "dispersionindex") y.dispersion = true;
  return { x: idx.map(i => xs[i]), y, yUnits };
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
  const lines = text.split(/\r?\n/);
  let tableIndex = -1, table = "";
  for (const [i, raw] of lines.entries()) {
    const line = raw.split("$$")[0].trim();
    if (/^##XYDATA=/i.test(line)) { tableIndex = i; table = line.slice(9).trim().toUpperCase(); break; }
    if (!line.startsWith("##")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(2, eq).trim().toUpperCase();
    head[key] = line.slice(eq + 1).trim();
  }
  const num = (key) => {
    if (!head[key] || !number.test(head[key])) return null;
    const v = Number(head[key]);
    return Number.isFinite(v) ? v : null;
  };
  const xfactor = (num("XFACTOR") ?? num("XFACT")) || 1;
  let xfactorApplied = xfactor;
  const yfactor = num("YFACTOR") !== null ? num("YFACTOR") : (num("YFACT") !== null ? num("YFACT") : 1);
  const xunits = (head["XUNITS"] || "1/CM").toUpperCase();
  let deltax = num("DELTAX");
  let firstx = num("FIRSTX");
  let lastx = num("LASTX");
  const npoints = num("NPOINTS");

  if (tableIndex < 0) throw new Error("no XYDATA table in " + (fileName || "the file"));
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
      if (parts && parts.length >= 2 && parts.join("") === token && parts.slice(1).every(p => /^[+-]/.test(p))) {
        for (const p of parts) out.push(Number(p));
        continue;
      }
      return null;
    }
    return out;
  };
  for (const [offset, line] of lines.slice(tableIndex + 1).entries()) {
    const row = line.split("$$")[0].trim();
    if (!row) continue;
    if (row.startsWith("##")) break;
    const values = parseRow(row);
    if (!values || !values.length || !values.every(Number.isFinite)) throw new Error("invalid JCAMP data at line " + (tableIndex + offset + 2));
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
      deltax = (lastx - firstx) / (n - 1);
    } else if (deltax !== null && firstx !== null && lastx !== null && (lastx - firstx) * deltax < 0) {
      // Unsigned DELTAX: endpoints determine the file direction.
      deltax = -deltax;
    }
    const candA = [];
    for (const row of rows) {
      if (!row.length) continue;
      for (let j = 0; j < row.length - 1; j++) candA.push(row[0] * xfactor + j * (deltax || 0));
    }
    let candB = null;
    if (firstx !== null && deltax) {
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
    xfactorApplied = 1;
  } else if (yonly) {
    if (deltax === null) throw new Error("Y-only JCAMP data need ##DELTAX");
    if (firstx !== null && lastx !== null && (lastx - firstx) * deltax < 0) deltax = -deltax;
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
    if (xs.some(v => v <= 0)) throw new Error("wavelength must be positive");
    xs = xs.map(v => 10000 / v);
  }
  const idx = xs.map((v, i) => i).sort((a, b) => xs[b] - xs[a]);
  const y = idx.map(i => ys[i]);
  y.state = head.STATE || '';
  if (/^(?:gas|vapou?r)\b/i.test(head.STATE || "")) y.phase = "gas";
  const unit = (head.YUNITS || "").split("$$")[0].trim().toLowerCase();
  y.dispersion = unit === 'dispersion index';
  y.reflectance = unit === 'reflectance';
  y.resolution = xunits === '1/CM' ? num('RESOLUTION') : null;
  const label = (head.YLABEL || "").split("$$")[0].trim().toLowerCase();
  // Mayo Ch. 1 IX.A.1: “log10(1/T) = A = εcl”; low T means high A.
  y.percentT = (unit || label).startsWith("%");
  if (["transmittance","transmission","%t","% t","% transmission","% transmittance"].includes(unit || label))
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

function detectOrientation(y, x = null) {
  if (y.declaredOrientation) return y.declaredOrientation;
  if (y.length < 10) return "absorbance";
  // Robust quadratic background, using physical coordinates when supplied.
  const axis=x || y.map((_,i)=>i);
  let xmin=Infinity,xmax=-Infinity,scale=1;
  for(let i=0;i<y.length;i++) { xmin=Math.min(xmin,axis[i]); xmax=Math.max(xmax,axis[i]); scale=Math.max(scale,Math.abs(y[i])); }
  if(xmax>xmin) {
    const rows=axis.map(v=>{const t=2*(v-xmin)/(xmax-xmin)-1; return [1,t,t*t];});
    let keep=y.map(()=>true), residual=y.slice();
    for(let iteration=0;iteration<5;iteration++) {
      const matrix=Array.from({length:3},()=>[0,0,0,0]);
      for(let i=0;i<y.length;i++) if(keep[i]) for(let j=0;j<3;j++) {
        for(let k=0;k<3;k++) matrix[j][k]+=rows[i][j]*rows[i][k];
        matrix[j][3]+=rows[i][j]*y[i];
      }
      let singular=false;
      for(let j=0;j<3;j++) {
        let pivot=j;
        for(let k=j+1;k<3;k++) if(Math.abs(matrix[k][j])>Math.abs(matrix[pivot][j])) pivot=k;
        [matrix[j],matrix[pivot]]=[matrix[pivot],matrix[j]];
        const divisor=matrix[j][j];
        if(Math.abs(divisor)<1e-14) {singular=true;break;}
        for(let k=j;k<4;k++) matrix[j][k]/=divisor;
        for(let i=0;i<3;i++) if(i!==j) {
          const factor=matrix[i][j];
          for(let k=j;k<4;k++) matrix[i][k]-=factor*matrix[j][k];
        }
      }
      if(singular) break;
      residual=y.map((v,i)=>v-rows[i].reduce((sum,t,j)=>sum+t*matrix[j][3],0));
      const cutoff=quantile(residual.map(Math.abs).sort((a,b)=>a-b),0.75);
      keep=residual.map(v=>Math.abs(v)<=cutoff);
    }
    const median=quantile(residual.slice().sort((a,b)=>a-b),0.5);
    let up=0,down=0;
    for(const v of residual) {up=Math.max(up,v-median);down=Math.max(down,median-v);}
    if(Math.max(up,down)>1e-10*scale && Math.max(up,down)>2.5*Math.min(up,down))
      return up>down ? "absorbance" : "transmittance";
  }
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

function findPeaks(x, y, orientation = detectOrientation(y, x), prominencePercent = 0, prominence = null) {
  if (prominence != null && (!Number.isFinite(prominence) || prominence < 0)) throw new Error("prominence must be finite and nonnegative");
  if (x.length !== y.length) throw new Error("x and y must have equal length");
  if (!Number.isFinite(prominencePercent) || prominencePercent < 0 || prominencePercent > 100) throw new Error("prominencePercent must be in [0, 100]");
  if (!x.length) return {peaks: [], orientation};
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
  const minProm = Math.max(prominence ?? Math.max(4.0 * noise, 0.004 * span), span * prominencePercent / 100);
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
  const blocked = new Uint8Array(signal.length), peaks = [];
  for (const index of maxima) {
    if (blocked[index]) continue;
    const bases = [-1,1].map(direction => {
      let base = signal[index];
      for (let pos = index + direction; pos >= 0 && pos < signal.length && signal[pos] <= signal[index]; pos += direction)
        base = Math.min(base, signal[pos]);
      return base;
    });
    const prom = signal[index] - Math.max(...bases);
    if (prom < minProm) continue;
    blocked.fill(1, Math.max(0,index-distance+1), Math.min(signal.length,index+distance));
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
                  ? prom >= NOISE_FLOOR_MULTIPLE * noise : prom > 0});
  }
  const merged = mergeSplitBands(peaks.sort((a,b) => a.index-b.index), x, signal, noise);
  if (merged.length > 150) { merged.sort((a,b) => b.prominence-a.prominence); merged.length = 150; }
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
      const gap = Math.abs(previous.wavenumber - peak.wavenumber);
      /* The gap limit must be TIGHT: at 60 cm^-1 the merge joined the
         NIST acetonitrile's C#N (whose maximum is at 2267) to a
         neighbouring maximum and reported the band at 2282 - 15 cm^-1
         off, and outside the 2250 +/- 10 window the book prints. */
      if (gap > 0 && gap <= 20) {
        const hi = Math.max(previous._lastIndex ?? previous.index, peak.index);
        let loI = Math.min(previous._lastIndex ?? previous.index, peak.index);
        if (hi <= loI + 1) { out.push(peak); continue; }
        let dip = Infinity, dipIndex = loI;
        for (let pos = loI + 1; pos < hi; pos++) {
          if (signal[pos] < dip) { dip = signal[pos]; dipIndex = pos; }
        }
        const higher = Math.max(previous.intensity, peak.intensity);
        const spanX = x[hi] - x[loI];
        const baselineHere = spanX !== 0
          ? signal[loI] + ((x[dipIndex] - x[loI]) / spanX) * (signal[hi] - signal[loI])
          : Math.min(signal[loI], signal[hi]);
        const depth = Math.max(0, baselineHere - dip);
        if (depth <= 12.0 * noiseFloor) {
          /* the centroid weights must be BASELINE-CORRECTED */
          loI = Math.min(previous.index, peak.index);
          const hi = Math.max(previous._hiIndex ?? previous.index, peak.index);
          let sum = 0, weighted = 0, base = Infinity;
          for (let pos = loI; pos <= hi; pos++) base = Math.min(base, signal[pos]);
          for (let pos = loI; pos <= hi; pos++) {
            const weight = signal[pos] - base;
            sum += weight; weighted += x[pos] * weight;
          }
          const centre = sum > 0 ? weighted / sum : x[dipIndex];
          out[out.length - 1] = {
            wavenumber: decimalRound(centre, 2),
            intensity: decimalRound(higher, 6),
            relative: Math.max(previous.relative, peak.relative),
            index: loI, _lastIndex: peak.index, _hiIndex: hi,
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
  for (const item of out) { delete item._lastIndex; delete item._hiIndex; }
  return out;
}

function shapeContext(x, y, orientation = detectOrientation(y, x), baseline = null) {
  orientation = orientation || detectOrientation(y, x);
  const sign=orientation === "transmittance" ? -1 : 1;
  let sx=x, sy=y.map(v=>sign*v);
  let base=baseline === null ? null : typeof baseline === "number" ? y.map(()=>sign*baseline) : baseline.map(v=>sign*v);
  if(x.length && x[0]>x[x.length-1]) {
    sx=x.slice().reverse(); sy=sy.slice().reverse(); if(base!==null) base=base.slice().reverse();
  }
  let scale=1;
  for(const v of sy) scale=Math.max(scale,Math.abs(v));
  const dx=steps(sx).filter(v=>v>0);
  const differences=sy.slice(2).map((v,i)=>Math.abs(v-2*sy[i+1]+sy[i])).sort((a,b)=>a-b);
  return {x:sx,y:sy,base,floor:1e-12*scale,step:dx.length?quantile(dx,0.5):1,
    noise:differences.length?quantile(differences,0.5)/1.65:0};
}
function shapeTrace(ctx, centre, radius) {
  const {x,y,base}=ctx;
  if(base!==null) return [x,y.map((v,i)=>v-base[i])];
  const search=(v,right=false)=> {
    let lo=0,hi=x.length;
    while(lo<hi) {const m=(lo+hi)>>1;if(x[m]<v || (right && x[m]===v)) lo=m+1;else hi=m;}
    return lo;
  };
  let span=Math.max(64,4*ctx.step),previous=null;
  const maxSpan=Math.max(span,Math.min(centre-x[0],x[x.length-1]-centre));
  const valleys=[null,null];
  while(true) {
    const lo=search(centre-span),hi=search(centre+span,true);
    if(hi-lo<5 || (previous && previous[0]===lo && previous[1]===hi)) return null;
    previous=[lo,hi];
    const sx=x.slice(lo,hi),sy=y.slice(lo,hi),strip=Math.max(2*ctx.step,0.1*span);
    const left=[],right=[];
    for(let i=0;i<sx.length;i++) {if(sx[i]<=sx[0]+strip) left.push(i);if(sx[i]>=sx[sx.length-1]-strip) right.push(i);}
    const anchors=[left,right].map(indices=>{
      const mx=indices.reduce((s,i)=>s+sx[i],0)/indices.length,my=indices.reduce((s,i)=>s+sy[i],0)/indices.length;
      let denominator=0,numerator=0;
      for(const i of indices) {denominator+=(sx[i]-mx)**2;numerator+=(sx[i]-mx)*(sy[i]-my);}
      const variance=denominator/indices.length;
      const skew=denominator?indices.reduce((sum,i)=>sum+(sx[i]-mx)**3,0)/denominator:0;
      let qq=0,qy=0;
      for(const i of indices) {const dx=sx[i]-mx,q=dx*dx-variance-skew*dx;qq+=q*q;qy+=q*(sy[i]-my);}
      return [mx,my,denominator?numerator/denominator:0,qq>ctx.floor?qy/qq:0,variance,skew];
    });
    let [[ax,ay,al,ak,av,askew],[bx,by,bl,bk,bv,bskew]]=anchors;
    if(bx<=ax) return null;
    let slope=(by-ay)/(bx-ax),signal=sy.map((v,i)=>v-(ay+slope*(sx[i]-ax)));
    const local=[];
    for(let i=0;i<sx.length;i++) if(Math.abs(sx[i]-centre)<=radius) local.push(i);
    let height=0;
    for(const i of local) height=Math.max(height,signal[i]);
    if(!local.length) return null;
    const maxima=local.filter(i=>i>0 && i<sx.length-1 && signal[i]>signal[i-1] && signal[i]>=signal[i+1]
      && signal[i]>=Math.max(0.25*height,6*ctx.noise,ctx.floor));
    maxima.sort((a,b)=>Math.abs(sx[a]-centre)-Math.abs(sx[b]-centre) || a-b);
    let pivot=local[0];for(const i of local) if(signal[i]>signal[pivot]) pivot=i;
    if(maxima.length) pivot=maxima[0];
    const backgroundSlope=slope;
    for(const [side,direction] of [[0,-1],[1,1]]) {
      if(valleys[side]!==null) continue;
      let top=signal[pivot],low=top,lowIndex=pivot;
      for(let pos=pivot+direction;pos>=0 && pos<sx.length;pos+=direction) {
        const value=signal[pos];
        if(value>top) {top=low=value;lowIndex=pos;}
        else if(value<low) {low=value;lowIndex=pos;}
        if(low<=0.2*height && top-low>=Math.max(0.8*height,4*ctx.noise,ctx.floor) && value-low>Math.max(0.05*height,4*ctx.noise,ctx.floor)) {
          valleys[side]=[sx[lowIndex],sy[lowIndex]];break;
        }
      }
    }
    if(valleys[0]!==null) [ax,ay]=valleys[0];
    if(valleys[1]!==null) [bx,by]=valleys[1];
    if(bx<=ax) return null;
    slope=(by-ay)/(bx-ax);signal=sy.map((v,i)=>v-(ay+slope*(sx[i]-ax)));
    height=0;
    for(const i of local) height=Math.max(height,signal[i]);
    const distance=Math.min(span,bx-ax);
    let allowance=Math.max(0.02*height,4*ctx.noise*distance/strip,ctx.floor);
    if(span>=maxSpan) allowance=Math.max(allowance,0.1*height);
    // A valley can sit on a broad tail; the discarded endpoint can instead
    // sit on a neighbour. Accept a quiet flank against either anchor line.
    const slopes=valleys.some(v=>v!==null)?[backgroundSlope,slope]:[slope];
    let quiet=[al,bl].every((gradient,side)=>valleys[side]!==null || Math.min(...slopes.map(s=>Math.abs(gradient-s)))*distance<=allowance);
    if(!quiet && valleys.every(v=>v===null)) {
      // Endpoint curvature must also explain both endpoint derivatives.
      const curvature=(ak+bk)/2;
      ay-=curvature*av;by-=curvature*bv;slope=(by-ay)/(bx-ax);
      const curved=sy.map((v,i)=>v-(ay+slope*(sx[i]-ax)+curvature*(sx[i]-ax)*(sx[i]-bx)));
      height=0;for(const i of local) height=Math.max(height,curved[i]);
      allowance=Math.max(0.02*height,4*ctx.noise*distance/strip,ctx.floor);
      const errors=[Math.abs(al-curvature*askew-(slope+curvature*(ax-bx)))*distance,
                    Math.abs(bl-curvature*bskew-(slope+curvature*(bx-ax)))*distance];
      if(span>=maxSpan) allowance=Math.max(allowance,0.1*height);
      quiet=Math.max(...errors)<=allowance;
      if(quiet) signal=curved;
    }
    if(quiet) {
      const inside=sx.map((v,i)=>i).filter(i=>sx[i]>=ax && sx[i]<=bx);
      return [inside.map(i=>sx[i]),inside.map(i=>signal[i])];
    }
    span=Math.min(span*2,maxSpan);
  }
}
function measureShape(x, y, wavenumber, orientation = detectOrientation(y, x), context = null, window = 12) {
  const unknown={width:null,asymmetry:null,shape:"unknown"};
  if(x.length<10) return unknown;
  orientation = orientation || detectOrientation(y,x);
  const ctx=context || shapeContext(x,y,orientation),radius=Math.min(Math.max(window,2*ctx.step),25);
  const trace=shapeTrace(ctx,wavenumber,radius);
  if(trace===null) return unknown;
  let signal; [x,signal]=trace;
  const floor=ctx.floor,offset=ctx.x.indexOf(x[0]),raw=ctx.y.slice(offset,offset+x.length);
  let maximum=-Infinity;
  for(let i=0;i<x.length;i++) if(Math.abs(x[i]-wavenumber)<=radius) maximum=Math.max(maximum,signal[i]);
  if(maximum===-Infinity) return unknown;
  const threshold=Math.max(6*ctx.noise,floor),candidates=[];
  let i=1;
  while(i<x.length-1) {
    let end=i;
    // Raw detector saturation remains a plateau after a tilted baseline.
    while(end+1<x.length && (Math.abs(signal[end+1]-signal[i])<=floor || Math.abs(raw[end+1]-raw[i])<=floor)) end++;
    const apex=(x[i]+x[end])/2;
    // Test a raw flat top in raw coordinates; subtracting a sloped
    // background can tilt it. FWHM still uses the corrected signal.
    const rawPlateau=end>i && raw.slice(i,end+1).every(value=>Math.abs(value-raw[i])<=floor);
    const contour=rawPlateau?raw:signal;
    if(end<x.length-1 && Math.abs(apex-wavenumber)<=radius && contour[i]>contour[i-1]+floor
       && contour[end]>contour[end+1]+floor && signal[i]>=Math.max(0.25*maximum,threshold)) {
      const peakHeight=Math.max(contour[i],contour[end]),minima=[];
      for(const [start,direction] of [[i,-1],[end,1]]) {
        let low=contour[start],pos=start+direction;
        while(pos>=0 && pos<x.length && contour[pos]<=peakHeight+floor) {low=Math.min(low,contour[pos]);pos+=direction;}
        minima.push(low);
      }
      if(peakHeight-Math.max(...minima)>=threshold) candidates.push({distance:Math.abs(apex-wavenumber),idx:i,end,apex});
    }
    i=end+1;
  }
  if(!candidates.length) return unknown;
  candidates.sort((a,b)=>a.distance-b.distance || a.idx-b.idx);
  const {idx,end}=candidates[0],half=(signal[idx]+signal[end])/4,edges=[];
  for(const [start,direction] of [[idx,-1],[end,1]]) {
    let pos=start;
    while(pos+direction>=0 && pos+direction<x.length && signal[pos+direction]>=half) pos+=direction;
    const other=pos+direction;
    if(other<0 || other>=x.length) return unknown;
    edges.push(x[pos]+(x[other]-x[pos])*(half-signal[pos])/(signal[other]-signal[pos]));
  }
  const [left,right]=edges;
  const tied=candidates.filter(p=>p.apex>=left && p.apex<=right && Math.abs(signal[p.idx]-signal[idx])<=Math.max(floor,0.01*signal[idx],2*ctx.noise));
  let first=Infinity,last=-Infinity;
  for(const p of tied) {first=Math.min(first,p.apex);last=Math.max(last,p.apex);}
  const apex=(first+last)/2,width=right-left,asym=width?((apex-left)-(right-apex))/width:0;
  return {width:decimalRound(width,1),asymmetry:decimalRound(asym,3),shape:widthShape(width)};
}

function widthShape(width) {
  return !width ? 'unknown' : width < 22 ? 'sharp' : width < 55 ? 'blunt' : 'broad';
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
  let maxY = -Infinity;
  for (const value of y) maxY = Math.max(maxY, value);
  const s = scale === undefined ? (maxY > 2 ? 100 : 1) : scale;
  return y.map(v => -Math.log10(Math.max(MIN_TRANSMITTANCE, v / s)));
}

function baselineChunks(sx, nPoints) {
  const count=Math.min(sx.length,nPoints), chunks=[];
  let start=0;
  for(let k=0;k<count;k++) {
    const edge=sx[0]+(sx[sx.length-1]-sx[0])*(k+1)/count;
    let stop=start;
    while(stop<sx.length && (k===count-1 || sx[stop]<edge)) stop++;
    if(stop>start) chunks.push([start,stop]);
    start=stop;
  }
  return chunks;
}
function rubberbandBaseline(x, y, nPoints = 64) {
  if (x.length !== y.length) throw new Error("x and y must have equal length");
  if (!Number.isInteger(nPoints) || nPoints < 2) throw new Error("baseline_points must be an integer of at least 2");
  if (x.length < 10) return x.map(() => 0);
  const sorted = x.map((v,i) => [v,y[i]]).sort((a,b) => a[0]-b[0]), points = [];
  for (const p of sorted) {
    if (points.length && points[points.length-1][0] === p[0]) points[points.length-1][1] = Math.min(points[points.length-1][1], p[1]);
    else points.push(p.slice());
  }
  const n = points.length, indices = new Set([0,n-1]);
  if(n<10) return x.map(()=>0);
  for (const [start,stop] of baselineChunks(points.map(p=>p[0]),nPoints)) {
    let best=start;
    for(let j=start+1;j<stop;j++) if(points[j][1]<points[best][1]) best=j;
    indices.add(best);
  }
  const hull=[];
  for (const i of [...indices].sort((a,b)=>a-b)) {
    const p=points[i];
    while(hull.length>=2) {
      const a=hull[hull.length-2], b=hull[hull.length-1];
      if ((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>0) break;
      hull.pop();
    }
    hull.push(p);
  }
  return x.map(v => {
    let lo=0,hi=hull.length-1;
    while(hi-lo>1) { const m=(lo+hi)>>1; if(hull[m][0]<=v) lo=m; else hi=m; }
    const a=hull[lo],b=hull[hi];
    return a[0]===b[0] ? a[1] : a[1]+(b[1]-a[1])*(v-a[0])/(b[0]-a[0]);
  });
}

const reflectanceNote = 'Raw reflectance is not absorbance. Extrema and band matches are provisional; structural confirmation requires an absorption spectrum.';

function preprocessSpectrum(x, y, opts = {}) {
  const notes = [];
  let orientation = detectOrientation(y, x);
  let procY = y.slice();
  if (y.reflectance) return {x, y:procY, orientation, notes:[reflectanceNote]};
  if (!y.length) return {x, y:procY, orientation, notes};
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
    procY = toAbsorbance(procY, y.percentT ? 100 : undefined);
    orientation = "absorbance";
    notes.push("converted %T to absorbance (A = -log10 T, Wartewig Sec. 10.3)");
  }
  /* 2. rubberband baseline (Wartewig 10.1) */
  if (opts.baseline && orientation === "absorbance") {
    const base = rubberbandBaseline(x, procY, opts.baseline_points ?? 64);
    procY = procY.map((v, i) => v - base[i]);
    const sx=[...new Set(x)].sort((a,b)=>a-b);
    notes.push(sx.length<10 ? "rubberband baseline skipped (<10 points)" :
      `rubberband baseline subtracted (${baselineChunks(sx,opts.baseline_points ?? 64).length} baseline points, Wartewig Sec. 10.1)`);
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
  const groupsAt = wn => [].concat(assigned?.get(wn) ?? []);
  if (rule.exclude_assigned && [...(assigned || [])].some(([wn]) => groupsAt(wn).some(group => rule.exclude_assigned.includes(group)))) return null;
  widths = widths || new Map();
  if ((rule.exclude_significant || []).some(([lo, hi, floor]) =>
    bandMatches(peaks, lo, hi, tol).some(p => p.relative >= floor))) return null;
  if ((rule.exclude || []).some(w => hasBand(peaks, ...w, tol))) return null;
  if (rule.single_amide_nh && [...(assigned || [])].filter(([wn, group]) =>
      wn >= 3150 && wn <= 3550 && groupsAt(wn).includes("nh_stretch")).length !== 1) return null;
  if (rule.nh_count != null && new Set(bandMatches(peaks, 3150, 3500, tol).map(p => p.wavenumber)).size !== rule.nh_count) return null;
  if (rule.no_olefin_oop && [[885, 895], [905, 915], [960, 970], [985, 995]].some(
      w => bandMatches(peaks, ...w, tol).some(p => p.relative >= 0.08 && p.aboveNoise !== false))) return null;
  const windows = rule.strong_band ? [rule.strong_band] : (rule.bands || []).map(w => [w]);
  if (!windows.length) return null;
  if (rule.require_c_c) windows.push([[1630, 1680]]);
  const optional = [];
  for (const w of rule.support || []) (rule.support_optional ? optional : windows).push([w]);
  const options = [];
  const primaryExclusion = rule.exclude_primary_signature;
  const blockedPrimary = new Set();
  for (const [category, indices] of Object.entries(rule.exclude_explained_primary || {})) {
    for (const signature of KB.structural_diagnostics[category].rules) {
      const bands = ruleMatches(signature, peaks, tol, undefined, undefined, widths, assigned);
      if (bands) for (const index of indices) for (const p of bandMatches(peaks, ...signature.bands[index], signature.tolerance ?? tol)) blockedPrimary.add(p.wavenumber);
    }
  }
  if (primaryExclusion && ruleMatches(primaryExclusion, peaks, tol) !== null) {
    for (const p of bandMatches(peaks, ...primaryExclusion.bands[0], primaryExclusion.tolerance ?? tol))
      blockedPrimary.add(p.wavenumber);
  }
  for (const [index, alternatives] of [...windows, ...optional].entries()) {
    let hits = [...new Map(alternatives.flatMap(w => bandMatches(peaks, ...w, tol))
      .map(p => [p.wavenumber, p])).values()];
    if (rule.require_above_noise) hits = hits.filter(p => p.aboveNoise);
    if (rule.require_c_c) hits = hits.filter(p => index === 0 ? p.aboveNoise !== false : olefinWitness(p, peaks, tol));
    if (index === 0) hits = hits.filter(p => !blockedPrimary.has(p.wavenumber));
    if (index === 0 && (rule.isolated_in || rule.competing_carbonyl)) {
      const width = wn => (widths instanceof Map ? widths.get(wn) : widths[wn]) || 0;
      if (rule.isolated_in) {
        const neighbours = bandMatches(peaks, ...rule.isolated_in, 0).filter(p => p.aboveNoise);
        hits = hits.filter(p => neighbours.length === 1 && neighbours[0].wavenumber === p.wavenumber &&
          width(p.wavenumber) > 0 && width(p.wavenumber) < rule.max_primary_width);
      }
      if (rule.competing_carbonyl) {
        const rivals = bandMatches(peaks, ...rule.competing_carbonyl, 0).filter(p => p.aboveNoise && !overtones.has(p.wavenumber));
        hits = hits.filter(p => !rivals.some(r => r.relative >= p.relative && r.wavenumber - p.wavenumber >
          Math.max(tol, (width(p.wavenumber) + width(r.wavenumber)) / 2)));
      }
    }
    if (rule.band_shapes?.[index]) hits = hits.filter(p => rule.band_shapes[index].includes(
      widthShape(widths instanceof Map ? widths.get(p.wavenumber) : widths[p.wavenumber])));
    const group = rule.assigned_groups?.[index];
    if (group) hits = hits.filter(p => groupsAt(p.wavenumber).includes(group));
    // A complete multi-band signature can support a structural candidate
    // without forcing its group to win the assignment of a shared band.
    const supportedGroup = rule.supported_groups?.[index];
    if (supportedGroup) {
      const relatives = Object.fromEntries(peaks.map(p => [p.wavenumber, p.relative]));
      hits = hits.filter(p => lookup(p.wavenumber, "ir", Object.keys(relatives).map(Number),
        undefined, {}, relatives, widths instanceof Map ? widths.get(p.wavenumber) : widths[p.wavenumber]).some(h =>
          h.group.id === supportedGroup && h.supported && !h.broad));
    }
    const compatible = rule.compatible_assignment?.[index];
    if (compatible) hits = hits.filter(p => !assigned?.has(p.wavenumber) || groupsAt(p.wavenumber).includes(compatible));
    if (rule.no_carbonyl || (index === 1 && rule.require_c_c))
      hits = hits.filter(p => !carbonyl.has(p.wavenumber));
    if (index === 0 && rule.no_overtone) hits = hits.filter(p => !overtones.has(p.wavenumber));
    if (index === 0 && (rule.count != null || rule.strong_fraction != null)) {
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
      if (index > partnerFloors.length) {
        if (rule.pattern) hits = hits.filter(p => p.aboveNoise !== false || p.relative >= 0.25);
        else if (group === 'nh_stretch' || rule.broader_than_primary?.includes(index)) hits = hits.filter(p => p.aboveNoise !== false);
      }
    }
    if (index === 0 && rule.intensity === "weak") hits = hits.filter(p => p.relative < 0.25);
    if (index === 0 && rule.intensity === "medium-to-strong") floor = Math.max(floor, 0.25);
    hits = hits.filter(p => p.relative >= floor && p.relative <= (rule.max_relative ?? 1));
    options.push(new Map(hits.sort((a,b) => b.relative - a.relative).map(p => [p.wavenumber, p])));
  }
  /* A rule's PARTNER band may be excluded by a signature: the partner
     window of the amide rule (the NH2 scissoring, 1590-1640) also holds
     the aromatic v8a band of a benzene ring, so a ring could otherwise
     satisfy it and an aryl ketone's C=O be read as an amide. */
  const partnerEx = rule.exclude_signature_partner;
  if (partnerEx) {
    const witnesses=(partnerEx.bands || []).map(w=>bandMatches(peaks,...w,tol).map(p=>p.wavenumber));
    const present=witnesses.length>0 && distinctMatches(witnesses)!==null;
    if (present) {
      const blocked = new Set();
      for (const w of (partnerEx.bands || [])) {
        for (const pk of bandMatches(peaks, w[0], w[1], tol)) blocked.add(pk.wavenumber);
      }
      for (let wi = 1; wi < options.length; wi++) {
        const kept = new Map();
        for (const [wn, v] of options[wi]) if (!blocked.has(wn)) kept.set(wn, v);
        options[wi] = kept;
      }
    }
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
  if (rule.count != null || rule.strong_fraction != null) {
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
  if (rule.stronger_primary && matched.length > 1 && matched[0][0].relative < matched[1][0].relative) return null;
  if (rule.min_separation && matched.length > 1 && Math.abs(matched[0][0].wavenumber - matched[1][0].wavenumber) < rule.min_separation) return null;
  if (rule.dominant_in_region) {
    const rlo = Math.min(...rule.dominant_in_region), rhi = Math.max(...rule.dominant_in_region);
    const matchedVals = matched.flat().filter(p => p.wavenumber >= rlo && p.wavenumber <= rhi).map(p => p.relative);
    if (!matchedVals.length) return null;
    const bestMatched = Math.max(...matchedVals);
    const regionWindows = windows.flat().filter(w => !(Math.max(...w) < rlo || Math.min(...w) > rhi));
    for (const p of peaks) {
      const wn = p.wavenumber;
      if (!(wn >= rlo && wn <= rhi && p.aboveNoise !== false)) continue;
      if (regionWindows.some(w => wn >= Math.min(...w) - tol && wn <= Math.max(...w) + tol)) continue;
      if (p.relative >= bestMatched) return null;
    }
  }
  if (rule.split_primary) {
    const anchor = matched[0][0].wavenumber;
    const radius = ((widths instanceof Map ? widths.get(anchor) : widths?.[anchor]) || 0) / 2;
    const region = rule.terminal_stretch ? bandMatches(peaks, ...rule.bands[0], tol) : peaks;
    const lobes = region.filter(peak => peak.wavenumber !== anchor && Math.abs(peak.wavenumber-anchor) <= radius && peak.relative >= rule.min_relative && (!rule.require_above_noise || peak.aboveNoise));
    if (!lobes.length) return null;
    matched[0].push(...lobes);
    if (rule.resolved_contour && !matched.every(bands => bands.some(p => p.aboveNoise))) return null;
  }
  if (rule.exclude_carbonate && familyOfPeaks(peaks) === "carbonate") return null;
  /* a rule may be excluded by a SIGNATURE: a set of bands that together
     identify a different group (the ketone rule is excluded by the
     carboxylic-acid dimer signature). The rule is excluded only when the
     WHOLE signature is present - a missing window means the signature is
     absent, so the rule still applies. */
  const signature = rule.exclude_signature;
  if (signature) {
    const qualifies = p => {
      const width = widths instanceof Map ? widths.get(p.wavenumber) : widths[p.wavenumber];
      return (p.relative || 0) >= (signature.min_relative ?? 0)
        && (signature.min_width == null || (width != null && width >= signature.min_width))
        && (signature.max_width == null || (width != null && width <= signature.max_width));
    };
    if (signature.bands?.length && distinctMatches(signature.bands.map(w => bandMatches(peaks,...w,tol).filter(qualifies).map(p=>p.wavenumber))) !== null) return null;
  }
  return matched;
}

function irDemotions(peak, tol) {
  const rules = KB.structural_diagnostics.strength_and_shape?.rules || [];
  return Object.fromEntries(rules.filter(rule => rule.demote_ir && ruleMatches({...rule, min_relative: 0}, [peak], tol))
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
  const upper = bandMatches(peaks, 1570, 1610, tol), lower = bandMatches(peaks, 1490, 1510, tol);
  if ([...upper, ...lower].some(p => p.relative >= 0.08 && p.aboveNoise !== false)) return true;
  const resolved = peaks.filter(p => p.aboveNoise);
  if (!hasBand(resolved, 3010, 3110, tol)) return false;
  const modes = [[1588,1612], [1568,1592], [1460,1510]].map(window => bandMatches(resolved, ...window, 0));
  return modes.some((band,index) => modes.slice(index+1).some(other => band.some(first =>
    other.some(second => Math.abs(first.wavenumber-second.wavenumber) > tol))));
}

function olefinWitness(peak, peaks, tol) {
  return peak.relative >= 0.25 || (peak.aboveNoise !== false && ((peak.wavenumber >= 1630 && peak.wavenumber <= 1680) ||
    bandMatches(peaks, 3010, 3110, tol).some(band => band.aboveNoise !== false)));
}

function coversTrace(x, lo, hi) {
  if (!x.length || x[0] > lo || x.at(-1) < hi) return false;
  for (let i = 1; i < x.length && x[i-1] < hi; i++)
    if (x[i] > lo && x[i] - x[i-1] > 11) return false;
  return true;
}

function prominenceWidth(x, y, centre, prominence) {
  if (prominence <= 0) return 0;
  let i = 0;
  for (let j = 1; j < x.length; j++)
    if (Math.abs(x[j] - centre) < Math.abs(x[i] - centre)) i = j;
  const level = y[i] - prominence / 2;
  let left = i, right = i;
  while (left >= 0 && y[left] > level) left--;
  while (right < x.length && y[right] > level) right++;
  if (left < 0 || right === x.length) return 0;
  const crossing = (a,b) => x[a] + (x[b]-x[a]) * (level-y[a]) / (y[b]-y[a]);
  return crossing(right,right-1) - crossing(left,left+1);
}

function amineWitnesses(trace, peaks, assigned, phase, prominence) {
  const rule = KB.trace_patterns.alkyl_amine;
  const matched = ruleMatches(rule, peaks, 0, undefined, undefined, null, assigned);
  const {x, y} = trace;
  if (!matched || !coversTrace(x, 3200, 3500)) return null;
  const sx = [], sy = [];
  for (let i = 0; i < x.length; i++) if (x[i] >= 3200 && x[i] <= 3500) {
    sx.push(x[i]);
    sy.push(y[i]);
  }
  const local = findPeaks(sx, sy, "absorbance", 0, prominence).peaks;
  const noise = Math.max(shapeContext(sx, sy, "absorbance").noise, estimateNoise(sy.filter((_,i) => sx[i] > 3400)));
  const stretch = local.filter(p => {
    if (p.prominence <= 0 || p.prominence < NOISE_FLOOR_MULTIPLE * noise) return false;
    const width = prominenceWidth(sx, sy, p.wavenumber, p.prominence);
    return width >= 22 && p.wavenumber-width/2 >= 3250 && p.wavenumber+width/2 <= 3400;
  });
  if (stretch.length !== 1) return null;
  const witnesses = [stretch, ...matched];
  const strongest = (bands, key) => bands.reduce((a,b) => b[key] > a[key] ? b : a);
  const lowCH = bandMatches(peaks, 2800, 2837, 0).filter(p => p.aboveNoise);
  if (phase !== "gas")
    return lowCH.length ? [rule.tentative, "low", [...witnesses, [strongest(lowCH, "relative")]]] : null;
  const wag = bandMatches(peaks, 665, 910, 0).filter(p =>
    p.aboveNoise && prominenceWidth(x, y, p.wavenumber, p.prominence) >= 55);
  if (!wag.length) return null;
  witnesses.push([strongest(wag, "prominence")]);
  const scissor = bandMatches(peaks, 1590, 1650, 0).filter(p =>
    p.aboveNoise && assigned.get(p.wavenumber)?.includes("nh2_scissor"));
  if (scissor.length) return [rule.primary, "medium", [...witnesses, [strongest(scissor, "relative")]]];
  if (lowCH.length && stretch[0].wavenumber >= 3310 && stretch[0].wavenumber <= 3350)
    return [rule.secondary, "medium", [...witnesses, [strongest(lowCH, "relative")]]];
  return null;
}

function inferStructure(peaks, assignments, tol = 8, spectrum = "ir", opts = {}, widths = {}, hasAcidEnvelope = null, trace = null, localProminence = null) {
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
        !assigned.get(matched[i][0].wavenumber)?.includes(group))) confidence = "medium";
    add(category.replace(/_/g, " "), conclusion, confidence);
    for (const assignment of assignments || []) if (wns.includes(assignment.wavenumber)) {
      const note = {then: conclusion, bands: wns};
      for (const [index, witnesses] of matched.entries()) {
        if (rule.coupled_modes?.[index] && witnesses.some(p => p.wavenumber === assignment.wavenumber))
          note.coupled = rule.coupled_modes[index];
        if (rule.structural_groups?.[index] && witnesses.some(p => p.wavenumber === assignment.wavenumber))
          note.group = rule.structural_groups[index];
        const group = rule.assigned_groups?.[index] || rule.compatible_assignment?.[index];
        if (witnesses.some(p => p.wavenumber === assignment.wavenumber) &&
            assignment.candidates.some(c => c.groupId === group && c.alternative)) note.group = group;
      }
      assignment.structureNotes.push(note);
    }
  }
  const readings = assignments ?? assignBands(peaks, spectrum, null, tol, opts, widths);
  const assigned = new Map();
  for (const assignment of readings) {
    assignment.structureNotes = [];
    const groups = assignment.candidates.filter(c => !c.broad || c.alternative).map(c => c.groupId);
    if (groups.length) assigned.set(assignment.wavenumber, groups);
  }
  const positions = peaks.map(p => p.wavenumber), overtones = new Map();
  const resolved = new Set(peaks.filter(p => p.aboveNoise !== false && p.aboveNoise !== null).map(p => p.wavenumber));
  /* The overtone lookup must see the band heights: the overtone range carries
     a floor on its PARTNER band (requires_min_relative), and without the
     heights that floor is silently ignored. */
  const relatives = {};
  for (const p of peaks) relatives[p.wavenumber] = p.relative === undefined ? 1 : p.relative;
  for (const wn of positions) {
    const hit = lookup(wn, "ir", positions, "overtone", opts, relatives, null, null, resolved)
      .find(h => h.group.id === "oop_overtone" && h.supported);
    if (hit) overtones.set(wn, hit.range);
  }
  const carbonylPeaks = peaks.filter(p => spectrum !== "ir" || !irDemotions(p, tol).carbonyl);
  hasAcidEnvelope ??= bandMatches(peaks, 2950, 3050, tol).some(p => p.relative >= 0.6);
  let contour = false;
  const coupledCarbonyls = new Set();
  const carbonyl = new Set(), amidePartners = new Set(), amideNH = new Set(), chelatedPairs = [];
  for (const category of ["carbonyl_type", "carbonyl_below_1700"]) {
    for (const rule of KB.structural_diagnostics[category]?.rules || []) {
      if (rule.spectrum && rule.spectrum !== spectrum) continue;
      if (rule.phase && rule.phase !== opts.phase) continue;
      const matched = ruleMatches(rule, carbonylPeaks, tol, new Set(), overtones, widths, assigned);
      if (!matched) continue;
      if (rule.chelated_oh) chelatedPairs.push([matched[2][0].wavenumber, matched[1][0].wavenumber]);
      matched.slice(0, rule.carbonyl_bands || 1).flat().forEach(p => {
        carbonyl.add(p.wavenumber);
        if (rule.carbonyl_bands > 1) coupledCarbonyls.add(p.wavenumber);
      });
      contour ||= rule.contour;
      if (rule.amide_pair) {
        matched[1].forEach(p => amidePartners.add(p.wavenumber));
        for (const [index, group] of Object.entries(rule.assigned_groups))
          if (group === 'nh_stretch') matched[index].forEach(p => amideNH.add(p.wavenumber));
      }
    }
  }
  let aromatic = null;
  const aromaticPatterns = [];
  const olefinPatterns = new Map();
  const ringSupported = hasRingSupport(peaks, tol);
  const aromaticNitroContext = (
    peaks.some(p => p.wavenumber >= 1585 && p.wavenumber <= 1615 && p.relative >= 0.08 && p.aboveNoise !== false)
    && !peaks.some(p => p.wavenumber >= 1560 && p.wavenumber <= 1585 && p.relative >= 0.5)
    && (peaks.some(p => p.wavenumber >= 3010 && p.wavenumber <= 3110 && p.aboveNoise !== false)
        || peaks.some(p => p.wavenumber >= 1480 && p.wavenumber <= 1555 && p.relative >= 0.45))
  );
  const terminalBands = new Set();
  for (const rule of KB.structural_diagnostics.alkyne_type.rules) {
    if (!rule.terminal_stretch || rule.spectrum !== spectrum || (rule.phase && rule.phase !== opts.phase)) continue;
    const match = ruleMatches(rule, peaks, tol, undefined, undefined, widths, assigned);
    if (match) for (const peak of match[rule.terminal_index ?? 0]) terminalBands.add(peak.wavenumber);
  }
  // Multi-band carbonyl evidence. Keep other carbonyls available.
  const explained = new Set(coupledCarbonyls);
  let coupledRing = null;
  if (spectrum === "ir" && trace) {
    const patterns = KB.trace_patterns;
    const matchTrace = rule => ruleMatches(rule, carbonylPeaks, Math.min(tol, 8), undefined, undefined, widths, assigned);
    const acyl = matchTrace(patterns.aryl_acyl);
    if (acyl && ![0,5].some(i => coupledCarbonyls.has(acyl[i][0].wavenumber))) {
      const [main, , , , ring, side] = acyl.map(group => group[0]);
      const spacing = main.wavenumber - side.wavenumber;
      if (spacing >= 15 && spacing <= 70 && side.relative < main.relative &&
          Math.abs(2 * ring.wavenumber - side.wavenumber) <= 25) {
        record("acyl environment", patterns.aryl_acyl, acyl);
        coupledRing = ring.wavenumber;
        explained.add(side.wavenumber);
        carbonyl.add(main.wavenumber);
      }
    }
    if (!hasAcidEnvelope) {
      for (const rule of patterns.conjugated_esters) {
        const bands = matchTrace(rule);
        if (!bands || explained.has(bands[0][0].wavenumber)) continue;
        if (bands[1][0].wavenumber - bands[2][0].wavenumber < 35) continue;
        record("carbonyl_type", rule, bands);
        explained.add(bands[0][0].wavenumber);
        carbonyl.add(bands[0][0].wavenumber);
        if (rule.structural_groups[3] === "cc_stretch") {
          const alkene = bands[3][0].wavenumber;
          explained.add(alkene);
          carbonyl.delete(alkene);
        }
      }
    }
    const amide = matchTrace(patterns.overlapping_amide);
    if (amide && !amidePartners.size && !terminalBands.size) {
      record("carbonyl_type", patterns.overlapping_amide, amide);
      explained.add(amide[0][0].wavenumber);
      carbonyl.add(amide[0][0].wavenumber);
      for (const [band] of amide.slice(1, 3)) amideNH.add(band.wavenumber);
    }
  }
  const occupiedXH = new Set([...terminalBands, ...amideNH]);
  for (const [category, block] of Object.entries(KB.structural_diagnostics)) {
    for (const rule of block.rules) {
      if (rule.spectrum && rule.spectrum !== spectrum) continue;
      if (rule.phase && rule.phase !== opts.phase) continue;
      if (rule.requires_acid_envelope && !hasAcidEnvelope) continue;
      let available = ["nitrogen_oxygen", "carboxylate_nitro", "amine_type", "alkene_substitution"].includes(category)
        ? peaks.filter(p => !amidePartners.has(p.wavenumber)) : peaks;
      if (["carbonyl_type", "carbonyl_below_1700"].includes(category)) available = carbonylPeaks;
      if (rule.fallback_carbonyl && explained.size) available = available.filter(p => !explained.has(p.wavenumber));
      if (spectrum !== "ir" && rule.demote_ir) continue;
      if (rule.check_alcohol_conflicts && occupiedXH.size) available = available.filter(p => !occupiedXH.has(p.wavenumber));
      if (category === "nitrogen_oxygen" && rule.nitro_class) {
        if (rule.nitro_class === "aliphatic" && aromaticNitroContext) continue;
        if (rule.nitro_class === "aromatic" && !aromaticNitroContext &&
            block.rules.some(r => r.nitro_class === "aliphatic" &&
              ruleMatches(r, available, tol, carbonyl, overtones, widths, assigned) !== null)) continue;
      }
      const matched = ruleMatches(rule, available, tol, carbonyl, overtones, widths, assigned);
      if (!matched) continue;
      if (rule.check_alcohol_conflicts && bandMatches(peaks, 1650, 1855, 0).some(p => p.relative >= 0.55) &&
          !(ringSupported && chelatedPairs.some(([oh, acyl]) => oh === matched[0][0].wavenumber && acyl !== matched[1][0].wavenumber))) {
        add('alcohol overlap', 'O-H and C-O in the presence of a strong carbonyl do not establish a separate alcohol (Mayo Ch. 6 IV.A-B; Ch. 7 Table 7.2).', 'advisory');
        continue;
      }
      if (category === "aromatic_substitution") {
        if (!ringSupported) continue;
        if (matched[0][0].wavenumber === coupledRing) {
          add("ring mode overlap", "The ring vibration may couple to the carbonyl. Check the substitution pattern independently.", "advisory");
          continue;
        }
        aromaticPatterns.push({rule, matched});
      } else if (rule.alkene_pattern) {
        const witness = matched[1][0].wavenumber;
        if (!olefinPatterns.has(witness)) olefinPatterns.set(witness, []);
        olefinPatterns.get(witness).push({rule, matched});
      } else record(category, rule, matched);
    }
  }
  if (aromaticPatterns.length) {
    const hasOrtho = aromaticPatterns.some(p => p.rule.pattern === "ortho");
    const hasPara = aromaticPatterns.some(p => p.rule.pattern === "para");
    const aliphaticNitro = !aromaticNitroContext && findings.some(
      f => f.topic === "nitrogen oxygen" && f.conclusion.toLowerCase().includes("aliphatic")
    );
    for (const {rule, matched} of (aliphaticNitro ? [] : aromaticPatterns)) {
      if (["monosubstituted", "meta", "1,2,3-trisubstituted"].includes(rule.pattern) && matched.length > 1) {
        const primaryRel = matched[0][0].relative;
        const supWn = matched[1][0].wavenumber, supRel = matched[1][0].relative;
        if (hasOrtho && supWn < 680 && supRel < 0.25 * primaryRel) continue;
        if (hasPara && supRel < 0.10 && supRel < 0.25 * primaryRel) continue;
      }
      const strength = matched[0][0].relative;
      if (!aromatic || strength > aromatic.strength ||
          (strength === aromatic.strength && matched.length > aromatic.matched.length))
        aromatic = {strength, matched, rule};
    }
  }
  for (const patterns of olefinPatterns.values()) {
    const ambiguous = new Set(patterns.map(p => p.rule.alkene_pattern)).size > 1;
    for (const {rule, matched} of patterns) {
      const shared = (
        (rule.alkene_pattern === 'cis' && ringSupported)
        || (rule.alkene_pattern === 'trisubstituted'
            && (ringSupported || (matched[1][0].relative < 0.25 && matched[1][0].wavenumber < 1665 - tol)))
      );
      record('alkene_substitution', shared ? {...rule, confidence:'low'} : rule, matched, ambiguous);
    }
  }
  if (aromatic) {
    const sameBand = aromaticPatterns.filter(p =>
      p.matched[0][0].wavenumber === aromatic.matched[0][0].wavenumber);
    let rule = aromatic.rule;
    // The lower tolerance skirt belongs to the 690 core; the upper skirt
    // overlaps polar interference. Use each rule's effective tolerance,
    // with half a wavenumber for the table's integer-rounded endpoint.
    const coreWindows = KB.structural_diagnostics.aromatic_substitution.rules
      .filter(candidate => ["monosubstituted", "meta"].includes(candidate.pattern))
      .flatMap(candidate => (candidate.support || []).map(window =>
        [Math.min(...window) - (candidate.tolerance ?? tol), Math.max(...window) + 0.5]));
    const inCore = wn => coreWindows.some(([lo, hi]) => lo <= wn && wn < hi);
    const coreSupport = sameBand.some(p => p.matched.slice(1).some(group =>
      group.some(b => inCore(b.wavenumber)))) || (
      sameBand.some(p => ["monosubstituted", "meta"].includes(p.rule.pattern)) &&
      peaks.some(p => p.wavenumber >= 682 && p.wavenumber <= 698 && (p.relative ?? 0) >= 0.1 &&
        (p.aboveNoise !== false || (p.relative ?? 0) >= 0.25))
    );
    const interferingSupport = sameBand.some(p => p.rule.pattern === "1,2,3-trisubstituted" &&
      (p.rule.support || []).some((window, i) =>
        (p.matched[i + 1] || []).some(b =>
          Math.min(...window) - (p.rule.tolerance ?? tol) <= b.wavenumber &&
          b.wavenumber <= Math.max(...window) + (p.rule.tolerance ?? tol) && !inCore(b.wavenumber))));
    if (!coreSupport && interferingSupport) {
      rule = {...rule, confidence: "medium", then: rule.then +
        " Strongly polar substituents may introduce interfering bands at 700-725 cm^-1; ortho disubstitution cannot be excluded (Ning Ch. 5)."};
    }
    record("aromatic substitution", rule, aromatic.matched);
  }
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
    a.wavenumber >= 3150 && a.wavenumber <= 3500 && (a.relative ?? 1) >= 0.15);
  const scissoring = bandMatches(peaks, 1590, 1650, 0).some(p => p.relative >= 0.04 && assigned.get(p.wavenumber)?.includes('nh2_scissor'));
  if (xh.length === 2 && !terminalBands.size && scissoring) {
    add("3300 cm^-1 band shape",
      "Two bands in 3150-3500 cm^-1 (" + xh.map(a => wnText(a.wavenumber)).join(", ") +
      " cm^-1) form the doublet of a primary -NH2 group: the two N-H bonds give a " +
      "symmetric and an antisymmetric stretch (Ning Ch. 5.5.1.1, Ch. 5.4.1.1).", "medium");
  } else if (xh.length >= 2 && !amideNH.size) {
    add('3300 cm^-1 band shape', 'A split X-H contour alone does not establish a primary -NH2 doublet; check the NH2 scissoring band (Mayo Ch. 6 V.E).', 'advisory');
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
    } else if ((shape === "blunt" || shape === "broad") && !terminalBands.has(wn)) {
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
  // "There is a band below 3000" is not the same as "there is an sp3
  // C-H". The four aliphatic stretches are 2960, 2925, 2870 and 2850 and
  // they overlap into one envelope (Ch. 2 Table 2.1), so a weak band at
  // 2869 or 2827 is not evidence of an alkyl group: on benzene those
  // positions carry aromatic overtones, and on a mulled sample they
  // carry the mulling medium. The reading of "both sp2 and sp3 are
  // present" therefore needs a band inside the aliphatic envelope that
  // is above the noise and strong enough to be a C-H stretch rather
  // than a faint overtone. The floor is the one this knowledge base
  // already uses when an sp3 C-H is asked for as corroboration
  // (partner_min_relative 0.10 in the ketone, aldehyde and ester
  // rules); the aliphatic stretches are strong bands there.
  const aliphatic = peaks.filter(p => p.wavenumber >= 2800 && p.wavenumber < 3000 &&
    p.wavenumber >= 2850 && p.wavenumber <= 2985 && p.aboveNoise !== false && p.relative >= 0.10);
  const below = aliphatic.map(p => p.wavenumber);
  const ccSupport = bandMatches(peaks, 1630, 1680, tol).filter(p => resolved.has(p.wavenumber) && !carbonyl.has(p.wavenumber));
  const confirmedUnsat = findings.some(f => ["medium", "high"].includes(f.confidence) &&
    f.classes.some(key => ["aromatic", "alkene", "alkyne"].includes(key)));
  const unsaturated = terminalBands.size || confirmedUnsat || ccSupport.some(p => olefinWitness(p, peaks, tol));
  if (above.length && below.length) {
    add("hybridisation",
      "Bands above 3000 (" + above.join(", ") +
      " cm^-1) and below 3000 (" + below.join(", ") +
      " cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line " +
      "(Ch. 2, Ch. 3 I.A).", unsaturated ? 'high' : 'low');
  }

  for (const [wn, band] of overtones)
    add("overtone check", (ccSupport.length ? 'Band' : 'Possible band assignment') + " at " + wn + " cm^-1: " + band.note, ccSupport.length ? 'high' : 'low');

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
     so carries the configured tolerance.  They must match exactly, or the
     two engines gate the mineral classifier on different bands. */
  function anyIn(lo, hi) { return positions.some(w => w >= lo && w <= hi); }
  function anyNear(lo, hi) { return hasBand(peaks, lo, hi, tol); }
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
  const siloxaneOverlap = [[2935,2985], [1245,1275], [1000,1100], [790,810]].every(window => bandMatches(peaks, ...window, 0).some(p => p.aboveNoise));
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
      const observed = [...new Set(peaks.map(p => roundEven(p.wavenumber)))].sort((a,b) => a-b);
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
      if (siloxaneOverlap) {
        text += ' The fingerprint also overlaps the methylsiloxane deformation, Si-O-Si stretch and rocking pattern; check elemental composition.';
        confidence = 'low';
      }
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
  const olefinBands = bandMatches(peaks, 1630, 1680, tol).filter(p => !carbonyl.has(p.wavenumber) && !amidePartners.has(p.wavenumber));
  const sp2CH = bandMatches(peaks, 3010, 3110, tol).some(p => resolved.has(p.wavenumber));
  const strongOlefin = olefinBands.filter(p => p.relative >= 0.25);
  const weakOlefin = olefinBands.filter(p => p.relative >= 0.03 && p.relative < 0.25);
  const oop = olefinBands.length ? peaks.filter(p => p.relative >= 0.08 && p.aboveNoise !== false) : [];
  const reliableGroup = (bands, group) => readings.some(a => bands.some(p => p.wavenumber === a.wavenumber) &&
    a.candidates.some(c => c.groupId === group && !c.broad));
  if (strongOlefin.length) {
    const strongWag = (
      (reliableGroup(oop, 'oop_vinyl_terminal')
       && (reliableGroup(strongOlefin, 'cc_stretch')
           || (sp2CH && !reliableGroup(strongOlefin, 'nh2_scissor')
               && !reliableGroup(strongOlefin, 'amide_II'))))
      || (sp2CH && strongOlefin.some(p => (olefinPatterns.get(p.wavenumber) || [])
        .some(({rule}) => ['vinyl', 'vinylidene', 'trans'].includes(rule.alkene_pattern)
          || (!ringSupported && rule.alkene_pattern === 'cis'))))
    );
    add("alkene",
      "Possible C=C stretch; the medium-to-strong band at " +
      strongOlefin.map(p => Math.trunc(p.wavenumber)).join(", ") +
      " cm^-1 points to a vinyl, cis or vinylidene olefin (Ch. 3 II.A).",
      strongWag ? 'medium' : 'low');
  } else if (weakOlefin.length) {
    // Reuse the KB's reliable substituent-shifted terminal =CH2 wag.
    const anchors = weakOlefin.filter(p => p.relative >= 0.04 && olefinWitness(p, peaks, tol));
    const shiftedTerminal = reliableGroup(anchors, 'cc_stretch') && reliableGroup(oop, 'oop_vinyl_terminal');
    const paired = shiftedTerminal || (sp2CH && anchors.some(p => (olefinPatterns.get(p.wavenumber) || [])
      .some(({rule}) => ['vinyl', 'vinylidene', 'trans'].includes(rule.alkene_pattern))));
    const ambiguous = weakOlefin.some(p => new Set((olefinPatterns.get(p.wavenumber) || [])
      .map(item => item.rule.alkene_pattern)).size > 1);
    add("alkene",
      "Possible C=C stretch at " + weakOlefin.map(p => Math.trunc(p.wavenumber)).join(", ") +
      " cm^-1. A weak stretch alone does not resolve substitution (Ch. 3 II.A)." +
      (ambiguous ? " " + expectedClasses().alkene.ambiguous_wags : ""), paired ? "medium" : "low");
  }

  if (trace && spectrum === "ir") {
    const confirmed = new Set(findings.filter(f => ["high", "medium"].includes(f.confidence)).flatMap(f => f.classes));
    if (!["amine", "amide", "aromatic", "alcohol", "alkene", "alkyne", "ether"].some(k => confirmed.has(k))) {
      const observed = amineWitnesses(trace, peaks, assigned, opts.phase, localProminence);
      if (observed) {
        const [then, confidence, witnesses] = observed;
        record("amine_type", {then, confidence}, witnesses);
      }
    }
    if (!hasAcidEnvelope && !["ketone", "ester", "aldehyde", "amide", "anhydride", "carboxylic_acid", "aromatic"].some(k => confirmed.has(k))) {
      const rule = KB.trace_patterns.saturated_ketone;
      const matched = ruleMatches(rule, peaks, tol, undefined, undefined, widths, assigned);
      if (matched && [[1000,1300], [1650,1870], [2500,2995], [3150,3700]].every(w => coversTrace(trace.x, ...w)))
        record("carbonyl_type", rule, matched);
    }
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
  if (!Number.isInteger(limit) || limit <= 0) throw new Error("limit must be a positive integer");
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
  const byWavenumber = new Map(assignments.map(a => [a.wavenumber, a]));
  for (const region of (KB.regions ? KB.regions.list : [])) {
    const lo = Math.min(region.lo, region.hi), hi = Math.max(region.lo, region.hi);
    const inRegion = peaks.filter(p => p.wavenumber >= lo && p.wavenumber <= hi && !previous.has(p.wavenumber));
    inRegion.forEach(p => previous.add(p.wavenumber));
    const bands = [];
    for (const p of inRegion) {
      const a = byWavenumber.get(p.wavenumber);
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
function stretchWindow(x, y) {
  let low = Infinity, high = -Infinity, minT = Infinity, maxT = -Infinity, maxY = -Infinity, count = 0;
  for (let index = 0; index < x.length; index++) {
    low = Math.min(low, x[index]); high = Math.max(high, x[index]); maxY = Math.max(maxY, y[index]);
    if (x[index] >= 1630 && x[index] <= 1680) {
      count++; minT = Math.min(minT, y[index]); maxT = Math.max(maxT, y[index]);
    }
  }
  const scale = y.percentT || maxY > 2 ? 100 : 1;
  minT /= scale; maxT /= scale;
  const declared = y.declaredOrientation === 'transmittance';
  const covered = declared && low <= 1630 && high >= 1680 && count >= 3 && minT >= 0;
  const opaque = covered && maxT <= MIN_TRANSMITTANCE;
  return {low, high, count, declared, minT, maxT, opaque, lowFlux: covered && maxT <= .01};
}

function transWagNote(window, state, peaks, assignments, tol) {
  const {low, high, count, declared, minT, maxT, opaque} = window;
  if (window.lowFlux && !opaque) return `Raw transmission in 1630-1680 cm^-1: ${(100*minT).toFixed(2)}%-${(100*maxT).toFixed(2)}%. Low transmitted flux throughout this window limits sensitivity to a weak C=C band; neither detector saturation nor the absorber is established.`;
  if (bandMatches(peaks, 1630, 1680, tol).length) return null;
  const wag = assignments.find(band => band.relative >= 0.08 && band.candidates.some(c => c.groupId === 'oop_trans' && !c.broad));
  let prefix;
  if (wag) prefix = `Trans wag at ${wag.wavenumber} cm^-1; `;
  else if (bandMatches(peaks, 795, 840, 0).some(p => p.aboveNoise)) prefix = 'Band in the 795-840 cm^-1 wag region is not specific; ';
  else if (opaque) prefix = '';
  else return null;
  let text = prefix + 'C=C stretch at 1630-1680 cm^-1 not resolved. ';
  if (!count) return text + 'Window not covered by the samples.';
  if (low > 1630 || high < 1680) return text + 'Only part of the window is covered.';
  if (!declared) return text + 'No cause established.';
  if (/^(?:SOLUTION|AQUEOUS SOLUTION)/i.test(state)) text += `JCAMP STATE: ${state}. `;
  text += `Raw transmission in window: ${(100*minT).toFixed(2)}%-${(100*maxT).toFixed(2)}%. `;
  if (opaque) {
    text += 'Sampled window is at the transmission floor.';
    if (['AQUEOUS SOLUTION', 'SOLUTION IN WATER'].includes(state.trim().toUpperCase()))
      text += ' C=C may be masked by the overlapping water bending absorption.';
    return text;
  }
  return text + 'No cause established.';
}

function clippedTransmittanceSpans(x, y) {
  if (y.declaredOrientation !== 'transmittance' || !y.length) return [];
  let maxY = -Infinity;
  for (let i = 0; i < y.length; i++) maxY = Math.max(maxY, y[i]);
  const scale = y.percentT || maxY > 2 ? 100 : 1;
  if (maxY / scale <= MIN_TRANSMITTANCE) return [];
  const pairs = Array.from({length: x.length}, (_, i) => [x[i], y[i] / scale]).sort((a, b) => a[0] - b[0]);
  const spans = [];
  let start = null, end = null;
  for (const [wn, val] of pairs) {
    if (val >= 0 && val <= MIN_TRANSMITTANCE) {
      if (start === null) start = wn;
      end = wn;
    } else if (start !== null) {
      spans.push([start, end]);
      start = end = null;
    }
  }
  if (start !== null) spans.push([start, end]);
  return spans;
}

function analyzeSpectrum(x, y, spectrum, tol = 6, ramanPeaks, opts = {}) {
  opts = {phase: y.phase, resolution: y.resolution > 0 && y.resolution <= tol ? y.resolution : 0, ...opts};
  spectrum = spectrum || "ir";
  const clippedSpans = (spectrum === "ir" && !y.dispersion && !y.reflectance && (opts.auto_abs ?? true))
    ? clippedTransmittanceSpans(x, y) : [];
  /* the preprocessing switches (Wartewig Ch. 10) apply to the IR spectrum */
  const processed = spectrum === "ir" ? preprocessSpectrum(x, y, opts)
                                      : {x: x, y: y, orientation: detectOrientation(y, x), notes: []};
  const px = processed.x, py = processed.y;
  const fp = findPeaks(px, py, processed.orientation, opts.prominence_percent ?? 0, opts.prominence ?? null);
  const window = spectrum === 'ir' && stretchWindow(x, y);
  if (window.opaque || (window.lowFlux && window.minT === window.maxT)) fp.peaks = fp.peaks.filter(peak => peak.wavenumber < 1630 || peak.wavenumber > 1680);
  /* Ning Ch. 5.5.1.1: frequency, intensity AND band shape must all agree.
     The shape is measured BEFORE the assignment, because the assignment
     reads it: the width is what separates an isocyanate from a nitrile,
     and the two share the 2250 cm^-1 region (Mayo Ch. 4). */
  const widths = {};
  const shapes = {};
  const shapeData = fp.peaks.length ? shapeContext(px,py,fp.orientation) : null;
  for (const p of fp.peaks) {
    shapes[p.wavenumber] = measureShape(px, py, p.wavenumber, fp.orientation, shapeData);
    widths[p.wavenumber] = shapes[p.wavenumber].width;
  }
  const assignments = assignBands(fp.peaks, spectrum, ramanPeaks, tol, opts, widths, shapes);
  for (const a of assignments) a.shape = shapes[a.wavenumber] || measureShape(px, py, a.wavenumber, fp.orientation, shapeData);
  let localProminence = opts.prominence ?? null;
  if (py.length && opts.prominence_percent) {
    let low = Infinity, high = -Infinity;
    for (const value of py) { low = Math.min(low, value); high = Math.max(high, value); }
    localProminence = Math.max(localProminence || 0, (high-low) * opts.prominence_percent / 100);
  }
  const reflectance = spectrum === 'ir' && y.reflectance;
  const findings = reflectance ? [{topic:'measurement type', conclusion:reflectanceNote,
    confidence:'advisory', classes:[], expected:null}] : inferStructure(fp.peaks, assignments, tol, spectrum, opts, widths,
                                  acidEnvelope(px, py, fp.orientation), y.dispersion ? null : shapeData, localProminence);
  const note = spectrum === 'ir' && !reflectance && transWagNote(window, y.state || '', fp.peaks, assignments, tol);
  if (note) findings.push({topic: 'missing C=C stretch', confidence: 'advisory', conclusion: note,
    classes: [], expected: null, window_for: 'alkene'});
  if (spectrum === 'ir' && !reflectance && clippedSpans.length) {
    const clipWn = wn => String(Number(wn.toFixed(2)));
    const shown = clippedSpans.slice(0, 4).map(([lo, hi]) => clipWn(lo) === clipWn(hi) ? clipWn(lo) : `${clipWn(lo)}-${clipWn(hi)}`);
    const extra = clippedSpans.length > 4 ? ` (${clippedSpans.length - 4} more)` : "";
    findings.push({
      topic: 'transmission clipping',
      confidence: 'advisory',
      conclusion: `Zero-transmission clipping at ${shown.join(', ')}${extra} cm^-1 was floored to 5 absorbance units; whole-spectrum relative heights of unclipped bands are compressed.`,
      classes: [],
      expected: null,
    });
  }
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

/* Comparison of processed IR spectra. Pure functions shared by the plot,
   the review table and the CSV export. All axes run from high to low. */
const IRCompare = (() => {
  const median = xs => quantile(xs.slice().sort((a,b) => a-b), .5);

  function trace(result, rawY, normalize = true) {
    const x = result.spectrumX, y = result.spectrumY;
    if (rawY.reflectance || rawY.dispersion || result.orientation !== "absorbance")
      throw new Error("Use absorption spectra for comparison. Enable Auto %T → Absorbance for transmission files. Reflectance and dispersion require separate treatment.");
    let min = Infinity, max = -Infinity;
    const steps = [];
    for (let i = 0; i < x.length; i++) {
      if (i && !(x[i-1] > x[i])) throw new Error("Comparison requires distinct wavenumbers. Check duplicate rows.");
      if (i) steps.push(x[i-1] - x[i]);
      min = Math.min(min, y[i]); max = Math.max(max, y[i]);
    }
    if (!steps.length || !(max > min)) throw new Error("No measurable signal span for comparison.");
    const step = median(steps), gaps = new Set();
    for (let i = 0; i < steps.length; i++) if (steps[i] > 5*step) gaps.add(i);
    const bands = new Map(result.assignments.map(a => [a.wavenumber, a]));
    const peaks = result.peaks.map(p => {
      const a = bands.get(p.wavenumber);
      const evidence = (a?.structureNotes || []).map(n => n.group).filter(Boolean);
      const groups = evidence.length ? evidence :
        (a?.candidates || []).filter(c => !c.broad).map(c => c.groupId);
      const coupled = a?.structureNotes?.find(n => n.coupled)?.coupled;
      return {wn:p.wavenumber, width:a?.shape?.width, groups, coupled, weak:p.aboveNoise === false,
        step:Math.max(steps[p.index-1] || step, steps[p.index] || step)};
    }).sort((a,b) => b.wn-a.wn);
    return {x, y:normalize ? y.map(v => (v-min)/(max-min)) : y, gaps, step, peaks,
      resolution:rawY.resolution > 0 ? rawY.resolution : 0,
      clipped:result.findings.some(f => f.topic === "transmission clipping")};
  }

  // Lower bound on a descending axis. Interpolate only between adjacent samples.
  function sample(t, wn) {
    let i = 0, j = t.x.length;
    while (i < j) {
      const k = (i+j) >> 1;
      if (t.x[k] > wn) i = k+1; else j = k;
    }
    if (t.x[i] === wn) return t.y[i];
    if (!i || i === t.x.length || t.gaps.has(i-1)) return null;
    const w = (wn-t.x[i])/(t.x[i-1]-t.x[i]);
    return t.y[i]*(1-w) + t.y[i-1]*w;
  }

  function difference(a, b) {
    const x = [], y = [], gaps = new Set();
    let i = 0, j = 0, pending = false;
    // Merge both grids, so swapping the pair negates the same difference.
    while (i < a.x.length && j < b.x.length) {
      const wn = Math.max(a.x[i], b.x[j]);
      const u = sample(a, wn), v = sample(b, wn);
      if (u !== null && v !== null) {
        if (pending && x.length) gaps.add(x.length-1);
        x.push(wn); y.push(v-u);
        pending = false;
      } else pending = true;
      if (wn === a.x[i]) { pending ||= a.gaps.has(i); i++; }
      if (wn === b.x[j]) { pending ||= b.gaps.has(j); j++; }
    }
    return {x, y, gaps};
  }

  // Maximum total similarity over ordered, one-to-one pairs. A peak may
  // remain unmatched on either side. A match never realigns the data.
  function pair(a, b, window, floor) {
    const A = a.peaks, B = b.peaks, n = A.length, m = B.length;
    const dp = Array.from({length:n+1}, () => new Float64Array(m+1));
    const cost = A.map(p => B.map(q => {
      const d = Math.abs(p.wn-q.wn);
      if (d > window || sample(b,p.wn) === null || sample(a,q.wn) === null) return 0;
      const shared = p.groups.some(g => q.groups.includes(g));
      const ratio = p.width && q.width ? Math.min(p.width,q.width)/Math.max(p.width,q.width) : 1;
      return 1 - .95*d/window + (shared ? .13 : 0) + .07*ratio;
    }));
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      dp[i][j] = Math.max(dp[i-1][j], dp[i][j-1], dp[i-1][j-1] + cost[i-1][j-1]);
    }
    let i = n, j = m;
    const rows = [];
    while (i || j) {
      if (i && dp[i][j] === dp[i-1][j]) {
        const ref = A[--i];
        rows.push({ref, status:sample(b,ref.wn) === null ? "uncovered" : "ref only"});
      } else if (j && dp[i][j] === dp[i][j-1]) {
        const target = B[--j];
        rows.push({target, status:sample(a,target.wn) === null ? "uncovered" : "target only"});
      } else {
        const ref = A[--i], target = B[--j], score = cost[i][j];
        const delta = target.wn-ref.wn;
        const rival = s => s > 0 && s >= score - .12;
        const ambiguous = cost[i].some((s,k) => k !== j && rival(s)) ||
          cost.some((r,k) => k !== i && rival(r[j]));
        const threshold = Math.max(floor, a.resolution, b.resolution, ref.step, target.step);
        const shared = ref.groups.filter(g => target.groups.includes(g));
        const conflict = !shared.length && ref.groups.length && target.groups.length;
        const status = ambiguous ? "ambiguous" : ref.weak || target.weak ? "weak" :
          (conflict || ref.coupled || target.coupled) && Math.abs(delta) >= threshold ? "check mode" :
          Math.abs(delta) < threshold ? "within limit" : delta < 0 ? "red" : "blue";
        rows.push({ref, target, delta, threshold, status, shared});
      }
    }
    return rows.sort((r,s) => (s.ref || s.target).wn-(r.ref || r.target).wn);
  }

  function mode(row) {
    if (!row.shared) return "";
    const has = (...ids) => ids.some(id => row.shared.includes(id));
    const w = [row.ref.wn, row.target.wn];
    const inRange = (l,h) => w.every(v => v >= l && v <= h);
    if (has("amide_I")) return "Amide I";
    if (has("carbonyl") || inRange(1680,1820)) return "C=O region";
    if (has("oh_stretch","nh_stretch") || inRange(3150,3700)) return "O–H / N–H region";
    if (has("nitrile") || inRange(2210,2260)) return "C≡N region";
    if (has("cc_stretch","arom_ring")) return "C=C / ring";
    if (has("ester_co")) return "Ester C–O";
    if (inRange(2800,3120)) return "C–H region";
    return inRange(400,1500) ? "Fingerprint" : "Unassigned";
  }

  function explain(row, common, coupled) {
    const red = row.status === "red";
    switch (row.status) {
      case "uncovered": return "Outside shared coverage or inside a data gap.";
      case "target only": case "ref only": return "No partner within the matching criteria. Check overlap, signal level and thresholds before inferring a new or lost band.";
      case "ambiguous": return "Competing partners. Resolve overlapping peaks or narrow the search window.";
      case "weak": return "Weak feature. Check a replicate before interpreting the displacement.";
      case "check mode": return (row.ref.coupled || row.target.coupled || "The assignments differ") +
        ". Confirm the same vibration in both samples before interpreting Δ.";
      case "within limit": return "Below the screening threshold. No resolved shift claimed.";
    }
    if (common) return "Several separated bands move together. Check the wavenumber calibration with a standard before assigning a chemical cause.";
    const scale = row.ref.width && row.target.width ? row.target.width/row.ref.width : null;
    switch (row.mode) {
      case "O–H / N–H region":
        return (red ? "For O–H or N–H, stronger hydrogen bonding can lower the stretching force constant." :
          "Weaker hydrogen bonding or a larger free X–H fraction could raise the stretching frequency.") +
          (scale > 1.2 ? " The wider envelope may reflect a distribution of bonding environments." :
           scale && scale < .8 ? " A narrower band may reflect a more uniform environment." : "") +
          (coupled ? " A C=O band shifts in the same direction. Test association by dilution or heating." : " Check water, concentration and temperature.");
      case "Amide I": case "C=O region":
        return (red ? "If C=O, conjugation or H bonding to oxygen can lower effective bond order." :
          "If C=O, less conjugation, weaker H bonding or greater ring strain can raise its frequency.") +
          (coupled ? " A parallel X–H shift supports testing H bonding by dilution." : " Compare chemical class, solvent and coordination.") +
          (row.mode === "Amide I" ? " Check amide coupling and secondary structure where relevant." : "");
      case "C≡N region": return "For a nitrile, local electric fields, coordination or solvation can alter the stretching frequency. Check for overlapping triple bonds.";
      case "C=C / ring": return "Conjugation and substituent effects can change bond order and ring-mode coupling. Check the other ring bands.";
      case "C–H region": return "Check packing, conformation and the relative contributions of CH₂ and CH₃ stretches to the envelope.";
      case "Ester C–O": return "C–O and skeletal vibrations mix. Compare the companion carbonyl and check ester conformation.";
      default: return "Overlapping components or mode coupling may move the apparent maximum. Confirm the mode with another band or a reference spectrum.";
    }
  }
  function compare(a, b, window = 40, floor = 4) {
    if (!(window > 0 && floor >= 0)) throw new Error("Invalid comparison settings.");
    const diff = difference(a,b);
    if (diff.x.length < 2 || diff.gaps.size === diff.x.length-1)
      throw new Error("No continuous shared wavenumber range. Choose another pair.");
    const rows = pair(a,b,window,floor);
    rows.forEach(r => { r.mode = mode(r); });
    const moved = rows.filter(r => ["red","blue"].includes(r.status));
    const mid = moved.length ? median(moved.map(r => r.delta)) : 0;
    const cluster = moved.filter(r => Math.abs(r.delta-mid) <= Math.max(1, r.threshold*.5));
    // Count all pairs, including those without a shared assignment.
    const paired = rows.filter(r => r.ref && r.target).length;
    const offset = cluster.length >= 3 && cluster.length >= .65*paired &&
      Math.abs(cluster[0].ref.wn - cluster.at(-1).ref.wn) >= 500 ? mid : null;
    const carbonyl = r => ["C=O region","Amide I"].includes(r.mode);
    const xh = r => r.mode === "O–H / N–H region";
    for (const r of rows) {
      const coupled = moved.some(s => s.status === r.status && ((xh(s) && carbonyl(r)) || (carbonyl(s) && xh(r))));
      r.note = explain(r, offset !== null && cluster.includes(r), coupled);
    }
    return {diff, rows, paired, offset, moved:moved.length,
      limit:Math.max(floor,a.resolution,b.resolution,a.step,b.step)};
  }
  return {trace, sample, compare, pair, difference};
})();
