#!/usr/bin/env python3
"""Regression tests against the Appendix 1 reference spectra of Lin-Vien et al.

Source: Lin-Vien, N.; Daimay, M.; Colthup, N.; Fateley, W.; Grasselli, J.
"The Handbook of Infrared and Raman Characteristic Frequencies of Organic
Molecules", Elsevier 1991, Appendix 1.

Each page holds one compound with an Aldrich FT-IR spectrum (upper panel) and a
Raman spectrum (lower panel), under a header that prints a TABLE OF IR PEAK
POSITIONS. Those printed peaks are the ground truth.

The checks here cover the specific behaviours this source established:
  * every printed IR peak gets a group;
  * the groups a compound MUST have are found;
  * the halogens are listed as only POSSIBLE matches - the book says a halogen
    cannot be identified from the IR alone (Mayo Ch. 9);
  * a band in the gap between two named sp3 C-H bands still reads as sp3 C-H;
  * the mineral anion groups do not outrank the organic ones.

Usage: python3.12 tests/test_appendix1.py
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret              # noqa: E402

RECORDS = os.path.expanduser("~/ir-spectra-books/appendix1.json")

FAILS = []
CHECKS = 0


def check(ok, label, detail=""):
    global CHECKS
    CHECKS += 1
    if ok:
        print("  PASS  %s" % label)
    else:
        print("  FAIL  %s %s" % (label, detail))
        FAILS.append(label)


def peaks_of(bands):
    return [{"wavenumber": float(b), "intensity": 0.5, "relative": 0.5, "index": i}
            for i, b in enumerate(bands)]


def top_names(bands, include_possible=False):
    out = []
    for a in interpret.assign_bands(peaks_of(bands)):
        prim = [c for c in a["candidates"] if not c["broad"]]
        for c in prim:
            out.append(c["name"])
        if include_possible:
            for c in a["candidates"]:
                if c["broad"]:
                    out.append(c["name"])
    return out


def main():
    print("IRANA regression tests against the Appendix 1 reference spectra")
    print("source: Lin-Vien et al., 'The Handbook of Infrared and Raman Characteristic "
          "Frequencies of Organic Molecules', Elsevier 1991, Appendix 1")
    print()

    # ---- 1. the sp3 C-H envelope, including a band between two named bands ----
    print("1. THE sp3 C-H ENVELOPE")
    for wn, why in ((2960, "on the named band"),
                    (2925, "on the named band"),
                    (2941.6, "in the gap between 2960 and 2925"),
                    (2860, "between 2870 and 2850")):
        names = top_names([wn])
        check(any("sp3 C-H" in n for n in names),
              "%.1f cm^-1 reads as sp3 C-H (%s)" % (wn, why),
              "" if any("sp3 C-H" in n for n in names) else "(got %s)" % names[:3])

    # ---- 2. the halogens are only POSSIBLE matches ----
    print()
    print("2. THE HALOGENS ARE ONLY 'POSSIBLE' (Mayo Ch. 9)")
    for wn, halo in ((733.9, "C-Cl"), (457.1, "C-Br"), (1065.8, "C-F")):
        res = interpret.assign_bands(peaks_of([wn]))[0]
        names = [c["name"] for c in res["candidates"]]
        has = any(halo in n for n in names)
        reliable = any(halo in c["name"] for c in res["candidates"] if not c["broad"])
        check(has, "%.1f cm^-1 offers %s" % (wn, halo),
              "" if has else "(got %s)" % names[:3])
        check(not reliable,
              "%.1f cm^-1 does NOT rank %s as reliable" % (wn, halo),
              "" if not reliable else "(it was ranked reliable)")

    # the C-F stretch is at 1400-1000 cm^-1 (Ch. 9), so the 685 cm^-1 band of
    # the fluorobenzene reference spectrum is the AROMATIC RING band, not the
    # C-F. The tool must not claim a halogen there.
    res = interpret.assign_bands(peaks_of([685.1]))[0]
    names = [c["name"] for c in res["candidates"]]
    check(not any("C-F" in n for n in names),
          "685.1 cm^-1 is not offered as the C-F (the C-F is at 1400-1000)",
          "" if not any("C-F" in n for n in names) else "(got %s)" % names[:3])

    # ---- 3. the mineral groups do not outrank the organic ones ----
    print()
    print("3. MINERAL GROUPS DO NOT OUTRANK ORGANIC ONES")
    for wn, organic in ((1474.3, "sp3 C-H deformation"),
                        (1578.4, "aromatic ring C-C stretch"),
                        (1068.7, "C-O-C antisymmetric stretch"),
                        (3064.8, "sp2 C-H stretch")):
        res = interpret.assign_bands(peaks_of([wn]))[0]
        prim = [c["name"] for c in res["candidates"] if not c["broad"]]
        check(any(organic in n for n in prim),
              "%.1f cm^-1 -> %s" % (wn, organic),
              "" if any(organic in n for n in prim) else "(got %s)" % prim[:3])

    # ---- 4. every printed IR peak in the appendix gets an assignment ----
    print()
    print("4. EVERY PRINTED IR PEAK GETS AN ASSIGNMENT")
    if not os.path.exists(RECORDS):
        print("  SKIP  %s not present (run the Appendix 1 extractor)" % RECORDS)
    else:
        with open(RECORDS, encoding="utf-8") as fh:
            records = json.load(fh)
        total = assigned = reliable = 0
        for r in records:
            if not r["ir_peaks"]:
                continue
            for a in interpret.assign_bands(peaks_of(r["ir_peaks"])):
                total += 1
                if a["candidates"]:
                    assigned += 1
                if any(not c["broad"] for c in a["candidates"]):
                    reliable += 1
        check(total > 0, "the appendix peak lists were found (%d peaks)" % total)
        check(assigned == total,
              "every printed IR peak is assigned (%d / %d)" % (assigned, total),
              "" if assigned == total else "(%d unassigned)" % (total - assigned))
        check(reliable / float(total) >= 0.75,
              "at least 75 %% of the printed peaks get a RELIABLE assignment "
              "(%.0f %%)" % (100.0 * reliable / total))

    print()
    print("=" * 74)
    print("%d checks, %d failures" % (CHECKS, len(FAILS)))
    if FAILS:
        for f in FAILS:
            print("  FAILED: %s" % f)
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
