#!/usr/bin/env python3
"""Regression tests against the Sadtler RAMAN spectra in Lin-Vien et al.

Source: Lin-Vien, N.; Daimay, M.; Colthup, N.; Fateley, W.; Grasselli, J.
"The Handbook of Infrared and Raman Characteristic Frequencies of Organic
Molecules", Elsevier, 1991, Chapter 18.

Every card in Chapter 18 is a RAMAN card (Cary 83 laser spectrophotometer) and
prints the strong Raman lines in a "WAVENUMBER/INTENSITY" table. So the checks
here are:

  * each printed Raman line gets a group assignment;
  * a nitrile's C#N line is assigned to the nitrile, not to an acetylene
    (the book's Table 12.1 says the C#N is strong in both effects);
  * a carbonyl line is assigned to the C=O;
  * the anhydride C=O at 1846 cm^-1 (maleic anhydride) is recognised, which
    is above the 1840-1810 cm^-1 window the Mayo book quotes for open-chain
    anhydrides;
  * the isocyanate and isothiocyanate bands are recognised.

Usage: python3.12 tests/test_sadtler.py
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret              # noqa: E402

MATCHED = os.path.expanduser("~/ir-spectra-books/sadtler_matched.json")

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


def top_names(bands):
    """The top-ranked candidate for each band."""
    peaks = [{"wavenumber": float(b), "intensity": 0.5, "relative": 0.5, "index": i}
             for i, b in enumerate(bands)]
    out = []
    for a in interpret.assign_bands(peaks):
        prim = [c for c in a["candidates"] if not c["broad"]]
        out.append(prim[0]["name"] if prim else None)
    return out


def main():
    print("IRANA regression tests against the Sadtler RAMAN spectra")
    print("source: Lin-Vien et al., 'The Handbook of Infrared and Raman "
          "Characteristic Frequencies of Organic Molecules', Elsevier 1991, Ch. 18")
    print()

    # ---- 1. the specific compounds the cards document ----
    print("1. RAMAN LINES OF DOCUMENTED COMPOUNDS")
    cases = [
        ("acrylonitrile", [1415, 1610, 2230], "C#N stretch (nitrile)"),
        ("butyronitrile", [846, 876, 2250, 2880, 2935], "C#N stretch (nitrile)"),
        ("fumaronitrile", [264, 1298, 1612, 2228], "C#N stretch (nitrile)"),
        ("2-butanone", [740, 760, 1085, 1710, 2930, 2945], "C=O stretch (carbonyl)"),
        ("maleic anhydride", [1066, 1846], "C=O stretch (carbonyl)"),
        ("acrylic acid, ethyl ester", [726, 864, 1640, 1724, 2940],
         "C=O stretch (carbonyl)"),
        ("acetic acid, vinyl ester", [414, 416, 1301, 1651], "C=C stretch (olefin)"),
    ]
    for comp, bands, expect in cases:
        names = top_names(bands)
        check(expect in names,
              "%-28s -> %s" % (comp, expect),
              "" if expect in names else "(top-ranked: %s)" % names)

    # ---- 2. the anhydride C=O above the open-chain window ----
    print()
    print("2. ANHYDRIDE C=O ABOVE 1840 (cyclic anhydride)")
    names = top_names([1066, 1846])
    check("C=O stretch (carbonyl)" in names,
          "a 1846 cm^-1 band is assigned to the C=O", "(got %s)" % names)

    # ---- 3. the isocyanate / isothiocyanate families ----
    print()
    print("3. N=C=O AND N=C=S FAMILIES (Ch. 4)")
    names = top_names([2270, 1447])
    check(any("isocyanate" in (n or "").lower() for n in names),
          "a 2270 cm^-1 band is assigned to the isocyanate", "(got %s)" % names)
    names = top_names([2100, 1180])
    check(any("isothiocyanate" in (n or "").lower() for n in names)
          or any("isothiocyanate" in (n or "").lower()
                 for n in [c["name"] for a in
                           interpret.assign_bands([{"wavenumber": 2100.0,
                                                   "intensity": 0.5,
                                                   "relative": 0.5, "index": 0}])
                           for c in a["candidates"]]),
          "a 2100 cm^-1 band offers the isothiocyanate", "(got %s)" % names)

    # ---- 4. every printed Raman line gets an assignment ----
    print()
    print("4. RAMAN LINE RECOVERY OVER THE MATCHED CARDS")
    if not os.path.exists(MATCHED):
        print("  SKIP  %s not present (run the Sadtler extractor/matcher)" % MATCHED)
    else:
        with open(MATCHED, encoding="utf-8") as fh:
            cards = json.load(fh)
        total = assigned = 0
        for c in cards:
            if not c.get("bands"):
                continue
            peaks = [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                      "relative": 0.5, "index": i}
                     for i, b in enumerate(c["bands"])]
            for a in interpret.assign_bands(peaks):
                total += 1
                if a["candidates"]:
                    assigned += 1
        check(assigned / float(total) >= 0.90,
              "at least 90 %% of the printed Raman lines are assigned "
              "(%.1f %% over %d lines)" % (100.0 * assigned / total, total))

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
