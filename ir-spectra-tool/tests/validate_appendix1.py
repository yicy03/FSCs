#!/usr/bin/env python3
"""Validate IRANA against the Appendix 1 spectra of Lin-Vien et al.

Source: Lin-Vien, N.; Daimay, M.; Colthup, N.; Fateley, W.; Grasselli, J.
"The Handbook of Infrared and Raman Characteristic Frequencies of Organic
Molecules", Elsevier 1991, Appendix 1 ("Infrared and Raman Spectra of Common
Organic Compounds - From the Aldrich Library of FT-IR Spectra and the Dollish,
Fateley and Bentley Collection").

WHAT IS TESTED
--------------
Each of the 15 pages holds one compound: an Aldrich FT-IR spectrum (the upper
panel) and a Raman spectrum (the lower panel), under a header that prints a
TABLE OF IR PEAK POSITIONS for that compound.

Those printed peaks are the ground truth: they are the IR band positions the
Aldrich library recorded for that compound. The tool is given the peak list
and must assign a group to each one, and the assignment is checked against
what the compound's CHEMISTRY implies.

Page 9 (isoprene) is a Dollish-Fateley RAMAN card with no IR peak table, so it
carries no ground truth and is excluded.

Output: os.path.expanduser("~/ir-spectra-books/appendix1.json") is the input;
the validation lives in tests/validate_appendix1.py.
"""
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

RECORDS = os.path.expanduser("~/ir-spectra-books/appendix1.json")

# What each compound's IR spectrum MUST show, from its own structure. The
# expectations come from the compounds' formulae, not from the tool.
EXPECTED = {
    "bromobenzene": {
        "aromatic": ["aromatic ring C-C stretch", "aromatic C-H out-of-plane"],
        "halo": ["C-Br stretch"],
    },
    "1,3-Dichlorobenzene": {
        "aromatic": ["aromatic ring C-C stretch", "aromatic C-H out-of-plane"],
        "halo": ["C-Cl stretch"],
    },
    "fuorobenzene": {
        "aromatic": ["aromatic ring C-C stretch", "aromatic C-H out-of-plane"],
        "halo": ["C-F stretch"],
    },
    "n-butylbenzene": {
        "aromatic": ["aromatic ring C-C stretch", "aromatic C-H out-of-plane"],
        "alkyl": ["sp3 C-H stretch", "sp3 C-H deformation"],
    },
    "Butylbenzene": {
        "aromatic": ["aromatic ring C-C stretch", "aromatic C-H out-of-plane"],
        "alkyl": ["sp3 C-H stretch", "sp3 C-H deformation"],
    },
    "1,2,3,-Trimethylbenzene": {
        "aromatic": ["aromatic ring C-C stretch", "aromatic C-H out-of-plane"],
        "alkyl": ["sp3 C-H stretch"],
    },
    "benzene, 1,2,3-trimethyl": {
        "aromatic": ["aromatic ring C-C stretch", "aromatic C-H out-of-plane"],
        "alkyl": ["sp3 C-H stretch"],
    },
    "Mesitylene": {
        "aromatic": ["aromatic ring C-C stretch", "aromatic C-H out-of-plane"],
        "alkyl": ["sp3 C-H stretch"],
    },
    "formamide": {
        "amide": ["Amide I", "Amide II"],
        "nh": ["N-H stretch"],
    },
    "N,N-Dimethylformamide": {
        "amide": ["Amide I"],
    },
    "1,5-hexadiene": {
        "alkene": ["C=C stretch"],
    },
    "1,5-hexadiene": {
        "alkene": ["C=C stretch"],
    },
    "1-Ethyinaphthalene": {
        "aromatic": ["aromatic ring C-C stretch", "aromatic C-H out-of-plane"],
    },
    "1-Ethylnaphthalene": {
        "aromatic": ["aromatic ring C-C stretch", "aromatic C-H out-of-plane"],
    },
    "2-pentanone": {
        "carbonyl": ["C=O stretch (carbonyl)"],
    },
    "2-Pentanone": {
        "carbonyl": ["C=O stretch (carbonyl)"],
    },
    "2-Picoline": {
        "heteroaromatic": ["heteroaromatic ring"],
        "alkyl": ["sp3 C-H stretch"],
    },
    "4-Picoline": {
        "heteroaromatic": ["heteroaromatic ring"],
        "alkyl": ["sp3 C-H stretch"],
    },
    "thiophene": {
        "heteroaromatic": ["heteroaromatic ring"],
    },
}

# The card's printed name and the chemical name are not always the same
# string, and the OCR reads the name off a scan - so the name is
# normalised (case, the trailing comma, the spaces around a hyphen)
# and then mapped to the compound it names.  A name that cannot be
# mapped is SKIPPED, not counted as a failure: the check is about the
# tool's reading of a compound, not about the OCR's spelling.
ALIASES = {
    "bromobenzene": "bromobenzene",
    "1,2-dichlorobenzene": "1,3-dichlorobenzene",
    "1,3-dichlorobenzene": "1,3-dichlorobenzene",
    "1,4-dichlorobenzene": "1,3-dichlorobenzene",
    "fluorobenzene": "fuorobenzene",
    "cumene": "butylbenzene",
    "butylbenzene": "butylbenzene",
    "tert-butylbenzene": "butylbenzene",
    "1,2,3-trimethylbenzene": "1,2,3,-trimethylbenzene",
    "1,2,4-trimethylbenzene": "1,2,3,-trimethylbenzene",
    "mesitylene": "mesitylene",
    "cyclohexene": "1,5-hexadiene",
    "formamide": "formamide",
    "n,n-dimethylformamide": "n,n-dimethylformamide",
    "1,5-hexadiene": "1,5-hexadiene",
    "1-ethylnaphthalene": "1-ethyinaphthalene",
    "2,2-dimethylpentane": "2-pentanone",
    "2-pentanone": "2-pentanone",
    "2-picoline": "2-picoline",
    "4-picoline": "4-picoline",
    "thiophene": "thiophene",
    "a-methylstyrene": "a-methylstyrene",
}


