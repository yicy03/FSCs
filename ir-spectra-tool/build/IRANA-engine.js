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
  let inXY = false, seenTable = false;
  const metadata = {};
  const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  for (const line of lines) {
    const row = (jcamp ? line.split("$$")[0] : line).trim();
    if (!row) continue;
    if (jcamp && row.startsWith("##")) {
      const [key, value = ""] = row.slice(2).toUpperCase().split("=").map(s => s.trim());
      inXY = key === "XYDATA" || key === "XYPOINTS";
      if (inXY && seenTable) throw new Error("expected one sampled spectrum per file");
      seenTable ||= inXY;
      if (["XFACTOR", "YFACTOR", "XUNITS", "YUNITS"].includes(key)) metadata[key] = value;
      continue;
    }
    if (jcamp && !inXY) continue;
    const parts = row.split(/[,;\s]+/);
    const valid = parts.every(token => number.test(token) && Number.isFinite(Number(token)));
    if (jcamp && (!valid || parts.length !== 2)) throw new Error("expected explicit JCAMP X,Y pairs; packed data are not supported");
    if (valid && parts.length >= 2) { xs.push(Number(parts[0])); ys.push(Number(parts[1])); }
  }
  if (!xs.length) throw new Error("no numeric data found in " + (fileName || "the file"));
  function factor(key) {
    const value = Number(metadata[key] ?? 1);
    if (!Number.isFinite(value) || value <= 0) throw new Error("invalid JCAMP " + key);
    return value;
  }
  const xf = factor("XFACTOR"), yf = factor("YFACTOR"), units = metadata.XUNITS ?? "1/CM";
  const wavelengths = { MICROMETERS: 1e4, MICROMETRES: 1e4, MICRONS: 1e4, UM: 1e4, "ΜM": 1e4,
                        NANOMETERS: 1e7, NANOMETRES: 1e7, NM: 1e7 };
  if (!(units in wavelengths) && !["1/CM","CM-1","CM^-1","CM⁻¹","WAVENUMBERS"].includes(units))
    throw new Error("unsupported JCAMP XUNITS: " + units);
  for (let i = 0; i < xs.length; i++) {
    xs[i] *= xf;
    ys[i] *= yf;
    if (units in wavelengths) {
      if (xs[i] <= 0) throw new Error("wavelength must be positive");
      xs[i] = wavelengths[units] / xs[i];
    }
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) throw new Error("non-finite calibrated JCAMP data");
  }
  const ordinate = metadata.YUNITS ?? "";
  let orientation = null;
  if (["TRANSMITTANCE", "%TRANSMITTANCE", "PERCENT TRANSMITTANCE", "%T"].includes(ordinate))
    orientation = "transmittance";
  else if (["ABSORBANCE", "OPTICAL DENSITY"].includes(ordinate)) orientation = "absorbance";
  else if (!["", "A.U.", "ARBITRARY UNITS", "INTENSITY", "RELATIVE INTENSITY", "COUNTS", "RAMAN INTENSITY"].includes(ordinate))
    throw new Error("unsupported JCAMP YUNITS: " + ordinate);
  const idx = xs.map((v, i) => i).sort((a, b) => xs[b] - xs[a]);
  return { x: idx.map(i => xs[i]), y: idx.map(i => ys[i]), orientation, wavelengthAxis: units in wavelengths };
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

function findPeaks(x, y, orientation = detectOrientation(y)) {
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
                relative: decimalRound(((signal[index]-low)/span), 4), index, ordinate: y[index],
                prominence: decimalRound(prom, 6)});
  }
  if (peaks.length > 150) { peaks.sort((a,b) => b.intensity-a.intensity); peaks.length = 150; }
  peaks.sort((a,b) => b.wavenumber-a.wavenumber);
  return {peaks, orientation};
}

