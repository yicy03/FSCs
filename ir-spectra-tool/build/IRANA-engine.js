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
  const lines = text.split(/\r?\n/);
  const xs = [], ys = [];
  const jcamp = /\.(dx|jdx|jcm)$/i.test(fileName || "") || /##(XY|TITLE)/i.test(text.slice(0, 4000));
  let inXY = false;
  const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  for (const line of lines) {
    const row = (jcamp ? line.split("$$")[0] : line).trim();
    if (!row) continue;
    if (jcamp && row.startsWith("##")) { inXY = row.slice(2).trimStart().toUpperCase().startsWith("XY"); continue; }
    if (jcamp && !inXY) continue;
    const parts = row.split(/[,;\s]+/);
    const valid = parts.every(token => number.test(token) && Number.isFinite(Number(token)));
    if (jcamp && (!valid || parts.length !== 2)) throw new Error("expected explicit JCAMP X,Y pairs; packed data are not supported");
    if (valid && parts.length >= 2) { xs.push(Number(parts[0])); ys.push(Number(parts[1])); }
  }
  if (!xs.length) throw new Error("no numeric data found in " + (fileName || "the file"));
  /* sort by decreasing wavenumber */
  const idx = xs.map((v, i) => i).sort((a, b) => xs[b] - xs[a]);
  return { x: idx.map(i => xs[i]), y: idx.map(i => ys[i]) };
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

function findPeaks(x, y) {
  const orientation = detectOrientation(y);
  const signal = orientation === "transmittance" ? y.map(v => -v) : y;
  let low = Infinity, high = -Infinity;
  for (const value of signal) { low = Math.min(low, value); high = Math.max(high, value); }
  const span = high - low || 1;
  const noise = y.length < 10 ? 0 : 1.4826 * quantile(steps(signal), 0.5);
  const minHeight = low + Math.max(2.5 * noise, 0.015 * span);
  const minProm = Math.max(2 * noise, 0.02 * span);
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
                prominence: decimalRound(prom, 6)});
  }
  if (peaks.length > 150) { peaks.sort((a,b) => b.intensity-a.intensity); peaks.length = 150; }
  peaks.sort((a,b) => b.wavenumber-a.wavenumber);
  return {peaks, orientation};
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
  const maxY = Math.max(...y);
  const s = scale === undefined ? (maxY > 2 ? 100 : 1) : scale;
  return y.map(v => -Math.log10(Math.max(MIN_TRANSMITTANCE, Math.min(1, v / s))));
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
function ruleMatches(rule, peaks, tol = 8, carbonyl = new Set(), overtones = new Map()) {
  tol = rule.tolerance ?? tol;
  if ((rule.exclude || []).some(w => hasBand(peaks, ...w, tol))) return null;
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
  const chosen = distinctMatches(options.slice(0, windows.length).map(opts => [...opts.keys()]));
  if (chosen === null) return null;
  const matched = chosen.map((wn, index) => [options[index].get(wn)]);
  if (rule.count || rule.strong_fraction) {
    matched[0] = [...options[0].values()];
    if (matched[0].length < (rule.count ?? 1)) return null;
  }
  for (const opts of options.slice(windows.length)) {
    const extra = [...opts.keys()].find(wn => !chosen.includes(wn));
    if (extra !== undefined) { matched.push([opts.get(extra)]); chosen.push(extra); }
  }
  if (rule.weaker_first && matched[0][0].relative >= matched[1][0].relative) return null;
  if (rule.exclude_carbonate && familyOfPeaks(peaks) === "carbonate") return null;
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
    if (allPresent) return null;
  }
  return matched;
}

function irDemotions(peak, tol) {
  const rules = KB.structural_diagnostics.strength_and_shape?.rules || [];
  return Object.fromEntries(rules.filter(rule => rule.demote_ir && ruleMatches(rule, [peak], tol))
    .map(rule => [rule.demote_ir, rule.then]));
}

