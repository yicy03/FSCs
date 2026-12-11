#!/usr/bin/env python3
"""Generate the browser (JavaScript) build of IRANA.

The Python tool and the browser tool share ONE knowledge base, so they cannot
drift apart. This script emits:

  * IRANA-KB.js  - the knowledge base as a JS object, plus the shared
    scoring / matching functions;
  * the analysis engine (peak finding, band assignment, structural rules),
    translated from irana/interpret.py and irana/peakfind.py.

Output goes to build/ for embedding in the single-file HTML app.
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "build")
os.makedirs(OUT, exist_ok=True)

kb = json.load(open(os.path.join(HERE, "data", "group_frequencies.json"),
                   encoding="utf-8"))
minerals = json.load(open(os.path.join(HERE, "data", "mineral_classifier.json"),
                         encoding="utf-8"))
patterns = json.load(open(os.path.join(HERE, "data", "mineral_patterns.json"),
                          encoding="utf-8"))
families = json.load(open(os.path.join(HERE, "data", "mineral_families.json"),
                          encoding="utf-8"))

# the groups the book calls unreliable, and the nuisance ones
UNRELIABLE = {
    'arom_sumtone': 'use the pattern, not the exact peak positions (Ch. 5)',
    'cbr': 'not a good group frequency; broad range (Ch. 9)',
    'ccl': 'not a good group frequency; broad range, confusable with aromatic out-of-plane bands (Ch. 9)',
    'cf': 'wide range; confirm by elemental analysis',
    'ci': 'not a good group frequency; broad range (Ch. 9)',
    'cs': 'not particularly useful in the IR; use the Raman spectrum (Ch. 9)',
    'nh2_wag': 'broad; useful only as supporting evidence',
    'oop_cis': 'not a good group frequency (Ch. 3); weak and broad, sensitive to substituents',
    'peroxide': 'very difficult to identify from IR or Raman (Ch. 8); of little use',
    'po': 'cannot be used without other indication that P is present (Ch. 9)',
    'si': 'Si-O-Si is extremely intense; watch for silicone grease contamination',
    'so': 'insensitive to conjugation; fingerprint region (Ch. 9)',
    'so2_asym': 'fingerprint region; less useful as a group frequency (Ch. 9)',
    'so2_sym': 'fingerprint region; less useful as a group frequency (Ch. 9)',
    'ss': 'vw and not useful in IR; use the Raman spectrum (Ch. 9)',
}
NUISANCE = kb.get("_nuisance_groups", [])

# ------------------------------------------------------------------ engine
ENGINE = r'''
/* =====================================================================
   IRANA - browser engine
   The knowledge base is shared with the Python tool; only the runtime
   differs. Scoring and matching follow irana/knowledge.py exactly.
   ===================================================================== */
const KB = __KB__;
const MINERAL_CLASSIFIER = __MINCLASS__;
const MINERAL_PATTERNS = __MINPAT__;
const MINERAL_FAMILIES = __MINFAM__;
const UNRELIABLE = __UNREL__;
const NUISANCE = __NUIS__;

const INTENSITY_ORDER = ["vw","w","m-w","m","m-s","s","vs","vvs"];
function intensityRank(name) {
  if (!name) return null;
  const s = String(name).trim().toLowerCase();
  for (let i = 0; i < INTENSITY_ORDER.length; i++)
    if (s.startsWith(INTENSITY_ORDER[i])) return i;
  return null;
}

/* ---- candidate lookup: which groups cover this wavenumber? ---- */
function lookup(wn, spectrum, wavenumbers) {
  spectrum = spectrum || "ir";
  const out = [];
  for (const g of KB.groups) {
    for (const r of g.ranges) {
      let lo = r.lo, hi = r.hi;
      if (lo > hi) { const t = lo; lo = hi; hi = t; }
      const tol = r.tolerance || 0;
      let hit = false;
      if (lo <= hi) {
        if (wn >= lo - tol && wn <= hi + tol) hit = true;
      } else {
        if (wn >= lo - tol || wn <= hi + tol) hit = true;
      }
      if (!hit) continue;
      const centre = (lo + hi) / 2;
      out.push({
        group: g, range: r,
        distance: Math.abs(wn - centre),
        specificity: (hi - lo) + 2 * tol
      });
      break;                      /* one range per group, as in the Python tool */
    }
  }
  for (const d of out) {
    const r = d.range;
    let lo = r.lo, hi = r.hi;
    if (lo > hi) { const t = lo; lo = hi; hi = t; }
    const tol = r.tolerance || 0;
    const elo = lo - tol, ehi = hi + tol;
    const width = Math.max(1, ehi - elo);
    const half = width / 2;
    let centrality = 1 - Math.min(1, d.distance / half);
    centrality = centrality * centrality;
    const narrow = 1 / (1 + width / 60);
    d.score = (1 - 0.55 * centrality) * (1 / narrow) * 100;
  }
  for (const d of out) {
    if (UNRELIABLE[d.group.id]) d.score *= 100;
    else if (NUISANCE.indexOf(d.group.id) >= 0) d.score *= 10;
    else {
      /* how common the group is: a routine group the books list with its
         frequency should win a band over one they warn about */
      const common = (d.group.commonness === undefined) ? 0.5 : d.group.commonness;
      d.score = d.score / common;
    }

  /* When a band is the harmonic of a strong olefin out-of-plane bend, the
     OVERTONE is the better reading and the carbonyl must not win on score
     alone (Ch. 3 III.B.5: 2 x 910 = 1820, 2 x 890 = 1780). */
  if (wavenumbers && wavenumbers.length) {
    let overtone = false;
    for (const base of [910, 890]) {
      const near = wavenumbers.some(w => Math.abs(w - base) <= 12);
      const harm = wavenumbers.some(w => Math.abs(w - 2 * base) <= 45);
      if (near && harm) { overtone = true; break; }
    }
    if (overtone)
      for (const d of out)
        if (d.group.id === "carbonyl") d.score *= 20;
  }
    const r = d.range;
    let lo = r.lo, hi = r.hi;
    if (lo > hi) { const t = lo; lo = hi; hi = t; }
    const tol = r.tolerance || 0;
    if ((hi - lo) > 150) { d.score *= 100; d.regionOnly = true; }
  }
  /* the C#C / C#N ambiguity, resolved by the Raman effect (Table 12.1) */
  const hasNitrile = out.some(d => d.group.id === "nitrile");
  for (const d of out) {
    if (d.group.id === "cc_triple" && (d.range.tolerance || 0) >= 30) {
      d.ramanPreferred = (spectrum === "raman" && !hasNitrile);
      if (d.ramanPreferred) d.score *= 0.4;
    } else if (d.group.id === "nitrile") {
      d.ramanPreferred = true;
      d.score *= 0.4;
    }
  }
  /* the same sort as the Python engine: score, then distance, then the
     strongest stated intensity first */
  out.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    if (a.distance !== b.distance) return a.distance - b.distance;
    const ia = intensityRank(a.range.intensity);
    const ib = intensityRank(b.range.intensity);
    const na = ia === null ? -1 : ia, nb = ib === null ? -1 : ib;
    return nb - na;
  });
  return out;
}

/* ---- is this candidate only a POSSIBLE match? ---- */
function isBroad(hit) {
  /* Is this candidate only a POSSIBLE match?

     A group whose range is WIDE cannot be identified from one band. Mayo
     Ch. 9 says it of the halogens: "finding a band at the expected frequency
     is not adequate evidence for the presence of the group". A 950 cm^-1
     sweep such as the O-H (3450-2500) or the C-F (1400-1000) tells you
     where to LOOK, not what the group is - so it is never a reliable match,
     however central the band happens to sit.

     A narrow, well defined range (the C=C at 1660-1630, the amide I at
     1650-1640, the =CH2 wag at 911 +/- 5) IS a group frequency and can be a
     reliable match.

     A group the book calls unreliable is always only "possible". */
  if (UNRELIABLE[hit.group.id]) return true;
  const r = hit.range;
  let lo = r.lo, hi = r.hi;
  if (lo > hi) { const t = lo; lo = hi; hi = t; }
  const tol = r.tolerance || 0;
  const width = (hi - lo) + 2 * tol;
  return width > 120;
}

/* ---- the mineral anion / metal-oxygen groups (Chukanov et al., Table 1.3) ---- */
function mineralHits(wn) {
  const out = [];
  const mg = KB.mineral_groups;
  if (!mg) return out;
  const push = (section, kind) => {
    for (const g of (mg[section] || [])) {
      for (let r of g.ranges) {
        let lo = r[0], hi = r[1];
        if (lo > hi) { const t = lo; lo = hi; hi = t; }
        if (wn >= lo - 15 && wn <= hi + 15) {
          out.push({
            id: kind + "_" + g.bond.slice(0, 20).replace(/\s+/g, "_"),
            name: kind + ": " + g.bond,
            range: lo + "-" + hi,
            note: g.note || "",
            source: "Chukanov et al., Table 1.3",
            specificity: hi - lo,
            mineral: true
          });
          break;
        }
      }
    }
  };
  push("anion_stretching", "anion");
  push("metal_oxygen", "metal-oxygen");
  return out;
}

/* ---- assign every band ---- */
function assignBands(peaks, spectrum) {
  spectrum = spectrum || "ir";
  const allWns = peaks.map(p => p.wavenumber);
  return peaks.map(p => {
    const hits = lookup(p.wavenumber, spectrum, allWns);
    const candidates = [];
    for (const h of hits) {
      const c = {
        groupId: h.group.id,
        name: h.group.name,
        category: h.group.category || "",
        range: h.range.lo + "-" + h.range.hi,
        tolerance: h.range.tolerance || 0,
        statedIntensity: h.range.intensity || "",
        note: h.range.note || "",
        source: h.group.source || "",
        measured: strengthLabel(p.relative, h.range.intensity),
        specificity: h.specificity,
        broad: isBroad(h)
      };
      /* a group that needs a second band (or bands) cannot be established
         on one band alone */
      if (h.range.requires) {
        const ok = h.range.requires.every(w =>
          allWns.some(v => v >= w[0] && v <= w[1]));
        if (!ok) {
          c.broad = true;
          c.needsAlso = h.range.requires;
        }
      }
      if (UNRELIABLE[h.group.id]) {
        c.caution = UNRELIABLE[h.group.id];
        c.unreliable = true;
      }
      if (h.group.rules) c.rules = h.group.rules;
      candidates.push(c);
    }
    /* Only ONE group may be the reliable reading of a band. A band alone
       cannot identify a group (Mayo Ch. 9: "finding a band at the expected
       frequency is not adequate evidence for the presence of the group"),
       so every other candidate becomes a possibility. The candidates arrive
       in score order, so the first one is the best supported reading. */
    {
      const rel = candidates.filter(c => !c.broad);
      for (let i = 1; i < rel.length; i++) {
        rel[i].broad = true;
        rel[i].caution = ("another group is a better match for this band; on " +
          "its own this band does not identify the group (Ch. 9)");
      }
    }
    for (const m of mineralHits(p.wavenumber)) {
      candidates.push({
        groupId: m.id, name: m.name, category: "mineral",
        range: m.range, tolerance: 0, statedIntensity: "", note: m.note,
        source: m.source, measured: strengthLabel(p.relative, ""),
        specificity: m.specificity, broad: true, mineral: true,
        caution: "a mineral anion group; it competes with the organic groups only if the sample is inorganic"
      });
    }
    const lat = latticeNote(p.wavenumber);
    if (lat && !candidates.length) {
      candidates.push({
        groupId: "lattice_mode", name: lat.label, category: "mineral",
        range: Math.min(lat.lo, lat.hi) + "-" + Math.max(lat.lo, lat.hi),
        tolerance: 0, statedIntensity: "", note: lat.note,
        source: "Chukanov et al.; Mayo Ch. 11",
        measured: strengthLabel(p.relative, ""),
        specificity: 0, broad: true,
        caution: "not a group frequency; cannot identify a group on its own"
      });
    }
    return { wavenumber: p.wavenumber, relative: p.relative, candidates: candidates };
  });
}

function latticeNote(wn) {
  const lg = KB.mineral_groups && KB.mineral_groups.lattice_modes;
  if (!lg) return null;
  for (const r of lg.regions) {
    const lo = Math.min(r.lo, r.hi), hi = Math.max(r.lo, r.hi);
    if (wn >= lo && wn <= hi)
      return { label: r.label, note: r.note, lo: r.lo, hi: r.hi };
  }
  return null;
}

function strengthLabel(rel, hint) {
  let m;
  if (rel >= 0.55) m = "strong";
  else if (rel >= 0.25) m = "medium";
  else m = "weak";
  const s = String(hint || "").trim().toLowerCase();
  const best = intensityRank(s);
  if (best !== null) {
    if (best >= 5 && m === "weak") return "weak (expected strong)";
    if (best <= 1 && m === "strong") return "strong (expected weak)";
  }
  return m;
}
'''


def js(obj):
    return json.dumps(obj, ensure_ascii=False, indent=1)


def main():
    engine = ENGINE
    engine = engine.replace("__KB__", js(kb))
    engine = engine.replace("__MINCLASS__", js(minerals))
    engine = engine.replace("__MINPAT__", js(patterns))
    engine = engine.replace("__MINFAM__", js(families))
    engine = engine.replace("__UNREL__", js(UNRELIABLE))
    engine = engine.replace("__NUIS__", js(NUISANCE))

    path = os.path.join(OUT, "IRANA-KB.js")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("/* IRANA knowledge base + shared engine.\n"
                 "   Generated by make_browser_build.py - do not edit by hand.\n"
                 "   Source: Mayo/Miller/Hannah (2004), Ning (2011),\n"
                 "   Chukanov et al., Lin-Vien et al., Thompson (2018). */\n")
        fh.write(engine)
    print("wrote %s (%.1f KB)" % (path, os.path.getsize(path) / 1024.0))

    # also emit the raw knowledge base, for anyone who wants the data alone
    raw = os.path.join(OUT, "irana-kb.json")
    with open(raw, "w", encoding="utf-8") as fh:
        json.dump(kb, fh, ensure_ascii=False, indent=1)
    print("wrote %s (%.1f KB)" % (raw, os.path.getsize(raw) / 1024.0))


if __name__ == "__main__":
    main()
