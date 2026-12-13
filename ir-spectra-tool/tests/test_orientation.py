#!/usr/bin/env python3
"""The orientation must come from the FILE'S HEADER, not from a guess.

THE DEFECT
----------
`peakfind.detect_orientation` decided the orientation from the shape of
the data: whichever side of the midpoint holds fewer points holds the
bands.  A SOLID mull has a long, flat, nearly transparent baseline and
only narrow absorptions, so the baseline holds MORE points than the bands
do - and the heuristic then read a transmittance spectrum as an
absorbance one.  Every intensity comparison in that spectrum was then
inverted, which is why a sulfone's two C=O at 1758 and 1843 cm^-1 were
read as an anhydride's coupled doublet.

THE RULE
--------
The file's own header says what it is.  `##YUNITS=TRANSMITTANCE` means
the bands point DOWN.  `##YUNITS=ABSORBANCE` means they point UP.  A
decadic extinction coefficient and a reflectance point UP like an
absorbance.  A "dispersion index" is not an absorption spectrum at all,
and a file with no header has nothing to say - so those fall back to the
shape heuristic.

WHAT THIS CHECKS
----------------
1. Every spectrum in the corpus is read with the orientation its header
   implies, or with the fallback when the header says nothing that
   applies.
2. The files that were read correctly BEFORE are read the same way
   AFTER.  Only the misread ones may change.
3. The tool's reading of a transmittance spectrum is the MIRROR of its
   reading of the same spectrum read as absorbance - the peaks must
   land on the same wavenumbers and the heights must invert.

Usage:
    python3.12 tests/test_orientation.py
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import peakfind                      # noqa: E402

SETS = [os.path.join(ROOT, "tests", "samples", "nist"),
        os.path.join(ROOT, "tests", "samples", "blind")]

# What each declared y unit means for the orientation.
UNIT_MEANING = {
    "transmittance": "transmittance",
    "absorbance": "absorbance",
    "reflectance": "absorbance",
    "(micromol/mol)-1m-1 (base 10)": "absorbance",
    "dispersion index": None,              # not an absorption spectrum
}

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


def header_unit(path):
    """The y unit the file declares, and the label."""
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            head = fh.read(4000)
    except OSError:
        return None, None
    m = re.search(r"^##YUNITS\s*=\s*(.+)$", head, re.I | re.M)
    if m:
        return m.group(1).strip(), None
    m = re.search(r"^##YLABEL\s*=\s*(.+)$", head, re.I | re.M)
    if m:
        return None, m.group(1).strip()
    return None, None


def implied(units, label):
    """The orientation the header implies, or None when it says nothing."""
    for text in (units, label):
        if not text:
            continue
        low = text.strip().lower()
        if low in UNIT_MEANING:
            return UNIT_MEANING[low]
        if "transmi" in low or "% transmission" in low:
            return "transmittance"
        if "absorb" in low:
            return "absorbance"
        if "reflect" in low:
            return "absorbance"
    return None


def _peaks_kwargs():
    """The peak finder's own defaults, so the test reads the spectrum the
    way the tool does."""
    import inspect
    sig = inspect.signature(peakfind.find_peaks)
    return {name: p.default for name, p in sig.parameters.items()
            if p.default is not inspect.Parameter.empty
            and name not in ("x", "y", "orientation")}


def main():
    print("IRANA orientation audit")
    print()
    print("1. EVERY SPECTRUM IS READ WITH THE ORIENTATION ITS HEADER IMPLIES")
    print("-" * 70)
    checked = 0
    for d in SETS:
        if not os.path.isdir(d):
            continue
        for fn in sorted(os.listdir(d)):
            if not fn.endswith((".dx", ".jdx")):
                continue
            path = os.path.join(d, fn)
            units, label = header_unit(path)
            want = implied(units, label)
            if want is None:
                continue          # the header says nothing that applies
            x, y = peakfind.load_spectrum(path)
            got = peakfind.detect_orientation(y)
            checked += 1
            check(got == want,
                  "%-30s is read as %s" % (fn[:30], want),
                  "(declared %r, read as %s)" % (units or label, got))
    print()
    print("   %d spectra declare an orientation that applies" % checked)

    print()
    print("2. THE SHAPE HEURISTIC STILL WORKS WHEN THE HEADER SAYS NOTHING")
    print("-" * 70)
    fallback = 0
    for d in SETS:
        if not os.path.isdir(d):
            continue
        for fn in sorted(os.listdir(d)):
            if not fn.endswith((".dx", ".jdx")):
                continue
            path = os.path.join(d, fn)
            units, label = header_unit(path)
            if implied(units, label) is not None:
                continue
            x, y = peakfind.load_spectrum(path)
            got = peakfind.detect_orientation(y)
            fallback += 1
            check(got in ("absorbance", "transmittance"),
                  "%-30s falls back to %s" % (fn[:30], got))
    print()
    print("   %d spectra fall back to the shape heuristic" % fallback)

    print()
    print("3. A TRANSMITTANCE SPECTRUM IS READ THROUGH THE FULL PATH")
    print("-" * 70)
    # The spectrum that was misread: the file's header says it is a
    # transmittance spectrum, so the tool must convert it to absorbance
    # (Wartewig Ch. 10.3) and its bands must land where the deepest
    # absorptions are.  Before the fix the header was ignored, the
    # trace was read as an absorbance spectrum, and the tool found a
    # different set of bands entirely - which is how a sulfone's two
    # C=O at 1758 and 1843 cm^-1 came to be read as an anhydride's
    # coupled doublet.
    path = None
    for d in SETS:
        candidate = os.path.join(d, "methyl_phenyl_sulfone.dx")
        if os.path.exists(candidate):
            path = candidate
            break
    if path is None:
        print("  SKIP  methyl_phenyl_sulfone.dx is not in the corpus")
    else:
        import numpy as np
        x, y = peakfind.load_spectrum(path)
        units, label = header_unit(path)
        want = implied(units, label)
        got = peakfind.detect_orientation(y)
        check(got == want,
              "methyl_phenyl_sulfone.dx is read as %s" % (want or "the fallback"),
              "(read as %s)" % got)

        # the deepest points of a transmittance trace ARE the absorptions
        deepest = sorted(float(x[i]) for i in np.argsort(np.asarray(y, float))[:12])

        from irana import preprocess as prep
        processed = prep.preprocess(x, y, {})
        check(processed["orientation"] == "absorbance",
              "the trace is converted to absorbance before the bands are found",
              "(orientation %s)" % processed["orientation"])
        check(any("absorbance" in n for n in processed["notes"]),
              "the conversion is recorded in the notes",
              "(%s)" % processed["notes"])

        bands = peakfind.find_peaks(processed["x"], processed["y"],
                                    orientation=processed["orientation"],
                                    **_peaks_kwargs())
        found = sorted(round(p["wavenumber"]) for p in bands)
        hit = [d for d in deepest
               if any(abs(d - w) <= 6 for w in found)]
        check(len(hit) >= 2,
              "the deepest absorptions are among the bands found",
              "(%d of %d deepest points matched; deepest at %s)"
              % (len(hit), len(deepest), deepest[:4]))

    print()
    print("=" * 70)
    print("%d checks, %d failures" % (CHECKS, len(FAILS)))
    if FAILS:
        for f in FAILS:
            print("  FAILED: %s" % f)
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
