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

function lookup(wn, spectrum = "ir", wavenumbers = [], category, opts = {}, relatives = null, bandWidth = null, bandShape = null, resolved = null) {
  const out = [];
  const others = [...new Set(wavenumbers)].filter(other => other !== wn);
  /* The metal-carbonyl / M-H / pi-olefin / Cp / M-C / M-X library (Nakamoto
     Part B Ch. 2) is OFF by default: its windows are wide and they overlap
     the fingerprint region, so it is offered only when asked for. */
  const includeOrgMet = opts.organometallic ?? ORGANOMETALLIC_DEFAULT;
  for (const group of KB.groups) {
    if (group.organometallic && !includeOrgMet) continue;
    /* A group may name the SPECTRUM it belongs to, so a group that is
       only seen in one effect is not offered for the other. */
    if ((group.spectrum ?? spectrum) !== spectrum) continue;
    if (category && category !== group.category) continue;
    for (const range of group.ranges) {
      if (range.phase && range.phase !== opts.phase) continue;
      const low = Math.min(range.lo, range.hi), high = Math.max(range.lo, range.hi);
      const tol = range.tolerance || 0;
      if (wn < low - tol || wn > high + tol) continue;
      const distance = Math.abs(wn - (low + high) / 2);
      const specificity = high - low + 2 * tol, width = Math.max(1, specificity);
      const centrality = Math.max(0, 1 - 2 * distance / width);
      /* A NARROW window is the more specific claim, so a wide window must
         not outrank a narrow one, and a band away from the centre of its
         window must be punished.  The centrality exponent and coefficient
         (1.5 and 0.75) were chosen by sweeping them against the whole
         suite (tests/experiment_score.py).  A range wider than
         max_group_width is a REGION rather than a band, and it is capped
         so that it cannot dominate. */
      let score = ((1 - 0.75 * Math.pow(centrality, 1.5))
                 * (1.0 + Math.pow(width / 60.0, 1.5)) * 100);
      /* The score is a PENALTY: a LOWER score is the better match, and
         the ranking sorts it ascending.  The centrality exponent and
         coefficient (1.5 and 0.75) and the width exponent (1.5) were
         chosen by SWEEPING them against the whole suite - see
         tests/experiment_score.py and tests/experiment_width.py.  The width
         term is what stops a group with a wide window from beating one
         with a narrow window. */
      /* A range the book calls WEAK cannot be a STRONG band. */
      const maxRel = range.max_relative;
      let tooStrong = false;
      if (maxRel != null && relatives) {
        const rel = relatives[wn];
        if (rel !== undefined && rel > maxRel) {
          /* the band is TOO STRONG for this range's group, so this range
             cannot claim it at all - it is not merely a weaker candidate */
          tooStrong = true;
          score *= 20.0;
        }
      }
      const caution = group.unreliable || (spectrum === "ir" && group.unreliable_ir);
      const commonness = group.commonness ?? 0.5;
      if (commonness <= 0) throw new Error("commonness must be positive for " + group.id);
      /* Commonness must NOT let a rare group outrank a common one for the
         same band.  The score is a PENALTY, so a RARE group - the less
         likely explanation - gets the LARGER penalty. */
      if (caution) score *= 100.0;
      else score *= (1.0 / commonness);
      /* A group may not be corroborated by a band that a SIGNATURE explains:
         the amide's NH2-scissoring partner window (1590-1640) also holds the
         aromatic v8a band of a benzene ring, so a ring could otherwise
         satisfy it and the conjugated C=O of an aryl ketone be read as an
         amide. */
      const partnerEx = group.exclude_signature_partner;
      const blocked = new Set();
      if (partnerEx && partnerEx.bands) {
        const witnesses = partnerEx.bands.map(w => [...others, wn].filter(value =>
          value >= Math.min(...w) - 12 && value <= Math.max(...w) + 12));
        const present = distinctMatches(witnesses) !== null;
        if (present) {
          for (const w of partnerEx.bands) {
            const lo = Math.min(...w), hi = Math.max(...w);
            for (const value of others) if (value >= lo - 12 && value <= hi + 12) blocked.add(value);
          }
        }
      }
      /* A partner band may have to be a REAL absorption: the window alone
         can be satisfied by a weak band that belongs to another group
         (Mayo Ch. 9 III.A.1: both NO2 stretches are strong). */
      const partnerFloor = range.requires_min_relative;
      let partnerOptions = (range.requires || []).map(pair =>
        others.filter(value => value >= Math.min(...pair) && value <= Math.max(...pair)
                               && !blocked.has(value)));
      if (relatives) {
        const floors = range.partner_floors || [];
        if (range.gas_partner_ratio && opts.phase === 'gas' && opts.resolution) {
          const [low, high] = range.gas_partner_ratio;
          range.requires.forEach((pair, index) => {
            const row = partnerOptions[index];
            for (const other of others) {
              const ratio = relatives[wn] / relatives[other];
              if (!blocked.has(other) && !row.includes(other) && other >= Math.min(...pair)-opts.resolution &&
                  other <= Math.max(...pair)+opts.resolution && ratio >= low && ratio <= high) row.push(other);
            }
          });
        }
        partnerOptions = partnerOptions.map((row, i) => {
          const floor = floors[i] ?? partnerFloor ?? 0;
          return row.filter(other => (relatives[other] == null || relatives[other] >= floor) &&
            (group.id !== 'oop_overtone' || (relatives[other] > relatives[wn] &&
             (!resolved || (resolved.has(wn) && resolved.has(other))))));
        });
      }
      // Alternative windows corroborate the structure without paired priority.
      // By default they also gate the band reading; see standalone_reading.
      const alternatives = range.requires_any || [];
      const supported = distinctMatches(partnerOptions) !== null;
      const corroborated = !alternatives.length || alternatives.some(pair => others.some(value =>
          value >= Math.min(...pair) && value <= Math.max(...pair) && !blocked.has(value) &&
          (!relatives || relatives[value] == null || relatives[value] >= (partnerFloor || 0))));
      /* the band is TOO STRONG for this range's group, so this range
         cannot claim it at all */
      let ownSupported = tooStrong ? false : supported;
      /* A group can carry a floor for ITS OWN band: the book's stated
         intensity is part of the identification. Mayo Ch. 8 III.C.2.a gives
         the ester's acyl C-O as "1200 +/- 50 cm^-1, vs" - VERY STRONG - and
         Ch. 8 III.C.3 says "Ketones do not have these bands. Therefore these
         bands help distinguish an ester from a ketone". So a MEDIUM band in
         that window is not the ester's C-O: the NIST acetone vapour's
         CH3-C(=O) deformation at 1218 cm^-1 is at relative 0.61, while the
         NIST ethyl acetate's acyl C-O at 1238 cm^-1 is at 1.0. */
      const ownFloor = group.min_relative;
      /* A range may carry its OWN floor: the band must be at least this
         strong for this range's group.  A free O-H is a STRONG band
         (Mayo Ch. 6 III.A), so the free-O-H range carries a floor: a
         WEAK band above 3600 is not an O-H. */
      const rangeFloor = range.min_relative;
      const floor = rangeFloor ?? ownFloor;
      if (floor && relatives) {
        const rel = relatives[wn];
        if (rel !== undefined && rel < floor) ownSupported = false;
      }
      /* Ning Ch. 5.5.1.1: frequency, intensity AND band shape must all
         agree.  A range may require a shape: a hydrogen-bonded O-H is
         BLUNT, and the NIST diethyl ether vapour's sharp C-H stretch at
         3212 cm^-1 was being read as one. */
      const requireShape = range.require_shape;
      if (requireShape && bandShape !== null && bandShape !== undefined
          && bandShape !== requireShape
          && !(requireShape === "blunt" && bandShape === "broad")) {
        ownSupported = false;
      }
      /* A group can be EXCLUDED by a signature: a set of bands that together
         identify a DIFFERENT group, whose bands would otherwise fill this
         group's windows. The amide is the case in point: its Amide II
         (1570-1530) lies inside the antisymmetric NO2 window and its C-N
         stretch inside the symmetric NO2 window, so a real acetanilide
         spectrum satisfied the nitro group on its own bands. Mayo Ch. 8
         I.A: an amide is identified by Amide I (1690-1640), so a nitro
         group cannot be claimed in a spectrum that shows an amide
         carbonyl. */
      const groupExclusion = group.exclude_signature;
      let groupSupported = ownSupported;
      if (groupExclusion && groupExclusion.bands && groupExclusion.bands.length) {
        const witnesses = [];
        /* the signature may require a REAL band: a weak band in the
           signature's window is not the group it names. */
        const sigFloor = groupExclusion.min_relative;
        const sigTol = groupExclusion.tolerance ?? 12;
        for (const [index, w] of groupExclusion.bands.entries()) {
          const lo = Math.min(...w), hi = Math.max(...w);
          let hits = others.filter(value => value >= lo - sigTol && value <= hi + sigTol);
          // Overlapping required partners are not independent signature evidence.
          const excludedWindows = (groupExclusion.outside_requires?.[index] || [])
            .map(i => range.requires[i]);
          hits = hits.filter(value => !excludedWindows.some(window =>
            Math.min(...window) <= value && value <= Math.max(...window)));
          if (sigFloor && relatives) {
            hits = hits.filter(value => {
              const rel = relatives[value];
              return rel === undefined || rel >= sigFloor;
            });
          }
          witnesses.push(hits);
        }
        if (distinctMatches(witnesses) !== null) groupSupported = false;
      }
      /* A single RANGE can carry its own exclusion: the nitrate window
         (1640-1620) is where the primary amine's NH2 scissoring lies
         (Mayo Ch. 6 V.C.2), so that one window is excluded when the
         amine's own signature is present. */
      const rangeExclusion = range.exclude_signature;
      if (rangeExclusion && rangeExclusion.bands && rangeExclusion.bands.length) {
        const witnesses = [];
        const rangeFloor = rangeExclusion.min_relative;
        for (const w of rangeExclusion.bands) {
          const lo = Math.min(...w), hi = Math.max(...w);
          /* the band BEING READ counts as part of that signature - it is the
             scissoring - so the exclusion looks at every observed band */
          let hits = [...others, wn].filter(value => value >= lo - 12 && value <= hi + 12);
          if (rangeFloor && relatives) {
            hits = hits.filter(value => {
              const rel = relatives[value];
              return rel === undefined || rel >= rangeFloor;
            });
          }
          witnesses.push(hits);
        }
        if (distinctMatches(witnesses) !== null) groupSupported = false;
      }
      const regionOnly = specificity > MAX_GROUP_WIDTH;
      /* A group may require the band to be NARROW: Mayo Ch. 4 gives the
         width as the discriminator between an isocyanate and a nitrile,
         which share the 2250 cm^-1 region. */
      let widthSupported = groupSupported;
      const maxWidth = range.max_width;
      if (maxWidth != null && maxWidth !== 0 && bandWidth != null
          && bandWidth > maxWidth) {
        widthSupported = false;
      }
      // Optional structural corroboration must not veto a standalone band
      // reading. All required partners, shape/intensity and vetoes still apply.
      const readingSupported = widthSupported && (corroborated || range.standalone_reading);
      out.push({group, range, score, distance, specificity, regionOnly,
                supported: widthSupported && corroborated,
                caution, broad: Boolean(caution || range.tentative
                  || regionOnly || !readingSupported)});
    }
  }
  /* Match Python's _region_has_specific against the complete, unchanged
     candidate set. Collect every demotion before changing any broad flag,
     so a later region sees the same evidence regardless of JSON order. */
  const regionsToDemote = out.filter(hit => hit.range.region
    && out.some(other => other.group.id !== hit.group.id
      && other.specificity < hit.specificity
      && other.supported && !other.broad));
  for (const hit of regionsToDemote) hit.broad = true;

  const overtone = out.some(hit => hit.group.id === "oop_overtone" && hit.supported);
  const nitrile = out.some(hit => hit.group.id === "nitrile");
  for (const hit of out) {
    if (hit.group.id === "carbonyl" && overtone) hit.score *= 20;
    else if (hit.group.id === "cc_triple" && hit.range.ir === "vw") {
      hit.ramanPreferred = spectrum === "raman" && !nitrile;
      if (spectrum !== "raman") {
        /* The score is a PENALTY, so a group that is much weaker in the
           IR than in the Raman gets the LARGER penalty. */
        hit.score *= 4;
      }
    } else if (hit.group.id === "nitrile") {
      hit.ramanPreferred = true;
      /* a nitrile is strong in BOTH effects (Mayo Ch. 4 II.A.1), so it
         is a STRONGER claim in the IR than the C#C it competes with,
         and its penalty is the SMALLER one */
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
    }
    /* The imine C=N window (1690-1630) sits on top of the amide region, but
       an imine has no partner band to confirm it; where the amide reading is
       the supported one, the amide is the better reading. The demotion
       applies whenever a SUPPORTED amide is on the table - the band may be
       the amide's own carbonyl, in which case there is no separate
       "carbonyl" hit to demote. */
    if (amide && !amide.broad) {
      for (const hit of out)
        if (hit.group.id === "imine" && !hit.broad) hit.score *= 20;
    }
  }
  const paired = hit => hit.supported && Boolean(hit.range.requires?.length) && !hit.group.partners_veto_only;
  /* The score is a PENALTY: a LOWER score is the better match, so it
     sorts ascending. */
  /* The score is a PENALTY: a LOWER score is the better match, so it
     sorts ascending.  A group whose PARTNER band has been found is a
     BETTER claim than one that stands alone - the book identifies a
     group by a SET of bands (Mayo Ch. 8 I.A) - so the UNPAIRED group
     sorts LAST.  The partner comes BEFORE the score: a confirmed partner
     is a stronger claim than a narrow window. */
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
function assignBands(peaks, spectrum, ramanPeaks, tol = 6, opts = {}, widths = {}, shapes = {}) {
  spectrum = spectrum || "ir";
  const allWns = peaks.map(p => p.wavenumber);
  /* the groups the user said the sample contains; a candidate carries the tag
     so the reading can be followed, but the tag never changes the scoring -
     the expectation is checked against the evidence, not assumed */
  const expected = expectedGroups(opts.expect);
  const contextual = new Set(), witnesses = new Map();
  for (const block of Object.values(KB.structural_diagnostics)) {
    for (const rule of block.rules) {
      const groups = rule.witness_groups;
      if (!groups || (rule.spectrum || spectrum) !== spectrum) continue;
      if (!rule.additional_witness) groups.filter(Boolean).forEach(group => contextual.add(group));
      const matched = ruleMatches(rule, peaks, tol, undefined, undefined, widths);
      if (matched) matched.forEach((band, index) => {
        if (groups[index]) for (const peak of band) witnesses.set(peak.wavenumber, groups[index]);
      });
    }
  }
  const unsupportedRing = new Set([...witnesses.values()].includes("sime_me") && !hasRingSupport(peaks, tol)
    ? expectedClasses().aromatic.groups : []);
  /* the relative height of every observed band, so a rule can insist that
     its PARTNER band is a real absorption and not a weak band that merely
     falls in the window (Mayo Ch. 9 III.A.1: both NO2 stretches are strong) */
  const allRelatives = {};
  const resolved = new Set(peaks.filter(p => p.aboveNoise !== false && p.aboveNoise !== null).map(p => p.wavenumber));
  for (const p of peaks) allRelatives[p.wavenumber] = p.relative === undefined ? 1 : p.relative;
  return peaks.map(p => {
    const hits = lookup(p.wavenumber, spectrum, allWns, undefined, opts, allRelatives,
                        widths[p.wavenumber] === undefined ? null : widths[p.wavenumber],
                        shapes[p.wavenumber] ? shapes[p.wavenumber].shape : null, resolved);
    const candidates = [];
    const demotions = spectrum === "ir" ? irDemotions(p, tol) : {};
    const witness = witnesses.get(p.wavenumber);
    hits.sort((left, right) => Number(right.group.id === witness) - Number(left.group.id === witness));
    const limitations = new Set();
    for (const h of hits) {
      // Mayo Ch. 9: "One usually cannot identify the presence of P from
      // the IR spectrum."  "Except for fluorine, the halogens do not have
      // good group frequencies."
      //
      // Such a group is still WORTH MENTIONING - the band is in the right
      // window and the reader may know from other means that P is present
      // - but it can never be the reliable reading of the band.  So it is
      // listed as a candidate and FORCED to be unreliable, and the class
      // it belongs to is recorded as a limitation.
      const referenceOnly = h.group.reference_only;
      if (referenceOnly) limitations.add(referenceOnly);
      const c = {
        groupId: h.group.id,
        name: h.group.name,
        category: h.group.category || "",
        vibration: h.group.vibration || "",
        expected: expected.has(h.group.id),
        range: h.range.lo + "-" + h.range.hi,
        tolerance: h.range.tolerance || 0,
        statedIntensity: h.range[spectrum] || h.range.intensity || "",
        note: h.range.note || "",
        source: h.range.source || h.group.source || "",
        measured: strengthLabel(p.relative, h.range[spectrum] || h.range.intensity),
        specificity: h.specificity,
        broad: h.broad,
        paired: Boolean(h.supported && h.range.requires?.length && !h.group.partners_veto_only),
        ramanStrong: KB.ir_raman_complementarity.weak_ir_strong_raman.includes(h.group.raman_mode)
      };
      if (referenceOnly) {
        // a group the book says cannot be identified from the IR can
        // never be the reliable reading of a band
        c.broad = true;
        c.caution = "the book says this group cannot be identified from the "
                   + "IR spectrum alone (Mayo Ch. 9), so it is a reference only";
      }
      /* a group that needs a second band (or bands) cannot be established
         on one band alone */
      if (c.ramanStrong && ramanPeaks && ramanPeaks.length)
        c.ramanConfirmed = ramanPeaks.some(other => Math.abs(other.wavenumber - p.wavenumber) <= 25);
      if (!h.supported && h.range.requires && h.range.requires.length)
        c.needsAlso = h.range.requires;
      if (h.range.tentative) c.caution = h.range.tentative;
      if (Object.hasOwn(demotions, h.group.id)) {
        c.broad = true;
        c.caution = demotions[h.group.id];
      }
      if (h.caution) {
        c.caution = h.caution;
        c.unreliable = true;
      }
      if (witness === h.group.id && h.group.pattern_note && h.supported) {
        Object.assign(c, {broad:false, unreliable:false, caution:h.group.pattern_note, note:h.group.pattern_note});
      }
      if (h.group.rules) c.rules = h.group.rules;
      if (contextual.has(h.group.id) && h.group.id !== witness) {
        c.broad = true;
        c.caution = "The corroborating band pattern is not established.";
      }
      if (unsupportedRing.has(h.group.id)) {
        c.broad = true;
        c.caution = "The Si-methyl pattern overlaps ring modes; independent aromatic ring evidence is missing.";
      }
      candidates.push(c);
    }
    /* Only ONE group may be the reliable reading of a band. A band alone
       cannot identify a group (Mayo Ch. 9: "finding a band at the expected
       frequency is not adequate evidence for the presence of the group"),
       so every other candidate becomes a possibility. The candidates arrive
       in score order, so the first one is the best supported reading. */
    /* A band at or under the noise cannot be a RELIABLE reading of any group.
       The knowledge base already says so for the carbonyl ("a weak band near
       1700 cm^-1 does not indicate a carbonyl", Ning Ch. 5.5.1.1); this makes
       it general. Without it the 3458 cm^-1 band of acetone (relative 0.03)
       was committed as an N-H stretch - a group acetone does not contain. */
    const noiseFloor = (KB._policy && KB._policy.min_relative_for_reliable) || 0;
    if (noiseFloor && p.relative < noiseFloor) {
      /* The floor says a band at or under the noise cannot establish a group
         ON ITS OWN.  A group whose PARTNER band has been found is not on its
         own, so the floor applies only where the group has no confirmed
         partner.
         A band that stands clearly ABOVE THE NOISE is not noise, even when
         it is weak beside the spectrum's strongest band: the NIST
         acetonitrile vapour's C#N is at relative 0.036 - under the floor -
         but it is a sharp, isolated band that rises well above the trace's
         own noise, and a C#N is a strong band (Mayo Ch. 4 II.A.1). */
      const strongAgainstNoise = Boolean(p.aboveNoise);
      if (strongAgainstNoise) {
        for (const c of candidates) {
          if (c.caution || c.broad || c.unreliable) continue;
          c.caution = ("this band is weak beside the strongest band in the "
            + "spectrum, but it stands well above the noise");
        }
      } else {
        for (const c of candidates) {
          if (c.paired) continue;
          c.broad = true;
          if (!Object.hasOwn(c, "caution"))
            c.caution = ("this band is at or below the noise (relative height " +
              p.relative.toFixed(2) + "), so it cannot establish a group on its own");
        }
      }
    }
    for (const candidate of candidates.filter(c => !c.broad).slice(1)) {
      candidate.alternative = true;
      candidate.broad = true;
      candidate.caution = ("another group is a better match for this band; on " +
        "its own this band does not identify the group (Ch. 9)");
    }
    for (const m of mineralHits(p.wavenumber)) {
      candidates.push({
        groupId: m.id, name: m.name, category: "mineral", expected: false,
        range: m.range, tolerance: 0, statedIntensity: "", note: m.note,
        source: m.source, measured: strengthLabel(p.relative, ""),
        specificity: m.specificity, broad: true, mineral: true,
        caution: "a mineral anion group; it competes with the organic groups only if the sample is inorganic"
      });
    }
    const lat = latticeNote(p.wavenumber);
    if (lat && !candidates.length) {
      candidates.push({
        groupId: "lattice_mode", name: lat.label, category: "mineral", expected: false,
        range: Math.min(lat.lo, lat.hi) + "-" + Math.max(lat.lo, lat.hi),
        tolerance: 0, statedIntensity: "", note: lat.note,
        source: "Chukanov et al.; Mayo Ch. 11",
        measured: strengthLabel(p.relative, ""),
        specificity: 0, broad: true,
        caution: "not a group frequency; cannot identify a group on its own"
      });
    }
    return { wavenumber: p.wavenumber, relative: p.relative,
             /* whether the band stands far enough above the trace's own
                noise to establish a group on its own, which is what the
                reliability floor below takes into account.  The DECISION
                is carried, not the ratio: the two engines compute the
                prominence slightly differently, so a ratio that sat on a
                bucket edge could differ while the decision agreed. */
             aboveNoise: Boolean(p.aboveNoise),
             ...(limitations.size ? {limitations: [...limitations]} : {}),
             candidates: candidates, structureNotes: [] };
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

/* The quick-reference view of the knowledge base: one row per group, in the
   shape the teaching charts print (group / vibration / range / intensity
   key). Rows run from the high wavenumber end down. Nothing here is a new
   rule - every row is the same range the engine uses. */
const KEY_MAP = {"vvs": "S", "vs": "S", "s": "S", "m-s": "S", "s-m": "S",
                 "m": "M",
                 "m-w": "W", "w-m": "W", "w": "W", "vw": "W", "w-vw": "W",
                 "b": "B"};

function rangeText(r) {
  const lo = Math.min(r.lo, r.hi), hi = Math.max(r.lo, r.hi);
  let text = lo === hi ? String(lo) : lo + "-" + hi;
  const tol = r.tolerance || 0;
  if (tol) text += " +/- " + tol;
  return text;
}

function referenceTable(spectrum = "ir") {
  const rows = [];
  for (const g of KB.groups) {
    if ((g.spectrum ?? "ir") !== spectrum) continue;
    const ranges = g.ranges.map(r => {
      const lo = Math.min(r.lo, r.hi), hi = Math.max(r.lo, r.hi);
      const stated = r[spectrum] || r.intensity || "";
      return {
        text: rangeText(r), lo: lo, hi: hi, tolerance: r.tolerance || 0,
        stated_intensity: stated, key: KEY_MAP[stated] || "",
        shape: r.require_shape || "", region: (hi - lo) > MAX_GROUP_WIDTH,
        requires: r.requires || [], note: r.note || "",
        source: r.source || g.source || ""
      };
    });
    rows.push({id: g.id, name: g.name, category: g.category || "",
               vibration: g.vibration || "", source: g.source || "",
               organometallic: Boolean(g.organometallic), ranges: ranges});
  }
  const top = row => Math.max(...row.ranges.map(r => r.hi));
  rows.sort((a, b) => top(b) - top(a));
  return rows;
}

/* The functional-group classes a user may name for a sample, and the check
   that compares them with the evidence. The expectation never changes what
   the spectrum says: every verdict is read off the findings and the band
   candidates the tool already produced. */
function expectedClasses() {
  const out = {};
  for (const key of Object.keys(KB.expected_classes || {}))
    if (!key.startsWith("_")) out[key] = KB.expected_classes[key];
  return out;
}

function expectedGroups(expect) {
  const known = expectedClasses(), out = new Set();
  for (const key of expect || []) {
    const spec = known[key];
    if (spec) for (const id of spec.groups) out.add(id);
  }
  return out;
}

function classesOf(finding) {
  const topic = finding.topic || "";
  const text = String(finding.conclusion || "").toLowerCase();
  const out = [];
  for (const [key, spec] of Object.entries(expectedClasses())) {
    for (const [wantTopic, keyword] of spec.asserts || []) {
      if (topic === wantTopic && text.includes(String(keyword).toLowerCase())) {
        out.push(key);
        break;
      }
    }
  }
  return out;
}

function checkExpected(assignments, findings, expect) {
  const known = expectedClasses();
  const wanted = (expect || []).filter(key => Object.hasOwn(known, key));
  const out = [];
  for (const key of wanted) {
    const spec = known[key];
    const asserted = findings.filter(f => classesOf(f).includes(key));
    const strong = asserted.filter(f => f.confidence === "high" || f.confidence === "medium");
    const evidence = [], overlapped = [], missing = [], seen = new Set();
    let ambiguousMarker = false;
    for (const a of assignments || []) {
      for (const note of a.structureNotes || []) {
        const group = note.group;
        if (!spec.groups.includes(group) || a.candidates.some(c => c.groupId === group)) continue;
        const name = KB.groups.find(g => g.id === group).name, mark = a.wavenumber + '|' + name;
        if (!seen.has(mark)) evidence.push({wavenumber:a.wavenumber, name, relative:a.relative, needs_also:[]});
        seen.add(mark);
      }
      for (const c of a.candidates) {
        if (!spec.groups.includes(c.groupId)) continue;
        const mark = a.wavenumber + "|" + c.name;
        if (seen.has(mark)) continue;
        seen.add(mark);
        const needs = c.needsAlso || [];
        const row = {wavenumber: a.wavenumber, name: c.name,
                     relative: a.relative === undefined ? 0 : a.relative,
                     needs_also: needs};
        const corroborated = a.structureNotes?.some(note => note.group === c.groupId);
        const rivals = spec.ambiguous_markers?.[c.groupId] || [];
        if (c.broad && a.candidates.some(other => rivals.includes(other.groupId) && !other.broad)) ambiguousMarker = true;
        (c.broad && !corroborated ? overlapped : evidence).push(row);
        for (const w of needs) missing.push(Math.min(...w) + "-" + Math.max(...w));
      }
    }
    const order = (x, y) => y.relative - x.relative;
    evidence.sort(order);
    overlapped.sort(order);
    let status;
    if (strong.length) status = "found";
    else if (asserted.length) status = "possible";
    else if (spec.unconfirmed_status) status = spec.unconfirmed_status;
    else if (!evidence.length && ambiguousMarker) status = 'indeterminate';
    else if (evidence.length) status = "band";
    else if (spec.without_evidence) status = spec.without_evidence;
    else if (overlapped.length) status = "overlapped";
    else status = "missing";
    const competing = [];
    if (status !== "found") {
      for (const f of findings) {
        if (f.confidence !== "high" && f.confidence !== "medium") continue;
        const classes = classesOf(f);
        if (classes.length && !classes.includes(key)) competing.push(f.conclusion);
      }
    }
    const windowNote = findings.find(f => f.window_for === key);
    out.push({class: key, label: spec.label, status: status,
              evidence: evidence.slice(0, 8), overlapped: overlapped.slice(0, 8),
              missing: [...new Set(missing)].sort(), needs: spec.needs,
              ...(spec.verdict_notes?.[status] ? {conclusion: spec.verdict_notes[status]} : {}),
              ...(windowNote && status !== 'found' ? {conclusion: windowNote.conclusion} : {}),
              findings: asserted.map(f => f.conclusion), competing: competing});
  }
  return out;
}
'''


def js(obj):
    return json.dumps(obj, ensure_ascii=False, indent=1)


def render_engine():
    """Render current sources without writing build artifacts (also used by tests)."""
    def load(name):
        with open(os.path.join(HERE, "data", name + ".json"), encoding="utf-8") as source:
            return json.load(source)

    kb = load("group_frequencies")
    engine = ENGINE.replace("__KB__", js(kb)).replace("__MINCLASS__", js(load("mineral_classifier")))
    engine = engine.replace("__MINPAT__", js(load("mineral_patterns")))

    return engine


def main():
    engine = render_engine()
    path = os.path.join(OUT, "IRANA-KB.js")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("/* IRANA knowledge base + shared engine.\n"
                 "   Generated by make_browser_build.py - do not edit by hand.\n"
                 "   Source: Mayo/Miller/Hannah (2004), Ning (2011),\n"
                 "   Chukanov et al., Lin-Vien et al., Thompson (2018). */\n")
        fh.write(engine)
    print("wrote %s (%.1f KB)" % (path, os.path.getsize(path) / 1024.0))

    # Emit the exact source bytes so the standalone data cannot drift.
    raw = os.path.join(OUT, "irana-kb.json")
    with open(raw, "wb") as fh:
        with open(os.path.join(HERE, "data", "group_frequencies.json"), "rb") as source:
            fh.write(source.read())
    print("wrote %s (%.1f KB)" % (raw, os.path.getsize(raw) / 1024.0))


if __name__ == "__main__":
    main()
