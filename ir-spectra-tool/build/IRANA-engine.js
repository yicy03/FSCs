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
  let jcamp = false, mode = null;
  for (let line of lines) {
    const s = line.trim();
    if (!s) continue;
    if (s.startsWith("##")) {
      const head = s.slice(2).trim().toUpperCase();
      if (head.startsWith("XYDATA") || head.startsWith("XY")) { mode = "xy"; jcamp = true; }
      else if (head.startsWith("Y(") || head.startsWith("Y ")) { mode = "y"; jcamp = true; }
      continue;
    }
    if (s.startsWith("$$")) break;
    if (mode === "xy" || mode === "y") {
      const m = s.match(/^\s*([0-9.eE+-]+)\s*,\s*([0-9.eE+-]+)\s*$/);
      if (m) {
        if (mode === "xy") { xs.push(parseFloat(m[1])); ys.push(parseFloat(m[2])); }
        else ys.push(parseFloat(m[1]));
      }
      continue;
    }
    if (jcamp) continue;
    /* a two-column text line */
    const parts = s.split(/[,;\s]+/).filter(p => p.length);
    if (parts.length < 2) continue;
    const a = parseFloat(parts[0]), b = parseFloat(parts[1]);
    if (!isNaN(a) && !isNaN(b)) { xs.push(a); ys.push(b); }
  }
  if (!xs.length && ys.length) {
    for (let i = 0; i < ys.length; i++) xs.push(ys.length - i);
  }
  if (!xs.length) throw new Error("no numeric data found in " + (fileName || "the file"));
  /* sort by decreasing wavenumber */
  const idx = xs.map((v, i) => i).sort((a, b) => xs[b] - xs[a]);
  return { x: idx.map(i => xs[i]), y: idx.map(i => ys[i]) };
}

/* ---------------------------------------------------------------------
   Orientation: absorbance bands point up, %T bands point down
   --------------------------------------------------------------------- */
function detectOrientation(y) {
  if (y.length < 10) return "absorbance";
  const sorted = y.slice().sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.05)];
  const hi = sorted[Math.floor(sorted.length * 0.95)];
  if (hi <= lo) return "absorbance";
  const mid = lo + 0.5 * (hi - lo);
  let above = 0, below = 0;
  for (const v of y) { if (v > mid) above++; else below++; }
  return above <= below ? "absorbance" : "transmittance";
}

/* ---------------------------------------------------------------------
   Peak finding
   --------------------------------------------------------------------- */
function estimateNoise(y) {
  if (y.length < 10) return 0;
  const d = [];
  for (let i = 1; i < y.length; i++) d.push(Math.abs(y[i] - y[i - 1]));
  d.sort((a, b) => a - b);
  const mad = d[Math.floor(d.length / 2)];
  return mad > 0 ? mad * 1.4826 : 0;
}

/* A local maximum, with the prominence measured against the deeper of the
   two surrounding minima. This is a small, dependency-free stand-in for
   scipy.signal.find_peaks. */
function findPeakIndices(y, minHeight, minProminence, minDistance) {
  const n = y.length;
  const cand = [];
  for (let i = 1; i < n - 1; i++) {
    if (y[i] < minHeight) continue;
    if (!(y[i] >= y[i - 1] && y[i] > y[i + 1])) continue;
    /* walk left and right to the local minima */
    let l = i; while (l > 0 && y[l] > y[l - 1]) l--;
    let r = i; while (r < n - 1 && y[r] > y[r + 1]) r++;
    const base = Math.min(y[l], y[r]);
    const prom = y[i] - base;
    if (prom < minProminence) continue;
    cand.push({ i: i, prom: prom });
  }
  cand.sort((a, b) => b.prom - a.prom);
  const chosen = [];
  for (const c of cand) {
    if (chosen.every(k => Math.abs(k.i - c.i) >= minDistance)) chosen.push(c);
  }
  return chosen.sort((a, b) => a.i - b.i).map(c => c.i);
}

