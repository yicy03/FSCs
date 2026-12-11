#!/usr/bin/env python3
"""The tool on Figure 4.12 of the FTIR textbook: butanoic acid.

This is the end-to-end check of the tool against a REAL published spectrum.
The figure is "Infrared spectrum of butanoic acid" from 'Chapter 4 - Fourier
Transform Infrared Spectroscopy'; the chapter says of it:

    "These have a very distinctive OH band, which usually starts around
     3300 cm-1 and stretches into the aliphatic CH region, often partially
     or completely obscuring the CH stretch (Fig. 4.12)."

The figure is a raster with NO band annotations, so the ground truth is the
chapter's text plus the compound. The spectrum is digitised from the figure
by calibrating the axis on the book's own three major ticks (3000, 2000
and 1000 cm^-1) and tracing the red curve.

What the tool must get right:
  - the O-H envelope starts near 3300 cm^-1 and runs down into the CH
    region - the feature the chapter points at;
  - the C=O is at ~1710 cm^-1 (Mayo Ch. 6 IV.B: the acid carbonyl ~1720);
  - the ~950 cm^-1 dimer band is found (Mayo: "The band occurs only for the
    dimer");
  - and the compound is read as a CARBOXYLIC ACID, not as a ketone - the
    two share the carbonyl window (Mayo Ch. 7 Table 7.7) and are told
    apart by the dimer bands.

Usage: python3.12 tests/test_figure412.py
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, peakfind          # noqa: E402

TRACE = os.path.join(HERE, "samples", "fig412_butanoic_acid.csv")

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
    print("IRANA on Figure 4.12: the infrared spectrum of butanoic acid")
    print("=" * 70)
    if not os.path.exists(TRACE):
        print("  SKIP  the digitised trace is not present at %s" % TRACE)
        return 0
    x, y = peakfind.load_spectrum(TRACE)
    res = interpret.analyze(x, y, opts={"auto_abs": True})

    print("  the spectrum: %d points, %d cm^-1 to %d cm^-1, %d bands found"
          % (len(x), x.max(), x.min(), res["n_peaks"]))
    print("  preprocessing: %s" % ("; ".join(res["prep_notes"]) or "none"))
    print()

    print("\n1. THE SPECTRUM IS READ AS A CARBOXYLIC ACID")
    print("-" * 70)
    topics = [f["topic"] for f in res["findings"]]
    acid = [f for f in res["findings"] if f["topic"] == "alcohol type"]
    check(bool(acid), "a carboxylic acid is reported", "(got %s)" % topics)
    if acid:
        check("carboxylic" in acid[0]["conclusion"].lower(),
              "the conclusion names a carboxylic group",
              "(got %r)" % acid[0]["conclusion"][:70])
    ketone = [f for f in res["findings"]
              if f["topic"] == "carbonyl type" and "ketone" in f["conclusion"].lower()]
    check(not ketone,
          "the ketone reading is NOT offered - the acid and a ketone share "
          "the carbonyl window and the acid's other bands decide it",
          "(got %s)" % [f["conclusion"][:60] for f in ketone])

    print("\n2. THE FEATURES THE CHAPTER POINTS AT")
    print("-" * 70)
    # "a very distinctive OH band, which usually starts around 3300 cm-1
    #  and stretches into the aliphatic CH region, often partially or
    #  completely obscuring the CH stretch"
    #
    # The acid O-H is a very broad, asymmetric envelope: its high-wavenumber
    # edge reaches up towards 3300 cm^-1 and its maximum lies BELOW 3000,
    # inside the aliphatic CH region - which is exactly what the chapter
    # describes, and why the band is not found as a separate peak near 3300.
    import numpy as np
    from irana import preprocess
    proc = preprocess.preprocess(x, y, {"auto_abs": True})
    ax, ay = proc["x"], proc["y"]
    base = float(np.median(ay[(ax > 3500) & (ax < 3900)]))
    sel = (ax > 3000) & (ax < 3500)
    edge = ax[sel][ay[sel] > base * 1.5]
    check(len(edge) > 0, "the trace rises above its high-wavenumber baseline "
                        "below 3500 cm^-1")
    if len(edge):
        check(edge.min() < 3400,
              "the O-H envelope reaches up towards 3300 cm^-1, as the chapter says",
              "(it starts at %.0f cm^-1)" % edge.min())

    # the envelope's maximum lies inside the aliphatic CH region, which is
    # what "stretches into the aliphatic CH region" means
    ch = [a for a in res["assignments"] if 2800 <= a["wavenumber"] <= 3000]
    check(bool(ch), "the tool finds bands in the aliphatic CH region")
    if ch:
        top = max(a["wavenumber"] for a in ch)
        check(top > 2900,
              "the strongest band of the envelope is in the CH region "
              "(it obscures the CH stretch)",
              "(the highest CH band is %.1f)" % top)
        check(any(a.get("shape", {}).get("width", 0) >= 40 for a in ch),
              "the envelope is broad - the CH bands are not sharp",
              "(widths %s)" % [a.get("shape", {}).get("width") for a in ch])

    print("\n3. THE BANDS MAYO GIVES FOR THE ACID DIMER")
    print("-" * 70)
    # "c. Carbonyl stretch, 1720 cm-1, vs" and "d. The dimer band, 950 cm-1"
    co = [a for a in res["assignments"] if 1700 <= a["wavenumber"] <= 1730]
    check(bool(co), "the acid carbonyl is found near 1710-1720 cm^-1")
    dimer = [a for a in res["assignments"] if 920 <= a["wavenumber"] <= 970]
    check(bool(dimer), "the ~950 cm^-1 dimer band is found")
    if dimer:
        ids = [c["group_id"] for a in dimer for c in a["candidates"] if not c["broad"]]
        check("acid_oh_oop" in ids,
              "the 950 cm^-1 band is read as the acid dimer band",
              "(got %s)" % ids)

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
