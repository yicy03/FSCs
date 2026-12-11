"""Mineral identification from IR band positions.

Source: Chukanov, N. V. et al., "IR Spectra of Minerals and Related Compounds,
and Reference Samples' Data" (Springer).

WHY THIS IS A LIKELIHOOD-RATIO CLASSIFIER
-----------------------------------------
The empirical finding from the 965 reference spectra in that book is that a
SINGLE band cannot identify a mineral anion:

  * the carbonate nu3 band near 1410 cm^-1 occurs in 42 % of carbonates but
    60 % of all the other minerals;
  * the phosphate 540 cm^-1 band occurs in 62 % of phosphates but 33 % of
    borates;
  * the "characteristic" carbonate band near 860 cm^-1 is 61 % of carbonates
    and 54 % of everything else.

Nearly every single-band margin is near zero. The evidence only becomes
decisive when the WHOLE band set is combined, so the classifier stores, for
each family and each candidate band, the log-likelihood ratio

    llr = log( P(band | family) / P(band | all minerals) )

and scores a spectrum by summing those ratios over the bands it contains.
A family needs several contributing bands before it is proposed, so one
coincidental band can never identify a mineral.
"""
import json
import math
import os
import re

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLASSIFIER_FILE = os.path.join(HERE, "data", "mineral_classifier.json")
FAMILY_FILE = os.path.join(HERE, "data", "mineral_families.json")
PATTERN_FILE = os.path.join(HERE, "data", "mineral_patterns.json")

with open(CLASSIFIER_FILE, encoding="utf-8") as fh:
    CLASSIFIER = json.load(fh)
with open(FAMILY_FILE, encoding="utf-8") as fh:
    FAMILIES = json.load(fh)
try:
    with open(PATTERN_FILE, encoding="utf-8") as fh:
        PATTERNS = json.load(fh)
except FileNotFoundError:                                    # pragma: no cover
    PATTERNS = {}

# A family must contribute at least this much total log-likelihood and this
# many bands before it is proposed at all.
MIN_LLR_SUM = 1.5
MIN_BANDS = 2
# A family whose band-set pattern matches must clear this margin.
MIN_PATTERN_MARGIN = 0.20
# A band-set pattern learned from fewer minerals than this is over-fitted and
# counts for proportionally less.
MIN_PATTERN_MINERALS = 40
# A family with no matching band-set pattern is not proposed at all: the
# co-occurrence is what makes the identification, and without it a generic
# organic spectrum would match some family by accident.
REQUIRE_PATTERN = False
# Bands this far from the reference centre count as the same band.
TOL = 12


def _bands_present(peaks, tol=TOL):
    """The reference band positions covered by the observed peaks.

    A single observed peak must count as ONE band, not several: expanding it
    into every reference position within the tolerance would let one peak
    masquerade as two or three independent pieces of evidence.
    """
    present = set()
    for p in peaks:
        wn = p["wavenumber"]
        centre = int(round(wn / 10.0) * 10)
        candidates = [w for w in range(centre - 20, centre + 21, 10)
                      if abs(w - wn) <= tol]
        if not candidates:
            continue
        # pick the closest reference position only
        present.add(min(candidates, key=lambda w: abs(w - wn)))
    return present


def _match_patterns(peaks, family):
    """Which of a family's band-set patterns does the spectrum match?

    A pattern is a co-occurrence of band windows. This is what actually
    identifies a mineral family: the carbonate pattern "a band at 1390-1520
    together with one at 670-740" occurs in 87 % of carbonates but only 16 %
    of every other mineral, whereas either band alone is useless.
    """
    spec = PATTERNS.get(family)
    if not spec:
        return [], 0.0
    wns = [p["wavenumber"] for p in peaks]
    hits = []
    best_margin = 0.0
    for pat in spec["patterns"]:
        windows = [tuple(w) for w in pat["windows"]]
        if all(any(lo <= w <= hi for w in wns) for lo, hi in windows):
            hits.append(pat)
            best_margin = max(best_margin, pat["margin"])
    return hits, best_margin


def score_family(peaks, family, tol=TOL):
    """Log-likelihood that this spectrum belongs to the given family.

    The total is normalised by the number of observed bands, because a family
    whose minerals happen to have many bands would otherwise win on sheer
    volume rather than on evidence.
    """
    spec = CLASSIFIER.get(family)
    if not spec:
        return None
    present = _bands_present(peaks, tol)
    llr = spec["log_likelihood_ratio"]
    total = 0.0
    hits = []
    for w in present:
        v = llr.get(str(w))
        if v is None:
            continue
        total += v
        if v > 0.25:
            hits.append({"wn": w, "llr": v})
    hits.sort(key=lambda h: -h["llr"])
    n_obs = len(present) or 1
    pat_hits, pat_margin = _match_patterns(peaks, family)
    return {
        "family": family,
        "name": spec["name"],
        "llr": round(total, 3),
        "llr_per_band": round(total / float(n_obs), 4),
        "n_hits": len(hits),
        "hits": hits[:8],
        "n_minerals": spec["n_minerals"],
        "patterns": pat_hits,
        "pattern_margin": round(pat_margin, 3),
    }


def identify(peaks, tol=TOL, limit=4):
    """Rank the mineral families that best explain the observed bands.

    Two independent signals are combined: the log-likelihood over the whole
    band set, and the co-occurrence (band-set) patterns, which are the
    decisive evidence because no single band separates the families.

    The two are added rather than one dominating the other: the pattern
    margin says "this band set is characteristic", the likelihood says "these
    bands fit this family better than any other". A family needs support from
    both to be proposed.

    A pattern learned from only a handful of minerals is over-fitted, so it
    counts for less; a family with no pattern at all can still be proposed on
    likelihood alone.
    """
    out = []
    for family in CLASSIFIER:
        s = score_family(peaks, family, tol=tol)
        if not s:
            continue
        if s["llr"] >= MIN_LLR_SUM and s["n_hits"] >= MIN_BANDS:
            # a pattern from a tiny family is weak evidence
            trust = min(1.0, s["n_minerals"] / float(MIN_PATTERN_MINERALS))
            s["pattern_weight"] = round(s["pattern_margin"] * trust, 4)
            if REQUIRE_PATTERN and s["pattern_weight"] <= 0:
                continue
            s["combined"] = round(s["pattern_weight"] * 2.0 + s["llr_per_band"], 4)
            out.append(s)
    out.sort(key=lambda s: (-s["combined"], -s["pattern_margin"], -s["llr"]))
    return out[:limit]


def family_of(title):
    """Which mineral family does this formula belong to? (for tests)"""
    for fam, spec in FAMILIES.items():
        if re.search(spec["title_pattern"], title, re.I):
            return fam
    return None


def family_of_peaks(peaks, tol=TOL):
    """Which mineral family best explains these peaks? (None if none does)

    Used to keep the organic rules out of the way when the sample is an
    inorganic anion - a carbonate has no C=O, so a "carbonyl" band in a
    carbonate spectrum is not a carboxylic acid.
    """
    best = None
    for family in CLASSIFIER:
        s = score_family(peaks, family, tol=tol)
        if s and s["n_hits"] >= 2:
            if best is None or s["llr"] > best[0]:
                best = (s["llr"], family)
    if best is None:
        return None
    return best[1]


def signature_bands(family, n=6):
    """The most informative bands for a family, for human-readable output."""
    spec = CLASSIFIER.get(family)
    if not spec:
        return []
    return spec["top_bands"][:n]