function findPeaks(x, y, spectrum) {
  spectrum = spectrum || "ir";
  const orientation = detectOrientation(y);
  const yp = orientation === "transmittance" ? y.map(v => -v) : y.slice();
  let lo = Infinity, hi = -Infinity;
  for (const v of yp) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = (hi - lo) || 1;
  const noise = estimateNoise(yp);
  const minHeight = Math.max(2.5 * noise, 0.015 * span);
  const minProm = Math.max(2.0 * noise, 0.02 * span);
  let step = 1;
  for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
  const minDist = Math.max(1, Math.round(3 / step));

  let idx = findPeakIndices(yp, minHeight, minProm, minDist);
  if (!idx.length) {
    /* fall back to the strongest local features */
    idx = findPeakIndices(yp, -Infinity, 0, minDist);
  }
  const out = [];
  for (const i of idx) {
    out.push({
      wavenumber: x[i],
      intensity: yp[i],
      relative: (yp[i] - lo) / span,
      index: i
    });
  }
  out.sort((a, b) => b.wavenumber - a.wavenumber);
  return { peaks: out, orientation: orientation };
}

/* ---------------------------------------------------------------------
   Band shape: Ning Ch. 5.5.1.1 - an alkyne gives a sharp band, an
   alcohol a blunt one, a primary amine a blunt and branched one.
   --------------------------------------------------------------------- */
