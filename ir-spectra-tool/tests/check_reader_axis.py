#!/usr/bin/env python3
"""Verify the JCAMP reader's X axis against bands whose position is known.

A packed NIST file prints one X per line and DELTAX*10 Y values.  The
printed X values are supposed to descend by 10*DELTAX per line, but they
DRIFT on some files, so the reader trusts the header (FIRSTX/DELTAX/NPOINTS)
instead.  This script checks that the header rule actually reproduces the
file, and then checks the STRONGEST band of each compound against a band
whose position is not in doubt:

  acetonitrile  C#N 2251, CH3 asym 1454, CH3 sym 1375
  methylamine   N-H stretch 3360 / 3280 (primary amine)
  chloroform    C-H 3020 (characteristic), C-Cl bend 667
  benzene       C=C ring 1600 / 1580 / 1500 / 1450
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from irana.jcamp import read_jcamp_text     # noqa: E402

SAMPLES = os.path.join(ROOT, "tests", "samples", "nist")

CASES = {
    "acetonitrile":   [2251, 1454, 1375],
    "methylamine":   [3360, 3280],
    "chloroform":    [3020, 667],
    "benzene":       [1600, 1580, 1500, 1450],
    "toluene":       [1600, 1500, 729],
    "pyridine":      [1590, 1480, 1440],
}


def rows_of(path):
    text = open(path, encoding="utf-8").read()
    body = text.split("##XYDATA=", 1)[1].splitlines()[1:]
    out = []
    for line in body:
        line = line.partition("$$")[0].strip()
        if not line or line.startswith("##"):
            break
        out.append([float(v) for v in re.split(r"[,;\s]+", line) if v])
    return out


def header_of(path):
    head = {}
    for line in open(path, encoding="utf-8"):
        if line.startswith("##") and "=" in line:
            k, v = line[2:].split("=", 1)
            head[k.strip().upper()] = v.strip()
    return head


def main():
    for slug, expected in sorted(CASES.items()):
        path = os.path.join(SAMPLES, slug + ".dx")
        if not os.path.exists(path):
            print("%-14s MISSING" % slug)
            continue
        head = header_of(path)
        rows = rows_of(path)
        n_y = sum(len(r) - 1 for r in rows)
        firstx = float(head["FIRSTX"])
        deltax = float(head["DELTAX"])
        npoints = int(head["NPOINTS"])
        # the printed X of each row
        printed = [r[0] for r in rows]
        # the uniform rule the reader uses.  The rows ASCEND in X, so the
        # uniform grid ascends too: FIRSTX + i*(10*DELTAX).
        uniform = [firstx + i * (10 * deltax) for i in range(len(rows))]
        drift = max(abs(a - b) for a, b in zip(printed, uniform))
        # the reader's own X values
        x, y = read_jcamp_text(path)
        pairs = sorted(zip(x, y))
        print("\n=== %s ===" % slug)
        print("   rows=%d  y_total=%d  NPOINTS=%d  FIRSTX=%.1f DELTAX=%.1f"
              % (len(rows), n_y, npoints, firstx, deltax))
        print("   printed-vs-uniform X drift: %.1f cm^-1" % drift)
        # the strongest band under the reader's X axis
        best = max(pairs, key=lambda kv: kv[1])
        print("   strongest band: %.1f cm^-1  (abs %.4f)" % (best[0], best[1]))
        for exp in expected:
            near = [(round(a, 1), round(b, 4)) for a, b in pairs
                    if abs(a - exp) <= 12]
            near.sort(key=lambda t: -t[1])
            hit = near[0] if near else None
            print("      expect %5d -> %s" % (exp, hit if hit else "NO BAND"))
        # is the strongest band where the chemistry says it should be?
        print("      strongest is at %.1f; the nearest expected value is %s"
              % (best[0], min(expected, key=lambda e: abs(e - best[0]))))


if __name__ == "__main__":
    main()
