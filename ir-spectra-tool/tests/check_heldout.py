#!/usr/bin/env python3
"""Check that every file in a held-out set is a usable spectrum.

A downloaded file can be a spectrum, a low-resolution summary, or a
pointer to a picture.  The WebBook serves all three from the same URL:

  * a real spectrum: `##NPOINTS=3975`, `##END=` and a data table;
  * the low-resolution summary: `##NPOINTS=880`, 4 cm^-1 apart, which
    smears a band (acetonitrile's C#N reads 2296 from index 0 and 2256
    from index 1);
  * a POINTER TO A SCAN: `##NPOINTS=0` and "##DATA PROCESSING=(NO
    SPECTRUM, ONLY SCANNED IMAGE IS AVAILABLE)" - sodium benzoate is
    one of these, and it is not a spectrum at all.

The CAS in the file's own header must also be the CAS that was asked
for, and the file's own `##TITLE=` must be the compound the expectation
row names - CAS 98-10-2 is BENZENESULFONAMIDE, and a correct CAS with
an invented NAME passes a CAS check and is still wrong.

Usage:
    python3.12 tests/check_heldout.py --dir tests/samples/blind3
"""
import argparse
import csv
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# The WebBook's low-resolution summary has 880 points; anything at or
# below that cannot resolve a band.
MIN_POINTS = 1000
# A spectrum that covers only the fingerprint region is legitimate but
# cannot test a reading that needs the C-H region.
MIN_SPAN = 300
MIN_WIDE_SPAN = 3000


def load_expectations(path):
    out = {}
    if not os.path.exists(path):
        return out
    with open(path, encoding="utf-8") as fh:
        header = fh.readline().rstrip("\n").split("\t")
        try:
            c_slug = header.index("slug")
            c_cas = header.index("cas")
            c_name = header.index("notes")
        except ValueError:
            c_slug, c_cas, c_name = 0, 1, 4
        for line in fh:
            p = line.rstrip("\n").split("\t")
            if len(p) > max(c_slug, c_cas):
                out[p[c_slug].strip()] = {
                    "cas": p[c_cas].strip(),
                    "note": p[c_name].strip() if len(p) > c_name else "",
                }
    return out


def title_matches(title, slug):
    """Does the file's title look like the compound the slug names?"""
    t = (title or "").lower()
    words = [w for w in re.split(r"[^a-z0-9]+", slug.lower()) if len(w) > 2]
    if not words:
        return True
    hits = sum(1 for w in words if w[:4] in t)
    return hits >= max(1, len(words) - 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True)
    args = ap.parse_args()
    directory = args.dir if os.path.isabs(args.dir) else os.path.join(ROOT, args.dir)
    tsv = os.path.join(directory, "EXPECTED.tsv")
    expectations = load_expectations(tsv)

    files = sorted(f for f in os.listdir(directory) if f.endswith(".dx"))
    print("HELD-OUT SET CHECK — %s" % directory)
    print()
    fails = 0
    narrow = []
    for fn in files:
        slug = fn[:-3]
        with open(os.path.join(directory, fn), encoding="utf-8",
                  errors="replace") as fh:
            text = fh.read()
        m = re.search(r"^##NPOINTS=(\d+)$", text, re.I | re.M)
        points = int(m.group(1)) if m else 0
        problems = []
        if points < MIN_POINTS:
            problems.append("only %d points" % points)
        if "##END" not in text:
            problems.append("the file is not complete")
        if "NO SPECTRUM" in text:
            problems.append("it is a pointer to a scan, not a spectrum")
        exp = expectations.get(slug)
        if exp:
            got = re.search(r"^##CAS REGISTRY NO=(.*)$", text, re.I | re.M)
            got_cas = got.group(1).strip() if got else ""
            if re.sub(r"\D", "", got_cas) != re.sub(r"\D", "", exp["cas"]):
                problems.append("the header says CAS %s, the table says %s"
                                % (got_cas, exp["cas"]))
            t = re.search(r"^##TITLE=(.*)$", text, re.I | re.M)
            title = t.group(1).strip() if t else ""
            if not title_matches(title, slug):
                problems.append("the file is titled %r" % title)
        # the span
        fx = re.search(r"^##FIRSTX=([\d.]+)$", text, re.I | re.M)
        lx = re.search(r"^##LASTX=([\d.]+)$", text, re.I | re.M)
        mu = re.search(r"^##XUNITS=(.*)$", text, re.I | re.M)
        units = (mu.group(1).strip().upper() if mu else "")
        if fx and lx:
            first, last = float(fx.group(1)), float(lx.group(1))
            if "MICRO" in units:
                span = abs(10000.0 / min(first, last) - 10000.0 / max(first, last))
            else:
                span = abs(last - first)
            if span < MIN_SPAN:
                problems.append("the span is only %.0f cm^-1" % span)
            elif span < MIN_WIDE_SPAN:
                narrow.append(slug)
        if problems:
            fails += 1
            print("  FAIL  %-28s %s" % (slug[:28], "; ".join(problems)))
    print()
    print("spectra: %d   failures: %d" % (len(files), fails))
    if narrow:
        print()
        print("these cover only the fingerprint region, so they cannot test a")
        print("reading that needs the C-H or the X-H region:")
        for slug in narrow:
            print("   %s" % slug)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
