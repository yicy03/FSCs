#!/usr/bin/env python3
"""Patch the knowledge base: the amide's acid exclusion needs the DIMER band.

THE DEFECT
----------
The amide rule excluded itself when the spectrum carried the signature of
"a carboxylic acid", and that signature was ONE window: 2550-3100 cm^-1.
Mayo Ch. 6 IV.B describes the acid's O-H as running "from about 2500 to
3300 cm^-1" - a window that also holds every C-H stretch.  So a spectrum
with a C-H band at 2881 and an amide carbonyl was read as an acid and the
amide was dropped: the printed formamide spectrum (1682, 1604) came back
with no amide at all.

The ketone rule already excludes itself by the acid's TWO-band signature -
the broad O-H AND the ~950 cm^-1 dimer band ("The band occurs ONLY for
the dimer", Mayo Ch. 6 IV.B).  The amide rule now uses the same
signature, which is the book's own test for an acid.

WHAT THIS DOES NOT CHANGE
-------------------------
The acid's own rules are untouched, so an acid is still read as an acid;
only the amide's false exclusion is removed.
"""
import json
import os
import sys

KB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                  "data", "group_frequencies.json")

NOTE = ("Mayo Ch. 6 IV.B: a carboxylic acid is identified by its C=O "
        "together with its characteristic VERY broad O-H stretch, which "
        "runs from about 2500 to 3300 cm^-1 with its maximum near 3000, "
        "AND by the 'dimer band' near 950 cm^-1 - 'The band occurs ONLY "
        "for the dimer'.  The O-H window alone is not the acid: it also "
        "holds every C-H stretch, and a spectrum with a C-H band at 2881 "
        "and an amide carbonyl was being read as an acid, so the amide "
        "was dropped (the printed formamide spectrum has its amide at "
        "1682 and 1604).  The acid is therefore excluded by the acid's "
        "TWO-BAND signature, the same one the ketone rule uses.")


def main():
    with open(KB, encoding="utf-8") as fh:
        kb = json.load(fh)
    changed = 0
    for group in kb["groups"]:
        if group["id"] != "amide_I":
            continue
        for rng in group.get("ranges", []):
            sig = rng.get("exclude_signature")
            if not sig:
                continue
            if sig.get("bands") != [[2550, 3100]]:
                continue
            sig["bands"] = [[2900, 3200], [930, 960]]
            sig["name"] = "the carboxylic acid dimer"
            sig["note"] = NOTE
            sig["min_relative"] = 0.15
            sig["rules_note"] = (
                "The signature is the acid's TWO-BAND signature, as the "
                "ketone rule uses: the broad O-H envelope AND the ~950 "
                "cm^-1 dimer band.  The O-H window on its own is not the "
                "acid, because it also holds every C-H stretch.")
            changed += 1
    if not changed:
        print("nothing to patch - the signature is already the two-band one")
        return 0
    with open(KB, "w", encoding="utf-8") as fh:
        json.dump(kb, fh, indent=1, ensure_ascii=False)
        fh.write("\n")
    print("patched %d amide range(s)" % changed)
    return 0


if __name__ == "__main__":
    sys.exit(main())