function measureShape(x, y, wavenumber) {
  if (x.length < 10) return { width: null, asymmetry: null, shape: "unknown" };
  const idx = x.reduce((best, v, i) =>
    Math.abs(v - wavenumber) < Math.abs(x[best] - wavenumber) ? i : best, 0);
  const span = Math.max(10, Math.round(12 * Math.abs(x[1] - x[0])));
  const a = Math.max(0, idx - span), b = Math.min(x.length - 1, idx + span);
  const segY = y.slice(a, b + 1), segX = x.slice(a, b + 1);
  if (segY.length < 5) return { width: null, asymmetry: null, shape: "unknown" };
  const sorted = segY.slice().sort((p, q) => p - q);
  const base = sorted[Math.floor(sorted.length * 0.1)];
  const peak = Math.max.apply(null, segY);
  if (peak - base <= 0) return { width: null, asymmetry: null, shape: "unknown" };
  const half = base + 0.5 * (peak - base);
  let left = null, right = null;
  for (let k = 0; k < segY.length; k++) {
    if (segY[k] >= half) { if (left === null) left = segX[k]; right = segX[k]; }
  }
  if (left === null) return { width: null, asymmetry: null, shape: "unknown" };
  const width = Math.abs(right - left);
  const centre = x[idx];
  const asym = width ? ((centre - left) - (right - centre)) / width : 0;
  const shape = width < 22 ? "sharp" : (width < 55 ? "blunt" : "broad");
  return { width: width, asymmetry: asym, shape: shape };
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
function ruleMatches(rule, peaks, tol) {
  tol = tol === undefined ? 8 : tol;
  const rtol = rule.tolerance !== undefined ? rule.tolerance : tol;
  const matched = [];
  if (rule.bands) {
    if (rule.count !== undefined) {
      /* N distinct bands must fall inside the one window */
      const w = rule.bands[0];
      const lo = Math.min(w[0], w[1]), hi = Math.max(w[0], w[1]);
      const hits = bandMatches(peaks, lo, hi, rtol);
      if (hits.length < rule.count) return null;
      matched.push(hits);
    } else if (rule.strong_fraction !== undefined) {
      /* most of the window's peaks must be strong (a whole region of strong
         absorption, e.g. the C-F bands of Ning Ex. 5.3) */
      const w = rule.bands[0];
      const lo = Math.min(w[0], w[1]), hi = Math.max(w[0], w[1]);
      const hits = bandMatches(peaks, lo, hi, rtol);
      if (!hits.length) return null;
      const floor = rule.min_relative !== undefined ? rule.min_relative : 0.6;
      const strong = hits.filter(b => b.relative >= floor);
      if (strong.length / hits.length < rule.strong_fraction) return null;
      matched.push(hits);
    } else if (rule.max_relative !== undefined) {
      /* the band must exist AND be no stronger than the limit */
      const w = rule.bands[0];
      const lo = Math.min(w[0], w[1]), hi = Math.max(w[0], w[1]);
      const hits = bandMatches(peaks, lo, hi, rtol)
        .filter(b => b.relative <= rule.max_relative);
      if (!hits.length) return null;
      matched.push(hits);
    } else {
      for (const w of rule.bands) {
        const hits = bandMatches(peaks, w[0], w[1], rtol);
        if (!hits.length) return null;
        matched.push(hits);
      }
    }
    /* a "support" window is corroborating evidence: with bands present it must
       be there too, unless the rule marks it optional */
    if (rule.support && !rule.support_optional) {
      for (const w of rule.support) {
        const hits = bandMatches(peaks, w[0], w[1], rtol);
        if (!hits.length) return null;
        matched.push(hits);
      }
    }
  }
  if (rule.strong_band) {
    let best = null;
    for (const w of rule.strong_band) {
      const hits = bandMatches(peaks, w[0], w[1], rtol);
      if (hits.length) {
        const h = hits.reduce((m, p) => p.relative > m.relative ? p : m, hits[0]);
        if (!best || h.relative > best.relative) best = h;
      }
    }
    if (!best) return null;
    matched.push([best]);
    if (rule.support) {
      for (const w of rule.support) {
        const hits = bandMatches(peaks, w[0], w[1], rtol);
        if (hits.length) matched.push(hits);
      }
    }
    if (rule.min_relative !== undefined && best.relative < rule.min_relative)
      return null;
    return matched;
  }
  if (rule.exclude) {
    for (const w of rule.exclude)
      if (bandMatches(peaks, w[0], w[1], rtol).length) return null;
  }
  if (rule.min_relative !== undefined) {
    for (const g of matched)
      if (!g.some(b => b.relative >= rule.min_relative)) return null;
  }
  if (rule.dominant) {
    /* the matched band must be the strongest one in its own window */
    for (let i = 0; i < matched.length; i++) {
      const w = rule.bands[i];
      const lo = Math.min(w[0], w[1]), hi = Math.max(w[0], w[1]);
      const inWin = bandMatches(peaks, lo, hi, rtol);
      if (!inWin.length) continue;
      const best = inWin.reduce((m, p) => p.relative > m.relative ? p : m, inWin[0]);
      const mine = matched[i].reduce((m, p) => p.relative > m.relative ? p : m, matched[i][0]);
      if (best.relative > mine.relative) return null;
    }
  }
  if (rule.exclude_carbonate) {
    if (familyOfPeaks(peaks) === "carbonate") return null;
  }
  if (rule.no_carbonyl) {
    for (const cat of ["carbonyl_type", "carbonyl_below_1700"]) {
      const blk = KB.structural_diagnostics[cat];
      if (!blk) continue;
      for (const r of blk.rules)
        if (ruleMatches(r, peaks, tol)) return null;
    }
  }
  if (rule.no_overtone) {
    /* the band is the harmonic of a strong olefin out-of-plane bend, so it is
       an OVERTONE and not a carbonyl (Ch. 3 III.B) */
    for (const base of [910, 890]) {
      if (!bandMatches(peaks, base - 12, base + 12, rtol).length) continue;
      if (bandMatches(peaks, 2 * base - 45, 2 * base + 45, rtol).length)
        return null;
    }
  }
  if (rule.no_olefin_oop) {
    for (const w of [[885, 895], [905, 915], [960, 970], [985, 995]])
      if (bandMatches(peaks, w[0], w[1], rtol).length) return null;
  }
  if (rule.require_c_c) {
    if (!bandMatches(peaks, 1630, 1680, rtol).length) return null;
  }
  if (rule.single_nh) {
    if (bandMatches(peaks, 3200, 3500, rtol).length !== 1) return null;
  }
  return matched;
}

function inferStructure(peaks, assignments) {
  const findings = [];
  const seen = new Set();
  const add = (topic, conclusion, confidence) => {
    const key = topic + "||" + conclusion;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ topic: topic, conclusion: conclusion, confidence: confidence });
  };
  const tol = 8;

  /* the structured rules from the books */
  /* A confirmed amide suppresses the nitro and carboxylate readings: the book
     says a 1550 band is shared by three groups and that "there is no chance of
     confusing the secondary amide with either carboxylate or nitro groups"
     because each has a second characteristic band (Ch. 8 I.D.2b). */
  const amideConfirmed = (KB.structural_diagnostics.carbonyl_type.rules || [])
    .some(r => /amide/i.test(r.then || "") && ruleMatches(r, peaks, tol));

  for (const cat of Object.keys(KB.structural_diagnostics)) {
    const blk = KB.structural_diagnostics[cat];
    if (cat === "aromatic_substitution") continue;   /* handled below */
    if (amideConfirmed &&
        (cat === "nitrogen_oxygen" || cat === "carboxylate_nitro")) continue;
    for (const rule of (blk.rules || [])) {
      const m = ruleMatches(rule, peaks, tol);
      if (!m) continue;
      const wns = [];
      for (const g of m) for (const b of g) wns.push(b.wavenumber);
      wns.sort((a, b) => a - b);
      let conclusion = rule.then;
      if (wns.length > 1)
        conclusion += "  (bands at " + wns.map(w => Math.round(w)).join(", ") + " cm^-1)";
      add(cat.replace(/_/g, " "), conclusion, wns.length > 1 ? "high" : "medium");
    }
  }

  /* the aromatic procedure yields ONE pattern (Ch. 5 p.125) */
  let aromBest = null;
  for (const rule of (KB.structural_diagnostics.aromatic_substitution.rules || [])) {
    const m = ruleMatches(rule, peaks, tol);
    if (!m) continue;
    const primary = m[0].reduce((a, b) => b.relative > a.relative ? b : a, m[0][0]);
    const score = [primary.relative, m.length];
    if (!aromBest || score[0] > aromBest.score[0] ||
        (score[0] === aromBest.score[0] && score[1] > aromBest.score[1]))
      aromBest = { score: score, rule: rule, matched: m };
  }
  if (aromBest) {
    const wns = [];
    for (const g of aromBest.matched) for (const b of g) wns.push(b.wavenumber);
    wns.sort((a, b) => a - b);
    let conclusion = aromBest.rule.then;
    if (wns.length > 1)
      conclusion += "  (bands at " + wns.map(w => Math.round(w)).join(", ") + " cm^-1)";
    add("aromatic substitution", conclusion, "high");
  }

  /* the 3000 cm^-1 divide */
  const above = bandMatches(peaks, 3001, 3100).map(p => p.wavenumber);
  const below = bandMatches(peaks, 2800, 2999).map(p => p.wavenumber);
  if (above.length && below.length) {
    add("hybridisation",
      "Bands above 3000 (" + above.map(Math.round).join(", ") +
      " cm^-1) and below 3000 (" + below.map(Math.round).join(", ") +
      " cm^-1) show both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line " +
      "(Ch. 2, Ch. 3 I.A).", "high");
  }

  /* the vinyl / vinylidene overtone confirmation (Ch. 3 III.B) */
  for (const pair of [[910, "=CH2 wag of a vinyl", 1820],
                      [890, "=CH2 wag of a vinylidene", 1780]]) {
    if (hasBand(peaks, pair[0] - 8, pair[0] + 8)) {
      const over = bandMatches(peaks, pair[2] - 25, pair[2] + 25);
      if (over.length) {
        add("overtone check",
          "The band near " + Math.round(over[0].wavenumber) +
          " cm^-1 confirms the " + pair[1] + " at " + pair[0] +
          " cm^-1 (2 x " + pair[0] + " = " + pair[2] +
          "); the overtone appears at or slightly above the calculated value, " +
          "which the book calls negative anharmonicity and uses as confirmation " +
          "(Ch. 3 III.B).", "high");
      }
    }
  }

  /* a lone band above 1800: an anhydride or an acid halide */
  if (hasBand(peaks, 1800, 1860) && !hasBand(peaks, 1770, 1835)) {
    if (hasBand(peaks, 1000, 1150)) {
      add("carbonyl",
        "A C=O band at 1810-1855 cm^-1 with a C-O band near 1050-1100: an " +
        "anhydride, whose two carbonyls are coupled into a doublet " +
        "(Ch. 7 III.D).", "medium");
    } else {
      add("carbonyl",
        "A single C=O above 1800 cm^-1: an acid halide (Table 7.7). Check " +
        "that it is not the overtone of a strong out-of-plane band near 900 " +
        "(2 x 910 = 1820).", "low");
    }
  }

  /* the methyl position (Table 2.4) */
  for (const p of bandMatches(peaks, 1355, 1400, 10)) {
    const hits = methylHeteroatom(p.wavenumber, 10);
    if (hits.length) {
      add("methyl position",
        "The CH3 symmetric (umbrella) deformation at " + Math.round(p.wavenumber) +
        " cm^-1 is consistent with a methyl on " +
        hits.map(h => h[0] + " (CH3-X near " + h[1] + ")").join(", ") +
        " (Table 2.4).", "medium");
    }
  }

  /* the secondary-amide contour (Ch. 8 I.D.2c) */
  if (hasBand(peaks, 1640, 1660) && hasBand(peaks, 1530, 1570)) {
    add("secondary amide",
      "The Amide I / Amide II contour near 1650 and 1550 cm^-1 is unique to " +
      "secondary amides and should be committed to memory (Ch. 8 I.D.2c). Note " +
      "that 1550 cm^-1 occurs only for trans secondary amides; lactams never " +
      "show it (Ch. 8 I.D.2c).", "high");
  }

  /* the 1550 cm^-1 three-way discrimination (Ch. 8 I.D.2b).
     Only worth stating when the partner band is actually near 1350-1360
     and the amide reading has not already settled the question. */
  if (hasBand(peaks, 1530, 1570) && hasBand(peaks, 1330, 1380) && !amideConfirmed) {
    add("1550 cm^-1 discrimination",
      "A band near 1550 with a second band near 1360 is a carboxylate ion; with " +
      "a second band near 1350 it is a nitro group; the secondary amide needs " +
      "Amide I near 1650 (Ch. 8 I.D.2b).", "medium");
  }

  /* the alkene substitution class (Ch. 3 II.A).
     A C=C conclusion requires that the 1630-1680 band is NOT better explained
     as a carbonyl: Ning Ex. 5.1 reads a 1649 band as an amide carbonyl, and
     Mayo Ch. 8 puts the amide C=O at 1650. */
  const carbonylWindows = [[1690, 1700], [1650, 1665], [1640, 1660],
                            [1755, 1735], [1725, 1700], [1700, 1675]];
  let carbonylEstablished = false;
  for (const cat of ["carbonyl_type", "carbonyl_below_1700"]) {
    const blk = KB.structural_diagnostics[cat];
    if (!blk) continue;
    for (const r of blk.rules)
      if (ruleMatches(r, peaks, tol)) { carbonylEstablished = true; break; }
    if (carbonylEstablished) break;
  }
  const olefinBands = bandMatches(peaks, 1630, 1680).filter(p =>
    !(carbonylEstablished && carbonylWindows.some(w =>
      p.wavenumber >= w[0] && p.wavenumber <= w[1])));
  const strongOlefin = olefinBands.filter(p => p.relative >= 0.25);
  const weakOlefin = olefinBands.filter(p => p.relative < 0.25);
  if (strongOlefin.length) {
    add("alkene",
      "C=C present; the medium-to-strong band at " +
      strongOlefin.map(p => Math.round(p.wavenumber)).join(", ") +
      " cm^-1 points to a vinyl, cis or vinylidene olefin (Ch. 3 II.A).", "high");
  } else if (weakOlefin.length) {
    add("alkene",
      "C=C present; the weak band at " +
      weakOlefin.map(p => Math.round(p.wavenumber)).join(", ") +
      " cm^-1 points to a trans, trisubstituted or tetrasubstituted olefin " +
      "(Ch. 3 II.A).", "medium");
  }

  /* the mineral family -- but only for an inorganic sample.
     The reliable discriminator is the CH bending PAIR: an organic compound
     shows the methyl umbrella near 1375 together with the CH2/CH3 deformation
     near 1450-1465. Only 4 % of the 965 reference mineral spectra have that
     pair, while every organic compound does. */
  const wns = peaks.map(p => p.wavenumber);
  function anyIn(lo, hi) { return wns.some(w => w >= lo && w <= hi); }
  const hasChPair = (anyIn(1370, 1390) && anyIn(1445, 1475)) ||
                     (anyIn(1360, 1400) && anyIn(1435, 1480));
  const hasChStretch = peaks.filter(p =>
      p.wavenumber >= 2800 && p.wavenumber <= 3000 && p.relative >= 0.35).length >= 2;
  /* an S-H stretch at 2565 is a characteristic organic band (a thiol or
     thiophenol), so its presence also means the sample is not a mineral */
  const hasSH = anyIn(2540, 2590);
  const isOrganic = hasChPair || hasChStretch || hasSH;

  const fam = isOrganic ? [] : identifyMineral(peaks);
  if (fam.length) {
    const f = fam[0];
    const bands = f.hits.slice(0, 6).map(h => h.wn).join(", ");
    add("mineral family",
      "The band set at " + bands + " cm^-1 matches the " + f.name +
      " signature (log-likelihood " + (f.llr >= 0 ? "+" : "") + f.llr.toFixed(2) +
      ", " + f.hits.length + " of the family's characteristic bands present). " +
      "A mineral anion is identified by a SET of fingerprint-region bands, " +
      "never by a single band: the carbonate nu3 near 1410 cm^-1, for instance, " +
      "occurs in 42 % of carbonates but 60 % of all other minerals " +
      "(Chukanov et al.).",
      f.combined >= 0.8 ? "high" : "medium");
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
function scoreMineralFamily(peaks, family, tol) {
  tol = tol === undefined ? 12 : tol;
  const spec = MINERAL_CLASSIFIER[family];
  if (!spec) return null;
  const hits = [];
  let sum = 0;
  for (const w of Object.keys(spec.log_likelihood_ratio)) {
    const v = spec.log_likelihood_ratio[w];
    if (!peaks.some(p => Math.abs(p.wavenumber - parseFloat(w)) <= tol)) continue;
    sum += v;
    hits.push({ wn: parseFloat(w), llr: v });
  }
  if (!hits.length) return { family: family, name: spec.name, hits: hits, llr: 0, n_hits: 0 };
  hits.sort((a, b) => b.llr - a.llr);
  const best = Math.max.apply(null, hits.map(h => h.llr));
  const llr = sum;
  /* a family with a matching band-set pattern outranks one without */
  const pats = MINERAL_PATTERNS[family];
  let margin = 0;
  if (pats) {
    for (const pat of pats.patterns) {
      const ok = pat.windows.every(w =>
        peaks.some(p => p.wavenumber >= w[0] && p.wavenumber <= w[1]));
      if (ok) margin = Math.max(margin, pat.margin);
    }
  }
  const combined = margin * 2 + llr / Math.max(1, hits.length);
  return { family: family, name: spec.name, hits: hits, llr: llr,
           n_hits: hits.length, pattern_margin: margin, combined: combined };
}

function identifyMineral(peaks, tol) {
  const out = [];
  for (const family of Object.keys(MINERAL_CLASSIFIER)) {
    const s = scoreMineralFamily(peaks, family, tol);
    if (!s) continue;
    if (s.n_hits >= 2 && s.llr >= 1.5) out.push(s);
  }
  out.sort((a, b) => (b.combined - a.combined) || (b.llr - a.llr));
  return out.slice(0, 4);
}

function familyOfPeaks(peaks, tol) {
  const r = identifyMineral(peaks, tol);
  return r.length ? r[0].family : null;
}

/* ---------------------------------------------------------------------
   The region walkthrough (Ning Ch. 5.5.2)
   --------------------------------------------------------------------- */
function regionWalkthrough(peaks, assignments) {
  const out = [];
  for (const region of (KB.regions ? KB.regions.list : [])) {
    const lo = Math.min(region.lo, region.hi), hi = Math.max(region.lo, region.hi);
    const inRegion = peaks.filter(p => p.wavenumber >= lo && p.wavenumber <= hi);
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
        Math.round(strong.wavenumber) + " cm^-1 (relative " + strong.relative.toFixed(2) + ")";
    }
    out.push({ region: region.lo + "-" + region.hi + " cm^-1", name: region.name,
               content: region.content, read: region.read, bands: bands, summary: summary });
  }
  return out;
}

/* ---------------------------------------------------------------------
   The full analysis
   --------------------------------------------------------------------- */
function analyzeSpectrum(x, y, spectrum) {
  spectrum = spectrum || "ir";
  const fp = findPeaks(x, y, spectrum);
  const assignments = assignBands(fp.peaks, spectrum);
  for (const a of assignments) a.shape = measureShape(x, y, a.wavenumber);
  const findings = inferStructure(fp.peaks, assignments);
  const walkthrough = regionWalkthrough(fp.peaks, assignments);
  return {
    n_peaks: fp.peaks.length,
    peaks: fp.peaks,
    assignments: assignments,
    findings: findings,
    walkthrough: walkthrough,
    orientation: fp.orientation,
    spectrumX: x,
    spectrumY: y
  };
}