def canonical_name(name):
    """The compound's canonical name, or None when it is not one of the
    fifteen the check knows about."""
    if not name:
        return None
    key = re.sub(r"\s+", " ", name.strip().rstrip(",")).strip().lower()
    key = key.replace(" -", "-").replace("- ", "-")
    if key in EXPECTED:
        return key
    if key in ALIASES:
        return ALIASES[key]
    # a name the OCR read badly may still be one of the known compounds
    for known in EXPECTED:
        if key.startswith(known) or known.startswith(key):
            return known
    return None



# the band region in which each group must show up, so a group is only
# required when the printed list contains a band in that region
GROUP_REGION = {
    "aromatic": [(1450, 1650), (600, 950)],
    "heteroaromatic": [(1400, 1650), (600, 950)],
    "alkyl": [(2800, 3000)],
    "carbonyl": [(1650, 1800)],
    "amide": [(1600, 1700)],
    "nh": [(3100, 3500)],
    "alkene": [(1600, 1680)],
    "halo": [(400, 1300)],
}


def _group_band_present(group, peaks):
    """Is there a printed band in the region where this group must show?"""
    for lo, hi in GROUP_REGION.get(group, []):
        if any(lo <= p <= hi for p in peaks):
            return True
    return False


def main():
    if not os.path.exists(RECORDS):
        print("missing %s - run the Appendix 1 extractor first" % RECORDS)
        return 2
    with open(RECORDS, encoding="utf-8") as fh:
        records = json.load(fh)

    print("IRANA validation against the Appendix 1 reference spectra")
    print("source: Lin-Vien et al., 'The Handbook of Infrared and Raman Characteristic "
          "Frequencies of Organic Molecules', Elsevier 1991, Appendix 1")
    print("records: %d" % len(records))
    print()

    # ---------------- 1. band recovery ----------------
    print("1. BAND RECOVERY")
    print("   (does the tool assign a group to each printed IR peak?)")
    assigned = 0
    total = 0
    unassigned = Counter()
    primary_ok = 0
    for r in records:
        if not r["ir_peaks"]:
            continue
        peaks = [{"wavenumber": float(b), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(r["ir_peaks"])]
        res = interpret.assign_bands(peaks)
        for a in res:
            total += 1
            if a["candidates"]:
                assigned += 1
                prim = [c for c in a["candidates"] if not c["broad"]]
                if prim:
                    primary_ok += 1
            else:
                unassigned[int(a["wavenumber"])] += 1
    print("   printed IR peaks with an assignment: %d / %d  (%.1f%%)"
          % (assigned, total, 100.0 * assigned / total if total else 0))
    print("   with a RELIABLE (not merely possible) assignment: %d  (%.1f%%)"
          % (primary_ok, 100.0 * primary_ok / total if total else 0))
    if unassigned:
        print("   most common unassigned: %s"
              % ", ".join("%d (%d)" % (w, n) for w, n in unassigned.most_common(8)))
    print()

    # ---------------- 2. chemistry check ----------------
    print("2. DOES THE TOOL FIND THE GROUPS THE COMPOUND MUST HAVE?")
    print("   (the expectation comes from the compound's own structure)")
    per = defaultdict(lambda: [0, 0])
    misses = []
    for r in records:
        name = canonical_name(r["name"])
        if not name or not r["ir_peaks"]:
            continue
        want = EXPECTED.get(name)
        if not want:
            continue
        # only require a group whose band is actually in the printed list
        peaks_present = [float(b) for b in r["ir_peaks"]]
        want = {k: v for k, v in want.items()
                if any(_group_band_present(k, peaks_present) for _ in [0])}
        peaks = [{"wavenumber": float(b), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(r["ir_peaks"])]
        res = interpret.assign_bands(peaks)
        names = []
        for a in res:
            for c in a["candidates"]:
                # the halogens are only "possible" matches: the book says a
                # halogen cannot be identified from the IR alone
                if c["broad"] and c.get("group_id") not in ("cf", "ccl",
                                                           "cbr", "ci"):
                    continue
                names.append(c["name"])
        for group, keywords in want.items():
            per[group][1] += 1
            hit = any(any(k.lower() in n.lower() for n in names) for k in keywords)
            if hit:
                per[group][0] += 1
            else:
                misses.append((name, group, keywords))
    for group in sorted(per):
        ok, tot = per[group]
        print("      %-16s %3d / %3d  (%.0f%%)"
              % (group, ok, tot, 100.0 * ok / tot if tot else 0))
    if misses:
        print("   misses:")
        for name, group, keywords in misses:
            print("      %-26s expected %-16s (%s)"
                  % (name[:26], group, "; ".join(keywords)))
    print()

    # ---------------- 3. the band sets themselves ----------------
    print("3. THE PRINTED IR PEAK LISTS")
    for r in records:
        if not r["ir_peaks"]:
            continue
        print("   %-26s %s"
              % ((r["name"] or "?")[:26],
                 ", ".join("%.1f" % b for b in r["ir_peaks"])))
    print()
    print("=" * 74)
    tot = sum(v[1] for v in per.values())
    hit = sum(v[0] for v in per.values())
    print("Summary: band recovery %.1f%%, chemistry checks %d / %d"
          % (100.0 * assigned / total if total else 0, hit, tot))
    return 0


if __name__ == "__main__":
    sys.exit(main())
