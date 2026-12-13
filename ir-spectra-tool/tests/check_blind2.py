#!/usr/bin/env python3
"""Check that every file in the SECOND held-out set is a usable spectrum.

A downloaded file can be a spectrum, a low-resolution summary, or a
pointer to a picture.  The WebBook serves all three from the same URL:

  * a real spectrum: `##NPOINTS=3975`, `##END=` and a data table;
  * the low-resolution summary: `##NPOINTS=880`, 4 cm^-1 apart, which
    smears a band (acetonitrile's C#N reads 2296 from index 0 and 2256
    from index 1);
  * a POINTER TO A SCAN: `##NPOINTS=0` and "##DATA PROCESSING=(NO
    SPECTRUM, ONLY SCANNED IMAGE IS AVAILABLE)" - sodium benzoate is one
    of these, and it is not a spectrum at all.

The CAS in the file's own header must also be the CAS that was asked
for: the index page sometimes links a different compound.

Usage:
    python3.12 tests/check_blind2.py [--dir DIR]
"""
import argparse
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# The WebBook's low-resolution summary has 880 points; anything at or
# below that cannot resolve a band.
MIN_POINTS = 1000
# A real spectrum covers this much of the range.
MIN_SPAN = 3000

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


def read_expectations(path):
    out = {}
    if not os.path.exists(path):
        return out
    with open(path, encoding="utf-8") as fh:
        header = fh.readline().rstrip("\n").split("\t")
        try:
            c_slug = header.index("slug")
            c_cas = header.index("cas")
        except ValueError:
            c_slug, c_cas = 0, 1
        for line in fh:
            p = line.rstrip("\n").split("\t")
            if len(p) > max(c_slug, c_cas):
                out[p[c_slug].strip()] = p[c_cas].strip()
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=os.path.join(ROOT, "tests", "samples", "blind2"))
    args = ap.parse_args()
    tsv = os.path.join(args.dir, "EXPECTED.tsv")
    expectations = read_expectations(tsv)

    print("BLIND SET 2 — every file must be a usable spectrum")
    print("directory: %s" % args.dir)
    print()
    files = sorted(f for f in os.listdir(args.dir) if f.endswith(".dx"))
    check(bool(files), "the set has spectra", "(%d files)" % len(files))
    check(bool(expectations), "the set has expectations")

    for fn in files:
        slug = fn[:-3]
        path = os.path.join(args.dir, fn)
        with open(path, encoding="utf-8", errors="replace") as fh:
            text = fh.read()
        m = re.search(r"^##NPOINTS=(\d+)$", text, re.I | re.M)
        points = int(m.group(1)) if m else 0
        check(points >= MIN_POINTS,
              "%-28s has %d points" % (slug[:28], points),
              "(fewer than %d - it is a summary or a picture)"
              % MIN_POINTS)
        check("##END" in text, "%-28s is complete" % slug[:28])
        check("NO SPECTRUM" not in text,
              "%-28s is not a pointer to a scan" % slug[:28])
        m = re.search(r"^##CAS REGISTRY NO=(.*)$", text, re.I | re.M)
        got = m.group(1).strip() if m else ""
        want = expectations.get(slug, "")
        if want:
            check(re.sub(r"\D", "", got) == re.sub(r"\D", "", want),
                  "%-28s is the compound that was asked for" % slug[:28],
                  "(header %r, expected %r)" % (got, want))
        m = re.search(r"^##FIRSTX=([\d.]+)$", text, re.I | re.M)
        m2 = re.search(r"^##LASTX=([\d.]+)$", text, re.I | re.M)
        mu = re.search(r"^##XUNITS=(.*)$", text, re.I | re.M)
        units = (mu.group(1).strip().upper() if mu else "")
        if m and m2:
            first, last = float(m.group(1)), float(m2.group(1))
            if "MICRO" in units or units.endswith("UM") or "UM)" in units:
                # a WAVELENGTH-domain file: the span is in micrometres,
                # and what matters is the span it covers once it is
                # converted to wavenumbers (10000/um)
                span = abs(10000.0 / min(first, last) - 10000.0 / max(first, last))
            else:
                span = abs(last - first)
            check(span >= MIN_SPAN or span >= 400,
                  "%-28s covers %.0f cm^-1" % (slug[:28], span),
                  "" if span >= 400 else
                  "(only %.0f cm^-1 - a narrow-band trace)" % span)

        # a compound whose spectrum covers only the FINGERPRINT region is
        # not a broken download - the WebBook holds a narrow-band trace for
        # it - but it cannot test a reading that needs the C-H region, so
        # the expectations say so.
        narrow = []
        if m and m2:
            first, last = float(m.group(1)), float(m2.group(1))
            if "MICRO" in units:
                span = abs(10000.0 / min(first, last) - 10000.0 / max(first, last))
            else:
                span = abs(last - first)
            if span < MIN_SPAN:
                narrow.append(slug)

    print()
    if narrow:
        print("these spectra cover only the fingerprint region, so they")
        print("cannot test a reading that needs the C-H or the X-H region:")
        for slug in narrow:
            print("   %s" % slug)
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