function inferStructure(peaks, assignments, tol = 8, spectrum = "ir", opts = {}) {
  const findings = [], seen = new Set();
  function add(topic, conclusion, confidence) {
    const key = topic + "||" + conclusion;
    if (!seen.has(key)) { seen.add(key); findings.push({topic, conclusion, confidence}); }
  }
  function record(category, rule, matched) {
    const wns = [...new Set(matched.flat().map(p => p.wavenumber))].sort((a,b) => a-b);
    let conclusion = rule.then;
    if (wns.length > 1) conclusion += "  (bands at " + wns.join(", ") + " cm^-1)";
    else if (!/^(possible|a weak band)/i.test(conclusion)) conclusion = "Possible interpretation: " + conclusion;
    add(category.replace(/_/g, " "), conclusion, wns.length > 1 ? "high" : "low");
    for (const assignment of assignments || []) if (wns.includes(assignment.wavenumber))
      assignment.structureNotes.push({then: conclusion, bands: wns});
  }
  for (const assignment of assignments || []) assignment.structureNotes = [];
  const positions = peaks.map(p => p.wavenumber), overtones = new Map();
  for (const wn of positions) {
    const hit = lookup(wn, "ir", positions, "overtone", opts).find(h => h.group.id === "oop_overtone" && h.supported);
    if (hit) overtones.set(wn, hit.range);
  }
  const carbonylPeaks = peaks.filter(p => spectrum !== "ir" || !irDemotions(p, tol).carbonyl);
  let contour = false;
  const carbonyl = new Set(), amidePartners = new Set();
  for (const category of ["carbonyl_type", "carbonyl_below_1700"]) {
    for (const rule of KB.structural_diagnostics[category]?.rules || []) {
      const matched = ruleMatches(rule, carbonylPeaks, tol, new Set(), overtones);
      if (!matched) continue;
      matched.slice(0, rule.carbonyl_bands || 1).flat().forEach(p => carbonyl.add(p.wavenumber));
      contour ||= rule.contour;
      if (rule.amide_pair) matched[1].forEach(p => amidePartners.add(p.wavenumber));
    }
  }
  let aromatic = null;
  for (const [category, block] of Object.entries(KB.structural_diagnostics)) {
    for (const rule of block.rules) {
      let available = ["nitrogen_oxygen", "carboxylate_nitro", "amine_type"].includes(category)
        ? peaks.filter(p => !amidePartners.has(p.wavenumber)) : peaks;
      if (["carbonyl_type", "carbonyl_below_1700"].includes(category)) available = carbonylPeaks;
      if (spectrum !== "ir" && rule.demote_ir) continue;
      const matched = ruleMatches(rule, available, tol, carbonyl, overtones);
      if (!matched) continue;
      if (category === "aromatic_substitution") {
        if (!hasBand(peaks, 1570, 1610, tol) && !hasBand(peaks, 1490, 1510, tol)) continue;
        const strength = matched[0][0].relative;
        if (!aromatic || strength > aromatic.strength ||
            (strength === aromatic.strength && matched.length > aromatic.matched.length))
          aromatic = {strength, matched, rule};
      } else record(category, rule, matched);
    }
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
      "Two bands in 3200-3500 cm^-1 (" + xh.map(a => Math.trunc(a.wavenumber)).join(", ") +
      " cm^-1) form the doublet of a primary -NH2 group: the two N-H bonds give a " +
      "symmetric and an antisymmetric stretch (Ning Ch. 5.5.1.1, Ch. 5.4.1.1).", "medium");
  } else if (xh.length === 1) {
    const band = xh[0];
    const shape = band.shape ? band.shape.shape : null;
    const width = band.shape ? band.shape.width : null;
    const wn = band.wavenumber;
    if (shape === "sharp" && wn >= 3260 && wn <= 3350) {
      add("3300 cm^-1 band shape",
        "A sharp single band at " + Math.trunc(wn) + " cm^-1 (FWHM " + width +
        " cm^-1) points to a terminal alkyne =C-H stretch, which is sharper than the O-H " +
        "and N-H bands near here; look for the C#C partner near 2100-2260 cm^-1 " +
        "(Ning Ch. 5.5.1.1).", "medium");
    } else if (shape === "blunt" || shape === "broad") {
      add("3300 cm^-1 band shape",
        "A single " + shape + " band at " + Math.trunc(wn) + " cm^-1 (FWHM " + width +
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

  /* the methyl position (Table 2.4) */
  for (const p of bandMatches(peaks, 1355, 1400, 10)) {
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
  function anyIn(lo, hi) { return positions.some(w => w >= lo && w <= hi); }
  const hasChPair = anyIn(1360, 1400) && anyIn(1435, 1480);
  const hasChStretch = peaks.filter(p =>
      p.wavenumber >= 2800 && p.wavenumber <= 3000 && p.relative >= 0.35).length >= 2;
  /* an S-H stretch at 2565 is a characteristic organic band (a thiol or
     thiophenol), so its presence also means the sample is not a mineral */
  const hasSH = anyIn(2540, 2590);
  const isOrganic = hasChPair || hasChStretch || hasSH;

  const fam = isOrganic ? [] : identifyMineral(peaks);
  if (fam.length) {
    const f = fam[0];
    /* A family that HAS a co-occurrence pattern must clear the pattern
       margin. A family with NO pattern (fluoride, chloride, hydroxide) can
       still be reported when its likelihood is strong enough, and the finding
       says so - otherwise three of the nine families, one of them 224
       reference minerals, could never be reported at all. */
    const hasPattern = Boolean(f.patterns && f.patterns.length);
    const reportable = hasPattern
      ? f.pattern_margin >= MINERAL_POLICY.report_margin
      : f.combined >= (MINERAL_POLICY.report_margin_without_pattern ?? 0.9);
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
  if (hasBand(peaks, 1530, 1570) && hasBand(peaks, 1330, 1380) && !amidePartners.size) {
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
    add("alkene",
      "Possible C=C stretch; the weak band at " +
      weakOlefin.map(p => Math.trunc(p.wavenumber)).join(", ") +
      " cm^-1 points to a trans, trisubstituted or tetrasubstituted olefin " +
      "(Ch. 3 II.A).", "medium");
  }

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

/* ---------------------------------------------------------------------
   The full analysis
   --------------------------------------------------------------------- */
function analyzeSpectrum(x, y, spectrum, tol = 6, ramanPeaks, opts = {}) {
  spectrum = spectrum || "ir";
  /* the preprocessing switches (Wartewig Ch. 10) apply to the IR spectrum */
  const processed = spectrum === "ir" ? preprocessSpectrum(x, y, opts)
                                      : {x: x, y: y, orientation: detectOrientation(y), notes: []};
  const px = processed.x, py = processed.y;
  const fp = findPeaks(px, py, spectrum);
  const assignments = assignBands(fp.peaks, spectrum, ramanPeaks, tol, opts);
  /* Ning Ch. 5.5.1.1: the shape is measured BEFORE the structural reasoning,
     because that reasoning reads it (the 3300 cm^-1 discrimination). */
  for (const a of assignments) a.shape = measureShape(px, py, a.wavenumber, fp.orientation);
  const findings = inferStructure(fp.peaks, assignments, tol, spectrum, opts);
  const walkthrough = regionWalkthrough(fp.peaks, assignments);
  return {
    n_peaks: fp.peaks.length,
    ramanNotes: ramanNotes(ramanPeaks || []),
    peaks: fp.peaks,
    assignments: assignments,
    findings: findings,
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
