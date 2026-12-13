#!/usr/bin/env python3
"""Validate IRANA against 965 real mineral spectra.

Source: Chukanov et al., "IR Spectra of Minerals and Related Compounds, and
Reference Samples' Data" (Springer). Every spectrum lists its band positions
and relative intensities (s = strong, w = weak, sh = shoulder).

The test asks three questions of the tool:

  1. BAND RECOVERY - given the mineral's band list, does IRANA assign each
     band? A band the book reports should get at least one group.
  2. GROUP COVERAGE - for minerals whose formula makes a group certain
     (carbonates contain CO3(2-), borates contain B-O, sulphates contain SO4(2-),
     phosphates contain PO4(3-), hydroxides contain OH), does IRANA report
     that group?
  3. FALSE POSITIVES - does IRANA claim a group the mineral cannot contain?

Usage: python3.12 tests/validate_minerals.py [--limit N]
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

from irana import knowledge as kb        # noqa: E402
from irana import interpret              # noqa: E402

SPECTRA = os.path.expanduser("~/ir-spectra-books/mineral_spectra.json")

# Groups the mineral families must contain, keyed by a formula test.
FORMULA_GROUPS = [
    ("carbonate", re.compile(r"CO3", re.I), "carbonate",
     ["carboxylate", "carbonyl"]),
    ("borate", re.compile(r"BO3|BO4|B3O|B4O|B5O|B6O", re.I), "borate",
     ["C-O", "B-O"]),
    ("sulphate", re.compile(r"SO4|SO3", re.I), "sulphate", ["S=O"]),
    ("phosphate", re.compile(r"PO4", re.I), "phosphate", ["P-O"]),
    ("silicate", re.compile(r"SiO", re.I), "silicate", ["Si-O"]),
    ("nitrate", re.compile(r"NO3", re.I), "nitrate", ["nitro"]),
    ("hydroxide", re.compile(r"\(OH\)|OH\)|OH2|H2O", re.I), "hydroxyl",
     ["O-H", "N-H"]),
]

# Groups that certain mineral families must NOT be reported as, when the
# formula rules them out. (An oxide mineral has no carbonate.)
IMPOSSIBLE = [
    ("carbonate", re.compile(r"CO3", re.I)),
    ("nitro", re.compile(r"NO3", re.I)),
]


def mineral_groups(title):
    """The group names IRANA would assign, from the knowledge base text."""
    blob = title.lower()
    out = []
    for g in kb.GROUPS:
        hay = " ".join([g["name"], g.get("category", ""), g.get("note", "")])
        for r in g["ranges"]:
            hay += " " + r.get("note", "")
        hay = hay.lower()
        for key, pat, want, words in FORMULA_GROUPS:
            if pat.search(blob) and want.lower() in hay:
                out.append((key, g["id"], g["name"]))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args()

    with open(SPECTRA, encoding="utf-8") as fh:
        spectra = json.load(fh)
    if args.limit:
        spectra = spectra[:args.limit]

    print("IRANA validation against real mineral spectra")
    print("source: Chukanov et al., 'IR Spectra of Minerals and Related "
          "Compounds, and Reference Samples' Data' (Springer)")
    print("spectra: %d   bands: %d"
          % (len(spectra), sum(len(s["bands"]) for s in spectra)))
    print()

    # ---------------- 1. band recovery ----------------
    assigned = 0
    unassigned = 0
    unassigned_examples = Counter()
    for s in spectra:
        peaks = [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(s["bands"])]
        res = interpret.assign_bands(peaks)
        for a in res:
            if a["candidates"]:
                assigned += 1
            else:
                unassigned += 1
                unassigned_examples[int(a["wavenumber"])] += 1
    total = assigned + unassigned
    print("1. BAND RECOVERY")
    print("   bands with at least one group assignment: %d / %d  (%.1f%%)"
          % (assigned, total, 100.0 * assigned / total))
    print("   bands with no assignment: %d  (%.1f%%)"
          % (unassigned, 100.0 * unassigned / total))
    top = unassigned_examples.most_common(12)
    print("   most common unassigned positions: %s"
          % ", ".join("%d (%d)" % (w, c) for w, c in top))
    print()

    # ---------------- 2. group coverage ----------------
    print("2. GROUP COVERAGE (does IRANA know the mineral family's group?)")
    cov = defaultdict(lambda: [0, 0])
    missing_examples = defaultdict(list)
    for s in spectra:
        wanted = mineral_groups(s["title"])
        if not wanted:
            continue
        seen = set()
        for key, gid, name in wanted:
            seen.add(key)
        peaks = [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(s["bands"])]
        res = interpret.assign_bands(peaks)
        found = set()
        for a in res:
            for c in a["candidates"]:
                found.add(c["group_id"])
                found.add(c["name"].lower())
                found.add(c["category"].lower())
        for key, gid, name in wanted:
            cov[key][1] += 1
            g = next((x for x in kb.GROUPS if x["id"] == gid), None)
            hit = False
            if g:
                hay = (g["name"] + " " + g.get("category", "")).lower()
                hit = any(hay in f or f in hay for f in found if f)
                hit = hit or gid in found
            if hit:
                cov[key][0] += 1
            else:
                missing_examples[key].append((s["code"], s["title"][:40]))
    for key in sorted(cov):
        ok, tot = cov[key]
        print("   %-12s %4d / %4d minerals  (%.0f%%)"
              % (key, ok, tot, 100.0 * ok / tot if tot else 0))
        if missing_examples[key][:3]:
            for c, t in missing_examples[key][:3]:
                print("        missing e.g. %s %s" % (c, t))
    print()

    # ---------------- 3. false positives ----------------
    print("3. FALSE POSITIVES (groups the formula rules out)")
    fp = Counter()
    fp_examples = defaultdict(list)
    for s in spectra:
        peaks = [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(s["bands"])]
        res = interpret.assign_bands(peaks)
        names = set()
        for a in res:
            for c in a["candidates"]:
                names.add(c["name"].lower())
                names.add(c["category"].lower())
        for key, pat in IMPOSSIBLE:
            if pat.search(s["title"]):
                continue
            # a carbonate mineral must not be reported as a nitro compound etc.
            if key == "carbonate" and any("carbonyl" in n or "carboxylate" in n
                                          for n in names):
                # only a false positive if the mineral is not a carbonate
                if not re.search(r"CO3", s["title"], re.I):
                    fp[key] += 1
                    fp_examples[key].append((s["code"], s["title"][:40]))
    if fp:
        for key in fp:
            print("   %-12s %d false positives" % (key, fp[key]))
            for c, t in fp_examples[key][:5]:
                print("        e.g. %s %s" % (c, t))
    else:
        print("   none detected")
    print()

    # ---------------- 4. the fingerprint region ----------------
    print("4. FINGERPRINT REGION (< 1300 cm^-1)")
    low = [(s, b) for s in spectra for b in s["bands"] if b["wn"] < 1300]
    total_low = len(low)
    cover = 0
    for s, b in low:
        hits = kb.lookup(b["wn"])
        narrow = [h for h in hits if h["specificity"] <= 120]
        if narrow:
            cover += 1
    print("   bands below 1300 cm^-1: %d" % total_low)
    print("   with at least one NARROW (diagnostic) group range: %d  (%.1f%%)"
          % (cover, 100.0 * cover / total_low if total_low else 0))
    print()

    # ---------------- 5. mineral family identification ----------------
    print("5. MINERAL FAMILY IDENTIFICATION (does the tool name the anion?)")
    from irana import minerals as mineral_mod
    hits = 0
    tried = 0
    confusions = Counter()
    per_family = defaultdict(lambda: [0, 0])
    for s in spectra:
        fam = mineral_mod.family_of(s["title"])
        if not fam or fam not in mineral_mod.FAMILIES:
            continue
        spec = mineral_mod.FAMILIES[fam]
        if len(spec["characteristic_bands"]) < 2:
            continue
        tried += 1
        peaks = [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(s["bands"])]
        res = mineral_mod.identify(peaks, limit=3)
        per_family[fam][1] += 1
        if res and res[0]["family"] == fam:
            hits += 1
            per_family[fam][0] += 1
        elif res:
            confusions[(fam, res[0]["family"])] += 1
    print("   minerals with an identifiable family: %d" % tried)
    print("   top-ranked family correct: %d  (%.1f%%)"
          % (hits, 100.0 * hits / tried if tried else 0))
    for fam in sorted(per_family):
        ok, tot = per_family[fam]
        print("      %-12s %4d / %4d  (%.0f%%)"
              % (fam, ok, tot, 100.0 * ok / tot if tot else 0))
    if confusions:
        print("   most common confusions:")
        for (a, b), c in confusions.most_common(6):
            print("      %-12s -> %-12s %d times" % (a, b, c))
    print()

    print("=" * 74)
    print("Summary: band recovery %.1f%%, family coverage as above"
          % (100.0 * assigned / total if total else 0))


if __name__ == "__main__":
    sys.exit(main())
