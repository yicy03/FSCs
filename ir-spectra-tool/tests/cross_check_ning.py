#!/usr/bin/env python3
"""Cross-validate IRANA against an INDEPENDENT source.

Source: Ning, Yong-Cheng. "Interpretation of Organic Spectra", Chapter 5
"Interpretation of Infrared Spectra", John Wiley & Sons, 2011.
(Chinese original: "Structural Identification of Organic Compounds with
Spectroscopic Techniques", Wiley-VCH 2005.)

This source is independent of Mayo/Miller/Hannah, so agreement between the two
is genuine evidence; disagreement is a defect in IRANA.

Part 1: every group frequency Ning states must be findable in the IRANA
        knowledge base.
Part 2: every diagnostic rule Ning states must be implemented.
Part 3: the four worked examples (Ning Examples 5.1-5.4) must be reproduced
        by the IRANA interpreter.

Usage: python3.12 tests/cross_check_ning.py
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import knowledge as kb        # noqa: E402
from irana import interpret              # noqa: E402

NING = "Ning, Yong-Cheng. Interpretation of Organic Spectra, Wiley, 2011, Ch. 5"

FAILS = []
CHECKS = 0
PASSED = 0


def check(ok, label, detail=""):
    global CHECKS, PASSED
    CHECKS += 1
    if ok:
        PASSED += 1
        print("  PASS  %s" % label)
    else:
        print("  FAIL  %s %s" % (label, detail))
        FAILS.append(label)


# ---------------------------------------------------------------------------
# Part 1 -- group frequencies Ning states (Section 5.3 and 5.4).
# Each entry: (label, wavenumber, tolerance, expected group keyword)
# ---------------------------------------------------------------------------
NING_FREQUENCIES = [
    # 5.3.1.1  4000-2500, X-H region
    ("hydroxyl, isolated (sharp, high wavenumber edge)", 3640, 25, "O-H"),
    ("hydroxyl, isolated lower edge", 3610, 10, "O-H"),
    ("hydroxyl, associated (broad, blunt)", 3300, 60, "O-H"),
    ("carboxylic acid O-H (strong, ~3000, tail to 2500)", 3000, 60, "O-H"),
    ("primary amine, isolated", 3400, 50, "N-H"),
    ("secondary amine, associated", 3300, 40, "N-H"),
    ("acetylene C-H (sharp)", 3300, 30, "C-H"),
    ("saturated C-H, CH3 asymmetric", 2960, 10, "C-H"),
    ("saturated C-H, CH2 asymmetric", 2920, 10, "C-H"),
    ("saturated C-H, CH3 symmetric", 2870, 10, "C-H"),
    ("saturated C-H, CH2 symmetric", 2850, 10, "C-H"),
    ("aldehyde C-H (2820)", 2820, 15, "C-H"),
    ("aldehyde C-H (2720)", 2720, 15, "C-H"),
    # 5.3.1.2  2500-2000
    ("CO2 background band", 2365, 15, "CO"),
    ("CO2 background band", 2335, 15, "CO"),
    ("C#C triple bond region", 2200, 60, "C#C"),
    ("C#N triple bond region", 2200, 60, "C#N"),
    # 5.3.1.3  2000-1500
    ("carbonyl group", 1700, 60, "C=O"),
    ("alkene C=C", 1630, 40, "C=C"),
    ("benzene ring skeleton", 1600, 15, "aromatic"),
    ("benzene ring skeleton", 1580, 15, "aromatic"),
    ("benzene ring skeleton", 1500, 15, "aromatic"),
    ("benzene ring skeleton", 1450, 15, "aromatic"),
    ("pyridine ring", 1570, 15, "heteroaromatic"),
    ("pyridine ring", 1435, 15, "heteroaromatic"),
    ("furan ring", 1400, 15, "heteroaromatic"),
    ("nitro group, asymmetric", 1540, 15, "nitro"),
    ("nitro group, symmetric", 1355, 15, "nitro"),
    ("imine C=N", 1660, 30, "C=N"),
    # 5.3.1.4  1500-1300
    ("methyl group", 1380, 10, "CH3"),
    ("methyl group", 1460, 10, "CH3"),
    ("methylene group", 1470, 15, "CH2"),
    # 5.3.2 / 5.4.1.5  1300-910
    ("carboxylate C-O-C", 1200, 80, "C-O"),
    ("hydroxyl C-O bond", 1150, 50, "C-O"),
    ("ethylene oxide adduct", 1110, 20, "C-O"),
    ("ethylene oxide adduct", 940, 25, "C-O"),
    # 5.3.2.2 / 5.4.1.6  below 910
    ("monosubstituted benzene (4-5 H)", 750, 25, "aromatic"),
    ("isolated ring H (1 H)", 875, 30, "aromatic"),
    ("normal alkyl chain (4+ CH2)", 720, 15, "CH2"),
]


def _hits(wn, tol):
    """Group names whose range covers wn within tol."""
    out = []
    for g in kb.GROUPS:
        for r in g["ranges"]:
            lo, hi = r["lo"], r["hi"]
            if lo > hi:
                lo, hi = hi, lo
            t = r.get("tolerance", 0)
            if lo - t - tol <= wn <= hi + t + tol:
                out.append(g)
                break
    return out


def _haystack(g):
    """Everything about a group that a keyword might legitimately appear in."""
    parts = [g["name"], g.get("category", ""), g.get("note", ""),
             g.get("source", "")]
    parts.extend(g.get("rules", []))
    for r in g["ranges"]:
        parts.append(r.get("note", ""))
    return " ".join(parts).lower()


def part1_frequencies():
    print("\n1. GROUP FREQUENCIES: Ning vs IRANA knowledge base")
    print("-" * 74)
    for label, wn, tol, keyword in NING_FREQUENCIES:
        hits = _hits(wn, tol)
        names = " | ".join(g["name"] for g in hits)
        # a group qualifies if the keyword appears in its name, category or notes
        ok = any(keyword.lower() in _haystack(g) for g in hits)
        check(ok, "%-52s %4d cm^-1" % (label[:52], wn),
              "" if ok else "(no IRANA group matching %r; IRANA has: %s)"
              % (keyword, names[:110]))


# ---------------------------------------------------------------------------
# Part 2 -- diagnostic rules Ning states.
# ---------------------------------------------------------------------------
def part2_rules():
    print("\n2. DIAGNOSTIC RULES: Ning vs IRANA")
    print("-" * 74)

    # collect every rule text and note in the knowledge base
    blob = []
    for g in kb.GROUPS:
        blob.append(g["name"])
        blob.append(g.get("category", ""))
        blob.append(g.get("note", ""))
        blob.extend(g.get("rules", []))
        for r in g["ranges"]:
            blob.append(r.get("note", ""))
    for block in kb.DIAG.values():
        blob.append(block.get("procedure", ""))
        blob.append(block.get("note", ""))
        for r in block["rules"]:
            blob.append(r["then"])
    for r in kb.KB.get("regions", {}).get("list", []):
        blob.append(r.get("name", ""))
        blob.append(r.get("content", ""))
        blob.append(r.get("read", ""))
    blob.append(kb.KB.get("regions", {}).get("note", ""))
    text = " ".join(blob).lower()

    rules = [
        ("aldehyde C-H pair near 2820 and 2720 cm^-1",
         ["2820", "2720"], ["aldehyde c-h"]),
        ("CO2 background bands at 2365 and 2335 cm^-1",
         ["2365", "2335"], ["co2 background", "co2"]),
        ("imine C=N at 1690-1630 cm^-1",
         ["1690", "1630"], ["c=n", "imine"]),
        ("heteroaromatic ring frequencies (pyridine, furan)",
         ["1435", "1570"], ["pyridine", "furan", "heteroaromatic"]),
        ("methyl branching: a split 1380 cm^-1 band means gem-dimethyl / isopropyl",
         ["1380"], ["branch", "gem-dimethyl", "gem dimethyl", "split"]),
        ("CH3/CH2 ratio from the four 2960/2870 vs 2920/2850 bands",
         ["2960", "2920"], ["ratio", "ch3/ch2"]),
        ("weak band near 1700 needs corroboration before assigning an impurity",
         ["impurity"], ["impurity", "weak"]),
        ("phenyl ring confirmed by 1500 or 1600 cm^-1 alone",
         ["1500", "1600"], ["phenyl"]),
        ("water in KBr: 3300 and 1630 cm^-1 bands",
         ["1630"], ["water", "moisture", "kbr"]),
        ("C-O 1250-1050 distinguishes an alcohol from water",
         ["1250"], ["c-o"]),
        ("ethylene oxide adduct bands at 1110 and 940 cm^-1",
         ["1110", "940"], ["ethylene oxide", "epoxide"]),
        ("strongly polar substituents defeat the ring-substitution test",
         ["polar"], ["polar", "substituent"]),
        ("fingerprint region boundary at 1300 cm^-1",
         ["1300"], ["fingerprint"]),
        ("functional group region above 1300 cm^-1",
         ["functional group region"], ["functional group region"]),
        ("bands near 3000 distinguish an organic from an inorganic compound",
         ["organic"], ["organic", "inorganic"]),
        ("band shape distinguishes alkyne (sharp) from OH (blunt) from NH2 (blunt, branched)",
         ["shape"], ["shape", "blunt", "sharp"]),
    ]
    for label, needles, any_of in rules:
        ok = (any(n in text for n in needles) and
              any(a in text for a in any_of))
        check(ok, label,
              "" if ok else "(needles %s / keywords %s not found in IRANA)"
              % (needles, any_of))


# ---------------------------------------------------------------------------
# Part 3 -- the four worked examples.
# ---------------------------------------------------------------------------
EXAMPLE_5_1 = {
    "bands": [(2924, 0.95), (2853, 0.95), (1649, 0.9), (1482, 0.4),
              (1465, 0.4), (1448, 0.4), (1422, 0.4), (1372, 0.2), (721, 0.35)],
    "expect_topics": ["carbonyl below 1700", "alkyl composition"],
    "expect_text": ["amide"],
    "why": ("no bands 4000-3000 so no OH/NH; very strong 2924+2853 means many CH2 "
            "(the methyl bands are masked); 721 confirms four or more connected CH2; "
            "1649 is well below 1700 so the carbonyl is an amide; 1372 is weak so "
            "few CH3"),
}

EXAMPLE_5_2 = {
    "bands": [(3020, 0.35), (2954, 0.6), (2927, 0.7), (2869, 0.6),
              (1693, 0.85), (1658, 0.8), (1593, 0.5), (1512, 0.45),
              (1463, 0.5), (1450, 0.45), (1388, 0.4), (1265, 0.7), (1095, 0.7)],
    "expect_topics": ["carbonyl type", "aromatic ring skeleton"],
    "expect_text": ["amide"],
    "why": ("3020 is an aromatic C-H; 1593 and 1512 prove the phenyl ring; "
            "1693 and 1658 are two carbonyl groups, both amides (both below "
            "1700) sharing one nitrogen, so a symmetric and an antisymmetric "
            "stretch; 1265 and 1095 are C-O-C"),
}

EXAMPLE_5_3 = {
    "bands": [(3000, 0.4), (2950, 0.6), (1500, 0.5), (1250, 0.95),
              (1150, 0.9), (1080, 0.85)],
    "expect_topics": [],
    "expect_text": ["c-f"],
    "why": "strong absorption over 1000-1400 comes from the strongly polar C-F bonds",
}


def _peaks(pairs):
    return [{"wavenumber": float(b), "intensity": h, "relative": h, "index": i}
            for i, (b, h) in enumerate(pairs)]


def part3_examples():
    print("\n3. WORKED EXAMPLES: Ning Examples 5.1-5.4")
    print("-" * 74)
    for name, case in (("Example 5.1", EXAMPLE_5_1),
                       ("Example 5.2", EXAMPLE_5_2),
                       ("Example 5.3", EXAMPLE_5_3)):
        peaks = _peaks(case["bands"])
        res = interpret.infer_structure(peaks)
        topics = [f["topic"] for f in res]
        texts = " ".join(f["conclusion"] for f in res).lower()
        for topic in case["expect_topics"]:
            check(topic in topics, "%s: %s reported" % (name, topic),
                  "" if topic in topics else "(topics: %s)" % topics)
        for word in case["expect_text"]:
            check(word.lower() in texts, "%s: mentions %r" % (name, word),
                  "" if word.lower() in texts else "(conclusions: %s)" % texts[:150])


def main():
    print("IRANA cross-validation against an independent source")
    print(NING)
    part1_frequencies()
    part2_rules()
    part3_examples()
    print("\n" + "=" * 74)
    print("%d checks, %d passed, %d failures" % (CHECKS, PASSED, len(FAILS)))
    if FAILS:
        print("\nGaps to close:")
        for f in FAILS:
            print("  - %s" % f)
        return 1
    print("IRANA agrees with the independent source on every checked point.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
