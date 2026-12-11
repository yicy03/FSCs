#!/usr/bin/env python3
"""Regression test for the demo spectrum and the reliable/possible split.

This came out of checking the built-in demo against the book's own answer.
The demo is 1-hexene, with the band positions from Mayo/Miller/Hannah
Ch. 15 Exercise 1, curve 9C. The tool must reach the same reading, and a band
alone must never be allowed to "confirm" a group the compound does not have.

Usage: python3.12 tests/test_demo.py
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret              # noqa: E402

# the demo band list, with the assignment the BOOK gives
#
# Note on 3000: the book lists it as "sp2 C-H stretch, vinyl" and says the
# band near 3030 is usually only a shoulder, overlapped by the strong
# aliphatic C-H (Ch. 3 I.B). The tool reads it as the sp2 C-H stretch, which
# is the same assignment.
DEMO = [
    (3084, .45, "terminal =CH2 antisymmetric stretch"),
    (3000, .20, "sp2 C-H stretch (olefinic / aromatic)"),
    (2960, .55, "sp3 C-H stretch (alkane)"),
    (2925, .70, "sp3 C-H stretch (alkane)"),
    (2870, .45, "sp3 C-H stretch (alkane)"),
    (2850, .55, "sp3 C-H stretch (alkane)"),
    (1825, .10, "overtone of an olefin C-H out-of-plane bend"),
    (1647, .70, "C=C stretch (olefin)"),
    (1463, .85, "sp3 C-H deformation"),
    (1443, .60, "sp3 C-H deformation"),
    (1385, .45, "CH3 symmetric deformation, split (branched alkyl)"),
    (994,  .75, "trans C-H wag (vinyl R-CH=CH2 trans component)"),
    (910,  .80, "=CH2 wag (vinyl R-CH=CH2)"),
]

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


def main():
    print("IRANA regression test: the built-in demo spectrum")
    print("source of the band positions: Mayo/Miller/Hannah Ch. 15 Exercise 1, "
          "curve 9C (1-hexene)")
    print()

    peaks = [{"wavenumber": float(w), "intensity": h, "relative": h, "index": i}
             for i, (w, h, _) in enumerate(DEMO)]
    res = interpret.assign_bands(peaks)

    print("1. EACH DEMO BAND GETS THE EXPECTED RELIABLE ASSIGNMENT")
    for a in res:
        wn = int(a["wavenumber"])
        expect = next(d[2] for d in DEMO if d[0] == wn)
        prim = [c["name"] for c in a["candidates"] if not c["broad"]]
        check(expect in prim, "%5d cm^-1 -> %s" % (wn, expect),
              "" if expect in prim else "(got %s)" % prim)

    print()
    print("2. 1-HEXENE HAS NO O-H AND NO CARBONYL")
    for a in res:
        wn = int(a["wavenumber"])
        prim = [c["name"] for c in a["candidates"] if not c["broad"]]
        bad = [n for n in prim if n.startswith("O-H") or "C=O" in n or "Amide" in n]
        check(not bad, "%5d cm^-1 has no O-H or C=O among the reliable reads" % wn,
              "" if not bad else "(got %s)" % bad)

    print()
    print("2b. THE sp3 C-H BANDS READ AS ALKANES")
    for a in res:
        wn = int(a["wavenumber"])
        if wn in (2960, 2925, 2870, 2850):
            prim = [c["name"] for c in a["candidates"] if not c["broad"]]
            check(any("sp3 C-H" in n for n in prim),
                  "%5d cm^-1 reads as the sp3 C-H stretch" % wn,
                  "(got %s)" % prim)

    print()
    print("3. AT MOST ONE RELIABLE ASSIGNMENT PER BAND")
    for a in res:
        wn = int(a["wavenumber"])
        prim = [c["name"] for c in a["candidates"] if not c["broad"]]
        check(len(prim) <= 1, "%5d cm^-1 has at most one reliable read" % wn,
              "(got %s)" % prim)

    print()
    print("4. THE STRUCTURAL READING MATCHES THE BOOK")
    findings = interpret.infer_structure(peaks)
    topics = [f["topic"] for f in findings]
    check("alkene" in topics, "a C=C is reported", "(got %s)" % topics)
    check("overtone check" in topics,
          "the 1825 cm^-1 band is reported as the overtone of the 910 cm^-1 =CH2 wag",
          "(got %s)" % topics)
    check(sum(1 for t in topics if t == "alkene substitution") >= 2,
          "the vinyl out-of-plane wags are reported",
          "(got %s)" % topics)
    # the book's answer lists the sp3 C-H stretch as the range 2980-2850, and
    # the demo carries the four individual stretches of Table 2.1, so the
    # spectrum has bands on both sides of the 3000 cm^-1 division
    check("hybridisation" in topics,
          "the 3000 cm^-1 hybridisation rule fires (sp2 above, sp3 below)",
          "(got %s)" % topics)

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
