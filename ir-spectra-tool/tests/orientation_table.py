#!/usr/bin/env python3
"""The orientation of every spectrum in the corpus, and where it came from.

THE DEFECT THIS EXPOSES
-----------------------
`peakfind.detect_orientation` decides whether a spectrum points up
(absorbance) or down (transmittance) from the SHAPE of the data alone.
For a SOLID mull - a long, flat, nearly transparent baseline with only
narrow absorptions - the baseline holds more points than the bands do,
and the heuristic then reads a transmittance spectrum as an absorbance
one.  Every intensity comparison in that spectrum is then inverted.

The file's own header says what it is (`##YUNITS=TRANSMITTANCE`).  This
script prints, for every spectrum, what the header declares and what the
tool decides, so the two can be compared.

Usage:
    python3.12 tests/orientation_table.py [--dir DIR]... [--out PATH]
"""
import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import peakfind                      # noqa: E402

# What each declared unit means for the orientation.  A DECADIC
# EXTINCTION COEFFICIENT points up like an absorbance; a DISPERSION
# INDEX is not an absorption spectrum at all and the shape heuristic
# must be used for it.
UNIT_MEANING = {
    "transmittance": "transmittance",
    "absorbance": "absorbance",
    "reflectance": "absorbance",
    "(micromol/mol)-1m-1 (base 10)": "absorbance",
    "dispersion index": None,          # not an absorption spectrum
}


def declared(path):
    """The y unit the file's own header declares."""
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


def truth_for(units, label):
    """The orientation the header implies, or None when it says nothing."""
    for text in (units, label):
        if not text:
            continue
        low = text.strip().lower()
        if low in UNIT_MEANING:
            return UNIT_MEANING[low], low
        if "transmi" in low or "% transmission" in low:
            return "transmittance", low
        if "absorb" in low:
            return "absorbance", low
        if "reflect" in low:
            return "absorbance", low
    return None, (units or label or "").strip().lower()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", action="append", default=None)
    ap.add_argument("--out", default=None)
    args = ap.parse_args()
    dirs = args.dir or [os.path.join(ROOT, "tests", "samples", "nist"),
                        os.path.join(ROOT, "tests", "samples", "blind")]

    rows = []
    print("ORIENTATION TABLE")
    print("%-30s %-26s %-13s %-13s %s" %
          ("file", "declared", "truth", "detected", ""))
    print("-" * 96)
    for d in dirs:
        if not os.path.isdir(d):
            continue
        print("[%s]" % d)
        for fn in sorted(os.listdir(d)):
            if not fn.endswith((".dx", ".jdx")):
                continue
            path = os.path.join(d, fn)
            units, label = declared(path)
            truth, raw = truth_for(units, label)
            x, y = peakfind.load_spectrum(path)
            detected = peakfind.detect_orientation(y)
            ok = "" if truth is None else ("OK" if truth == detected else "MISMATCH")
            print("  %-28s %-26s %-13s %-13s %s"
                  % (fn[:28], (raw or "-")[:26], truth or "(fallback)",
                     detected, ok))
            rows.append({"dir": os.path.basename(d), "file": fn,
                         "declared": raw, "truth": truth,
                         "detected": detected, "match": truth == detected
                         if truth else None})
    mismatches = [r for r in rows if r["match"] is False]
    print()
    print("spectra: %d   mismatches against the header: %d"
          % (len(rows), len(mismatches)))
    for r in mismatches:
        print("   %-28s declared %s -> read as %s"
              % (r["file"][:28], r["declared"], r["detected"]))
    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            json.dump(rows, fh, indent=1)
        print("written: %s" % args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
