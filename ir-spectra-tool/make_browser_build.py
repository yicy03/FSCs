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
const MINERAL_POLICY = KB._policy.mineral;
const MAX_GROUP_WIDTH = KB._policy.max_group_width;
const INTENSITY_ORDER = KB._policy.intensity_order;
const ORGANOMETALLIC_DEFAULT = (KB._policy.organometallic || {}).default_enabled ?? false;
function intensityRank(name) {
  const value = String(name || "").trim().toLowerCase();
  for (let index = INTENSITY_ORDER.length - 1; index >= 0; index--)
    if (value.startsWith(INTENSITY_ORDER[index])) return index;
  return null;
}

function distinctMatches(options, index = 0, used = new Set()) {
  if (index === options.length) return [];
  for (const wn of options[index]) {
    if (used.has(wn)) continue;
    const rest = distinctMatches(options, index + 1, new Set([...used, wn]));
    if (rest !== null) return [wn, ...rest];
  }
  return null;
}

function lookup(wn, spectrum = "ir", wavenumbers = [], category, opts = {}) {
  const out = [];
  const others = [...new Set(wavenumbers)].filter(other => other !== wn);
  /* The metal-carbonyl / M-H / pi-olefin / Cp / M-C / M-X library (Nakamoto
     Part B Ch. 2) is OFF by default: its windows are wide and they overlap
     the fingerprint region, so it is offered only when asked for. */
  const includeOrgMet = opts.organometallic ?? ORGANOMETALLIC_DEFAULT;
  for (const group of KB.groups) {
    if (group.organometallic && !includeOrgMet) continue;
    if (category && category !== group.category) continue;
    for (const range of group.ranges) {
      const low = Math.min(range.lo, range.hi), high = Math.max(range.lo, range.hi);
      const tol = range.tolerance || 0;
      if (wn < low - tol || wn > high + tol) continue;
      const distance = Math.abs(wn - (low + high) / 2);
      const specificity = high - low + 2 * tol, width = Math.max(1, specificity);
      const centrality = Math.max(0, 1 - 2 * distance / width);
      let score = (1 - 0.55 * centrality * centrality) * (1 + width / 60) * 100;
      const caution = group.unreliable || (spectrum === "ir" && group.unreliable_ir);
      const commonness = group.commonness ?? 0.5;
      if (commonness <= 0) throw new Error("commonness must be positive for " + group.id);
      score *= caution ? 100 : 1 / commonness;
      const supported = distinctMatches((range.requires || []).map(pair =>
        others.filter(value => value >= Math.min(...pair) && value <= Math.max(...pair)))) !== null;
      const regionOnly = specificity > MAX_GROUP_WIDTH;
      out.push({group, range, score, distance, specificity, regionOnly, supported,
                caution, broad: Boolean(caution || range.tentative || regionOnly || !supported)});
    }
  }
  const overtone = out.some(hit => hit.group.id === "oop_overtone" && hit.supported);
  const nitrile = out.some(hit => hit.group.id === "nitrile");
  for (const hit of out) {
    if (hit.group.id === "carbonyl" && overtone) hit.score *= 20;
    else if (hit.group.id === "cc_triple" && hit.range.ir === "vw") {
      hit.ramanPreferred = spectrum === "raman" && !nitrile;
      if (spectrum !== "raman") hit.score *= 4;
    } else if (hit.group.id === "nitrile") {
      hit.ramanPreferred = true;
      hit.score *= 0.4;
    }
  }
  /* A C=O in the amide window with NO olefin out-of-plane bend is an amide
     carbonyl, not a conjugated ketone (Mayo Ch. 8 I.C; Ning Ch. 5.2.2.1:
     "All amides have an IR absorption frequency lower than 1690 cm^-1"). The
     olefin out-of-plane bend is what decides the two, exactly as it decides
     a C=C against a carbonyl (Mayo Ch. 3 III.B.5). */
  if (wavenumbers && wavenumbers.length && wn >= 1650 && wn < 1700) {
    const hasOlefinOop = wavenumbers.some(value =>
      [[885, 895], [905, 915], [960, 970], [985, 995]]
        .some(([low, high]) => value >= low - 12 && value <= high + 12));
    /* A group can match through SEVERAL ranges (the amide has one per
       substitution class), so take the best amide hit, not the first: the
       first may be the primary range, which a tertiary amide does not
       satisfy, while the tertiary range does. */
    const amides = out.filter(hit => hit.group.id === "amide_I");
    const amide = amides.find(hit => !hit.broad) || amides[0];
    const carbonyl = out.find(hit => hit.group.id === "carbonyl");
    if (amide && carbonyl && !hasOlefinOop && !amide.broad && !carbonyl.broad) {
      carbonyl.score *= 20;
      /* The imine C=N window (1690-1630) sits on top of the amide region,
         but an imine has no partner band to confirm it; where the amide
         reading is the supported one, the amide is the better reading. */
      for (const hit of out)
        if (hit.group.id === "imine" && !hit.broad) hit.score *= 20;
    }
  }
  const paired = hit => hit.supported && Boolean(hit.range.requires?.length);
  out.sort((a, b) => a.broad - b.broad || paired(b) - paired(a) || a.score - b.score || a.distance - b.distance ||
    (intensityRank(b.range[spectrum] || b.range.intensity) ?? -1) - (intensityRank(a.range[spectrum] || a.range.intensity) ?? -1));
  const best = new Map();
  for (const hit of out) if (!best.has(hit.group.id)) best.set(hit.group.id, hit);
  return [...best.values()];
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
function assignBands(peaks, spectrum, ramanPeaks, tol = 6, opts = {}) {
  spectrum = spectrum || "ir";
  const allWns = peaks.map(p => p.wavenumber);
  return peaks.map(p => {
    const hits = lookup(p.wavenumber, spectrum, allWns, undefined, opts);
    const candidates = [];
    const demotions = spectrum === "ir" ? irDemotions(p, tol) : {};
    for (const h of hits) {
      const c = {
        groupId: h.group.id,
        name: h.group.name,
        category: h.group.category || "",
        range: h.range.lo + "-" + h.range.hi,
        tolerance: h.range.tolerance || 0,
        statedIntensity: h.range[spectrum] || h.range.intensity || "",
        note: h.range.note || "",
        source: h.range.source || h.group.source || "",
        measured: strengthLabel(p.relative, h.range[spectrum] || h.range.intensity),
        specificity: h.specificity,
        broad: h.broad,
        ramanStrong: KB.ir_raman_complementarity.weak_ir_strong_raman.includes(h.group.raman_mode)
      };
      /* a group that needs a second band (or bands) cannot be established
         on one band alone */
      if (c.ramanStrong && ramanPeaks && ramanPeaks.length)
        c.ramanConfirmed = ramanPeaks.some(other => Math.abs(other.wavenumber - p.wavenumber) <= 25);
      if (!h.supported) c.needsAlso = h.range.requires;
      if (h.range.tentative) c.caution = h.range.tentative;
      if (Object.hasOwn(demotions, h.group.id)) {
        c.broad = true;
        c.caution = demotions[h.group.id];
      }
      if (h.caution) {
        c.caution = h.caution;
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
    return { wavenumber: p.wavenumber, relative: p.relative, candidates: candidates, structureNotes: [] };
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
    def load(name):
        with open(os.path.join(HERE, "data", name + ".json"), encoding="utf-8") as source:
            return json.load(source)

    kb = load("group_frequencies")
    engine = ENGINE.replace("__KB__", js(kb)).replace("__MINCLASS__", js(load("mineral_classifier")))
    engine = engine.replace("__MINPAT__", js(load("mineral_patterns")))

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