function measureShape(x, y, wavenumber, orientation = detectOrientation(y), prominence) {
  const unknown = {width: null, asymmetry: null, shape: "unknown"};
  if (x.length < 10) return unknown;
  const index = x.reduce((best, value, pos) =>
    Math.abs(value - wavenumber) < Math.abs(x[best] - wavenumber) ? pos : best, 0);
  const sign = orientation === "transmittance" ? -1 : 1;
  const peak = sign * y[index];
  if (prominence === undefined) {
    const bases = [-1, 1].map(direction => {
      let base = peak;
      for (let pos = index + direction; pos >= 0 && pos < y.length && sign*y[pos] <= peak; pos += direction)
        base = Math.min(base, sign*y[pos]);
      return base;
    });
    prominence = peak - Math.max(...bases);
  }
  if (prominence <= 0) return unknown;
  const half = peak - prominence/2, edges = [];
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
function ruleMatches(rule, peaks, tol = 8, carbonyl = new Set(), overtones = new Map(), coverage) {
  tol = rule.tolerance ?? tol;
  const absenceWindows = [...(rule.exclude || [])];
  if (rule.no_olefin_oop) absenceWindows.push([885,895], [905,915], [960,970], [985,995]);
  if ("nh_count" in rule) absenceWindows.push([3200,3500]);
  if (coverage && absenceWindows.some(w => Math.min(...w)-tol < coverage[0] || Math.max(...w)+tol > coverage[1])) return null;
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
    let floor = rule.min_relative ?? 0;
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
  return matched;
}

function irDemotions(peak, tol) {
  const rules = KB.structural_diagnostics.strength_and_shape?.rules || [];
  return Object.fromEntries(rules.filter(rule => rule.demote_ir && ruleMatches(rule, [peak], tol))
    .map(rule => [rule.demote_ir, rule.then]));
}

function inferStructure(peaks, assignments, tol = 8, spectrum = "ir", coverage) {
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
    add(category.replace(/_/g, " "), conclusion, wns.length > 1 ? (rule.confidence || "high") : "low");
    for (const assignment of assignments || []) if (wns.includes(assignment.wavenumber))
      assignment.structureNotes.push({then: conclusion, bands: wns});
  }
  for (const assignment of assignments || []) assignment.structureNotes = [];
  const positions = peaks.map(p => p.wavenumber), overtones = new Map();
  for (const wn of positions) {
    const hit = lookup(wn, "ir", positions, "overtone").find(h => h.group.id === "oop_overtone" && h.supported);
    if (hit) overtones.set(wn, hit.range);
  }
  const carbonylPeaks = peaks.filter(p => spectrum !== "ir" || !irDemotions(p, tol).carbonyl);
  let contour = false;
  const carbonyl = new Set(), amidePartners = new Set();
  for (const category of ["carbonyl_type", "carbonyl_below_1700"]) {
    for (const rule of KB.structural_diagnostics[category]?.rules || []) {
      const matched = ruleMatches(rule, carbonylPeaks, tol, new Set(), overtones, coverage);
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
      if ((rule.spectrum && spectrum !== rule.spectrum) || (spectrum !== "ir" && rule.demote_ir)) continue;
      const matched = ruleMatches(rule, available, tol, carbonyl, overtones, coverage);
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
  const terminalTriple = positions.some(wn => lookup(wn, "ir", [], "C#C").some(
    hit => hit.group.id === "cc_triple" && hit.range.terminal));
  const above = positions.filter(wn => wn > 3000 && (wn <= 3100 || (terminalTriple &&
    lookup(wn, "ir", [], "C-H stretch").some(hit => hit.group.id === "ch_sp"))));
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
      "The pair near 1650 and 1550 cm^-1 fits the Amide I and II bands of a trans secondary " +
      "amide. Check the N-H stretch and the sample phase (Mayo Ch. 8 I.D.2c).", "medium");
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
  if (fam.length && fam[0].pattern_margin >= MINERAL_POLICY.report_margin) {
    const f = fam[0];
    const bands = f.hits.slice(0, 6).map(h => h.wn).join(", ");
    add("mineral family",
      "The band set at " + bands + " cm^-1 matches the " + f.name +
      " signature (log-likelihood " + (f.llr >= 0 ? "+" : "") + decimalRound(f.llr, 2).toFixed(2) +
      ", " + f.n_hits + " of the family's characteristic bands present). " +
      "A mineral anion is identified by a SET of fingerprint-region bands, " +
      "never by a single band: the carbonate nu3 near 1410 cm^-1, for instance, " +
      "occurs in 42 % of carbonates but 60 % of all other minerals " +
      "(Chukanov et al., 'IR Spectra of Minerals and Related Compounds').",
      f.combined >= 0.8 ? "high" : "medium");
  }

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
function regionWalkthrough(peaks, assignments, coverage) {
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
    if (coverage) {
      if (coverage[1] < lo || coverage[0] > hi) summary = "outside the measured range";
      else if (coverage[0] > lo || coverage[1] < hi) summary += " (partial coverage)";
    }
    out.push({ region: hi + "-" + lo + " cm^-1", name: region.name,
               content: region.content, read: region.read, bands: bands, summary: summary });
  }
  return out;
}

/* ---------------------------------------------------------------------
   The full analysis
   --------------------------------------------------------------------- */
function analyzeSpectrum(x, y, spectrum, tol = 6, ramanPeaks, orientation) {
  spectrum = spectrum || "ir";
  const fp = findPeaks(x, y, orientation || (spectrum === "raman" ? "absorbance" : detectOrientation(y)));
  const shapes = new Map(fp.peaks.map(p => [p.wavenumber, measureShape(x, y, p.wavenumber, fp.orientation, p.prominence)]));
  const coverage = [Infinity, -Infinity];
  for (const wn of x) {
    coverage[0] = Math.min(coverage[0], wn);
    coverage[1] = Math.max(coverage[1], wn);
  }
  const assignments = assignBands(fp.peaks, spectrum, ramanPeaks, tol, shapes);
  const findings = inferStructure(fp.peaks, assignments, tol, spectrum, coverage);
  const walkthrough = regionWalkthrough(fp.peaks, assignments, coverage);
  return {
    n_peaks: fp.peaks.length,
    ramanNotes: ramanNotes(ramanPeaks || []),
    peaks: fp.peaks,
    assignments: assignments,
    findings: findings,
    walkthrough: walkthrough,
    orientation: fp.orientation,
    spectrumX: x,
    spectrumY: y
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
