#!/usr/bin/env python3
"""Validate the mineral classifier against the chemical formula.

The book's chapter code letters are chapter-based (the "S" chapter covers
sulphides, sulphates, sulphites, arsenates and vanadates alike), so they are
not a family label. The CHEMICAL FORMULA is the ground truth: a mineral whose
formula contains SO4 is a sulphate, PO4 a phosphate, and so on.

This is the honest test of whether IRANA can name the anion.
"""
import argparse
import json
import os
import re
import sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import minerals as mineral_mod   # noqa: E402

SPECTRA = os.path.expanduser("~/ir-spectra-books/mineral_spectra.json")

# formula substring -> family (first match wins; order matters)
FORMULA_FAMILY = [
    (r"SO4", "sulphate"),
    (r"SO3", "sulphate"),          # the book groups sulphites with sulphates
    (r"PO4", "phosphate"),
    (r"CO3", "carbonate"),
    (r"BO\d|B\dO", "borate"),
    (r"NO3", "nitrate"),
    (r"VO4", "vanadate"),
    (r"AsO4", "arsenate"),
    (r"CrO4", "chromate"),
    (r"WO4", "tungstate"),
    (r"SiO\d|SiO\)|SiO4", "silicate"),
    (r"Cl\d", "chloride"),
    (r"(?<![A-Za-z])F\d", "fluoride"),
]


def true_family(spectrum):
    """The mineral family implied by the chemical formula.

    The formula is the ground truth, and the extractor stores it in its
    own field.  The older form - the formula inside the title, in
    parentheses - is still accepted, so a hand-made record keeps
    working.
    """
    formula = spectrum.get("formula") or ""
    if not formula:
        title = spectrum.get("title") or ""
        m = re.search(r"\(([^()]*)\)", title)
        formula = m.group(1) if m else title
    for pat, fam in FORMULA_FAMILY:
        if re.search(pat, formula):
            return fam
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()

    # the ground truth may not have been extracted on this machine: the
    # check is then SKIPPED, not failed - and never a crash
    if not os.path.exists(SPECTRA):
        print("missing %s - run tests/extract_minerals.py first" % SPECTRA)
        return 2
    with open(SPECTRA, encoding="utf-8") as fh:
        spectra = json.load(fh)
    if args.limit:
        spectra = spectra[:args.limit]

    print("Mineral-family classification vs the CHEMICAL FORMULA")
    print("source: Chukanov et al., 'IR Spectra of Minerals and Related "
          "Compounds, and Reference Samples' Data' (Springer)")
    print()

    per = defaultdict(lambda: [0, 0])
    confusions = Counter()
    top3 = 0
    tried = 0
    for s in spectra:
        fam = true_family(s)
        if not fam or fam not in mineral_mod.CLASSIFIER:
            continue
        tried += 1
        peaks = [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(s["bands"])]
        res = mineral_mod.identify(peaks, limit=3)
        per[fam][1] += 1
        if res and res[0]["family"] == fam:
            per[fam][0] += 1
            top3 += 1
        elif fam in [r["family"] for r in res]:
            top3 += 1
        elif res:
            confusions[(fam, res[0]["family"])] += 1

    total_ok = sum(v[0] for v in per.values())
    total = sum(v[1] for v in per.values())
    print("minerals with a formula-derived family: %d" % total)
    print("top-1 correct: %d  (%.1f%%)" % (total_ok, 100.0 * total_ok / total))
    print("family in the top 3: %d  (%.1f%%)" % (top3, 100.0 * top3 / total))
    print()
    for fam in sorted(per):
        ok, tot = per[fam]
        print("   %-11s %4d / %4d  (%.0f%%)"
              % (fam, ok, tot, 100.0 * ok / tot if tot else 0))
    if confusions:
        print()
        print("most common confusions:")
        for (a, b), c in confusions.most_common(8):
            print("   %-11s -> %-11s %d times" % (a, b, c))


if __name__ == "__main__":
    main()
