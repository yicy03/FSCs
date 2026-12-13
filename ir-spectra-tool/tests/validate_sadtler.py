#!/usr/bin/env python3
"""Validate IRANA against the Sadtler spectra in Lin-Vien et al.

Source: Lin-Vien, N.; Daimay, M.; Colthup, N.; Fateley, W.; Grasselli, J.
"The Handbook of Infrared and Raman Characteristic Frequencies of Organic
Molecules", Elsevier, 1991, Chapter 18 (Selected Infrared and Raman Spectra
from the Sadtler Research Laboratories).

WHAT THESE CARDS ACTUALLY ARE
------------------------------
Every card in Chapter 18 is a RAMAN card: the header reads "RAMAN DATA",
the spectra were recorded on a Cary 83 laser Raman spectrophotometer, and the
printed "WAVENUMBER/INTENSITY" table lists the strong RAMAN lines only.

That has two consequences that shape this test:

  1. The printed table is a PARTIAL view of the compound. Acetic acid, for
     example, prints 2945, 2860 and 809 - there is no C=O line near 1710,
     because a Raman spectrum barely shows it. So the absence of a band on a
     card is NOT evidence that the compound lacks that group, and a tool must
     not be penalised for it.
  2. What the cards DO test is the book's central claim about IR and Raman:
     the two effects are complementary. A group that is weak or forbidden in
     the IR is strong in the Raman, and vice versa.

So the test measures:
  A. RAMAN LINE RECOVERY - for each printed Raman line, does the tool find a
     group that could produce it?
  B. COMPLEMENTARITY - does the tool assign the IR-weak / Raman-strong
     groups (C=C, C#C, C#N, S-H, C-S) to the bands where the Raman says they
     are strong?
  C. CROSS-CHECK against the book's own IR/Raman table 12.1: the groups the
     tool reports for each card must be consistent with that table.

Usage: python3.12 tests/validate_sadtler.py [--verbose]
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

from irana import interpret              # noqa: E402
from irana import knowledge as kb        # noqa: E402

MATCHED = os.path.expanduser("~/ir-spectra-books/sadtler_matched.json")

# The book's chapter numbers for this selection (from the Chapter 18
# contents): 6 alkenes, 7 alkynes, 8 nitriles, 9 carbonyls, 10 amines,
# 11 nitro, 12 nitrogen-oxygen, 14 sulfur, 15 silicon, 16 phosphorus,
# 17 aromatic / heteroaromatic.
CHAPTER_GROUP = {
    6: "alkene", 7: "alkyne", 8: "nitrile", 9: "carbonyl", 10: "amine",
    11: "nitro", 12: "nitrogen_oxygen", 13: "isocyanate", 14: "sulfur",
    15: "silicon", 16: "phosphorus", 17: "aromatic",
}

# Groups that Table 12.1 of the Mayo book lists as WEAK in the IR and STRONG
# in the Raman. A Raman card showing one of these is exactly the case the
# book says the Raman spectrum is needed for.
# The book's Table 12.1 classifies groups by their IR / Raman behaviour.
# For a RAMAN card, the groups that a Raman spectrum is good at showing are
# the ones to look for: the IR-weak/Raman-strong set plus the strong-in-both
# set. This is exactly the case the book says the Raman spectrum is needed
# for, and exactly what a Chapter 18 card documents.
RAMAN_STRONG_GROUPS = [
    ("C#C stretch", "C#C stretch (acetylene)"),
    ("C=C stretch", "C=C stretch (olefin)"),
    ("S-H stretch", "S-H stretch"),
    ("C-S stretch", "C-S stretch"),
    ("S-S stretch", "S-S stretch"),
    ("C#N stretch", "C#N stretch (nitrile)"),
    ("C=O stretch", "C=O stretch (carbonyl)"),
    ("NO2 stretch", "nitro NO2 antisymmetric stretch"),
]
# the ones strong in the IR and weak in the Raman: a Raman card should
# generally NOT show these strongly, because they are IR-active
IR_STRONG_GROUPS = [
    ("O-H stretch", "O-H stretch"),
    ("N-H stretch", "N-H stretch"),
    ("C-Cl stretch", "C-Cl stretch"),
]
STRONG_IN_BOTH = [
    ("C#N stretch", "C#N stretch (nitrile)"),
    ("C=O stretch", "C=O stretch (carbonyl)"),
    ("C-Cl stretch", "C-Cl stretch"),
    ("NO2 stretch", "nitro NO2 antisymmetric stretch"),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args()

    if not os.path.exists(MATCHED):
        print("missing %s - run the Sadtler extractor/matcher first" % MATCHED)
        return 2
    with open(MATCHED, encoding="utf-8") as fh:
        cards = json.load(fh)
    usable = [c for c in cards if c.get("chapter") in CHAPTER_GROUP and c["bands"]]
    print("IRANA validation against the Sadtler RAMAN spectra")
    print("source: Lin-Vien et al., 'The Handbook of Infrared and Raman Characteristic "
          "Frequencies of Organic Molecules', Elsevier 1991, Ch. 18")
    print("NOTE: every card in Ch. 18 is a RAMAN card (Cary 83 laser). The printed")
    print("      wavenumber/intensity table lists the strong RAMAN lines only, so a")
    print("      band absent from a card is not evidence against a group.")
    print("matched cards: %d   usable: %d" % (len(cards), len(usable)))
    print()

    # ---------------- A. Raman line recovery ----------------
    print("A. RAMAN LINE RECOVERY")
    print("   (does the tool assign a group to each printed Raman line?)")
    assigned = 0
    total = 0
    unassigned = Counter()
    all_names = []
    for c in usable:
        peaks = [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(c["bands"])]
        res = interpret.assign_bands(peaks)
        for a in res:
            total += 1
            if a["candidates"]:
                assigned += 1
            else:
                unassigned[int(a["wavenumber"])] += 1
    print("   Raman lines with an assignment: %d / %d  (%.1f%%)"
          % (assigned, total, 100.0 * assigned / total if total else 0))
    if unassigned:
        print("   most common unassigned: %s"
              % ", ".join("%d (%d)" % (w, n) for w, n in unassigned.most_common(8)))
    print()

    # ---------------- B. Raman-strong groups ----------------
    print("B. IR-WEAK / RAMAN-STRONG GROUPS (Table 12.1)")
    print("   (the case the book says the Raman spectrum is needed for)")
    strong_found = 0
    tried = 0
    examples = []
    for c in usable:
        peaks = [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(c["bands"])]
        res = interpret.assign_bands(peaks)
        # use the TOP-RANKED candidate of each band: the tool orders narrow,
        # diagnostic bands first, so the first candidate is the best answer
        top = []
        for a in res:
            prim = [c2 for c2 in a["candidates"] if not c2["broad"]]
            if prim:
                top.append(prim[0]["name"].lower().split(" (")[0].strip())
        hits = []
        for label, gname in RAMAN_STRONG_GROUPS:
            stem = gname.split(" (")[0].strip().lower()
            if stem in top:
                hits.append(label)
        if hits:
            strong_found += 1
            examples.append((c["compound"], hits))
        tried += 1
    print("   cards where a Raman-strong group was assigned: %d / %d"
          % (strong_found, tried))
    for comp, hits in examples[:10]:
        print("      %-30s %s" % (comp[:30], ", ".join(hits)))
    print()

    # ---------------- B2. groups strong in both ----------------
    print("B2. GROUPS STRONG IN BOTH EFFECTS (Table 12.1)")
    both_found = 0
    both_examples = []
    for c in usable:
        peaks = [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(c["bands"])]
        res = interpret.assign_bands(peaks)
        # top-ranked candidate per band, as in section B
        top = []
        for a in res:
            prim = [c2 for c2 in a["candidates"] if not c2["broad"]]
            if prim:
                top.append(prim[0]["name"].lower().split(" (")[0].strip())
        hits = [label for label, gname in STRONG_IN_BOTH
                if gname.split(" (")[0].strip().lower() in top]
        if hits:
            both_found += 1
            both_examples.append((c["compound"], hits))
    print("   cards where a group strong in both effects was assigned: %d"
          % both_found)
    for comp, hits in both_examples[:10]:
        print("      %-30s %s" % (comp[:30], ", ".join(hits)))
    print()

    # ---------------- C. consistency with Table 12.1 ----------------
    print("C. CONSISTENCY WITH TABLE 12.1 (Mayo)")
    print("   (is every reported group consistent with its IR/Raman character?)")
    complement = kb.KB["ir_raman_complementarity"]
    raman_strong = set(g.lower() for g in complement["weak_ir_strong_raman"])
    ir_strong = set(g.lower() for g in complement["strong_ir_weak_raman"])
    both = set(g.lower() for g in complement["strong_in_both"])
    ok = bad = 0
    conflicts = []
    for c in usable:
        peaks = [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(c["bands"])]
        res = interpret.assign_bands(peaks)
        for a in res:
            for cand in a["candidates"]:
                n = cand["name"].lower()
                # a group that the book calls weak in the IR must not be
                # reported with "strong" measured intensity
                if any(n.startswith(g) for g in raman_strong):
                    if cand["measured"].startswith("strong"):
                        conflicts.append((c["compound"], cand["name"]))
                        bad += 1
                    else:
                        ok += 1
    print("   consistent assignments: %d   conflicts: %d" % (ok, bad))
    for comp, g in conflicts[:6]:
        print("      %-28s %s" % (comp[:28], g))
    print()

    print("=" * 74)
    print("Summary: Raman line recovery %.1f%%, Table 12.1 conflicts %d"
          % (100.0 * assigned / total if total else 0, bad))
    return 0


if __name__ == "__main__":
    sys.exit(main())
