#!/usr/bin/env python3
"""The tool on the published infrared spectrum of ACETOPHENONE.

This chart is annotated, so the ground truth is explicit. The four
annotations, and what the books give for acetophenone (C6H5COCH3):

  A. the aromatic C-H stretch just above 3000 cm^-1
       -> Mayo Ch. 5: the arene C-H stretch is 3100-3000 cm^-1
  B. the strong CONJUGATED C=O near 1680 cm^-1
       -> Mayo Ch. 7 Table 7.7: "Ketones, conjugated 1700-1675"
  C. the aromatic C=C bands around 1600-1450 cm^-1
       -> Mayo Ch. 5 Table 5.4: the arene fundamentals are 1600, 1580,
          1500 and 1450 cm^-1
  D. the MONOSUBSTITUTED-ring out-of-plane bends near 760 and 690 cm^-1
       -> Mayo Ch. 5, Table 5.3: 5 adjacent C-H 770-730, and the ring
          puckering at 710-690

The chart's axis is logarithmic in wavenumber; the spectrum is digitised by
locating all fourteen printed wavenumber labels in the image and fitting x
against ln(wn).

The defect this found: the conjugated C=O was read as an AMIDE, because the
amide's NH2-scissoring partner window (1590-1640) also holds the aromatic
v8a band of a benzene ring, so the ring corroborated the amide.

Usage: python3.12 tests/test_acetophenone.py
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, knowledge as kb      # noqa: E402
from irana import peakfind                        # noqa: E402

TRACE = os.path.join(HERE, "samples", "acetophenone.csv")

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
    print("IRANA on the published infrared spectrum of acetophenone")
    print("=" * 70)
    if not os.path.exists(TRACE):
        print("  SKIP  the digitised trace is not present at %s" % TRACE)
        return 0
    x, y = peakfind.load_spectrum(TRACE)
    res = interpret.analyze(x, y, opts={"auto_abs": True})
    print("  the spectrum: %d points, %.0f to %.0f cm^-1, %d bands found"
          % (len(x), x.max(), x.min(), res["n_peaks"]))
    print()

    def band_near(lo, hi):
        got = [a for a in res["assignments"] if lo <= a["wavenumber"] <= hi]
        return max(got, key=lambda a: a["relative"]) if got else None

    print("\nA. THE CONJUGATED C=O IS A KETONE, NOT AN AMIDE")
    print("-" * 70)
    co = band_near(1650, 1720)
    check(co is not None, "a carbonyl band is found in the 1650-1720 cm^-1 window")
    if co:
        reliable = [c["group_id"] for c in co["candidates"] if not c["broad"]]
        check("carbonyl" in reliable,
              "the band is read as a carbonyl",
              "(got %s)" % reliable)
        check("amide_I" not in reliable,
              "the band is NOT read as an amide - a benzene ring may not "
              "stand in for the NH2 scissoring",
              "(got %s)" % reliable)
        check(1670 <= co["wavenumber"] <= 1700,
              "the band lies in Mayo's conjugated-ketone window 1700-1675",
              "(got %.1f)" % co["wavenumber"])

    print("\nB. THE MONOSUBSTITUTED RING IS IDENTIFIED")
    print("-" * 70)
    arom = [f for f in res["findings"] if f["topic"] == "aromatic substitution"]
    check(bool(arom), "an aromatic substitution pattern is reported",
          "(got %s)" % [f["topic"] for f in res["findings"]])
    if arom:
        check("monosubstituted" in arom[0]["conclusion"].lower(),
              "the ring is identified as MONOSUBSTITUTED, as the chart annotates it",
              "(got %r)" % arom[0]["conclusion"][:90])

    print("\nC. THE OUT-OF-PLANE BENDS ARE FOUND")
    print("-" * 70)
    for target, what in ((770, "the 5-adjacent-H band (770-730)"),
                         (690, "the ring-puckering band (710-690)")):
        near = [a for a in res["assignments"]
                if abs(a["wavenumber"] - target) <= 30 and a["relative"] >= 0.35]
        check(bool(near),
              "a band is found at %s (%d cm^-1)" % (what, target),
              "(the nearest strong bands: %s)"
              % [round(a["wavenumber"], 1) for a in res["assignments"]
                 if a["relative"] >= 0.35][:6])

    print("\nD. THE AROMATIC C-H STRETCH IS ABOVE 3000 cm^-1")
    print("-" * 70)
    ar = [a for a in res["assignments"] if 3000 <= a["wavenumber"] <= 3100
          and a["relative"] >= 0.1]
    check(bool(ar), "a band is found in the aromatic C-H region 3000-3100 cm^-1")
    if ar:
        ids = set()
        for a in ar:
            ids |= {c["group_id"] for c in a["candidates"] if not c["broad"]}
        check("ch_sp2" in ids or "ch_olefin_terminal" in ids,
              "the band is read as an aromatic (sp2) C-H stretch",
              "(got %s)" % sorted(ids))

    print("\nE. THE AROMATIC RING BANDS ARE IN THE 1600-1450 REGION")
    print("-" * 70)
    ring = [a for a in res["assignments"]
            if 1440 <= a["wavenumber"] <= 1620 and a["relative"] >= 0.25]
    check(len(ring) >= 1,
          "a band is found in the 1600-1450 cm^-1 ring region",
          "(found %d)" % len(ring))

    print("\n" + "=" * 70)
    print("%d checks, %d failures" % (CHECKS, len(FAILS)))
    if FAILS:
        for f in FAILS:
            print("  FAILED: %s" % f)
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
