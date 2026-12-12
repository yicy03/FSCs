#!/usr/bin/env python3
"""Run the tool on every downloaded NIST spectrum and report what it reads.

The report is the raw material for deciding what is a TOOL defect and what
is a book/table difference. It prints, for each compound, the bands the tool
committed (the reliable readings) and the structural findings.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, peakfind        # noqa: E402

SAMPLES = os.path.join(HERE, "samples", "nist")


def committed(res):
    out = {}
    for a in res["assignments"]:
        for c in a["candidates"]:
            if not c["broad"]:
                out.setdefault(c["group_id"], (a["wavenumber"], a["relative"]))
    return out


def main():
    only = set(sys.argv[1:])
    names = sorted(f[:-3] for f in os.listdir(SAMPLES) if f.endswith(".dx"))
    for slug in names:
        if only and slug not in only:
            continue
        path = os.path.join(SAMPLES, slug + ".dx")
        x, y = peakfind.load_spectrum(path)
        res = interpret.analyze(x, y)
        rel = committed(res)
        print("\n=== %-20s peaks=%-3d ===" % (slug, res["n_peaks"]))
        for gid, (wn, r) in sorted(rel.items(), key=lambda kv: -kv[1][0]):
            print("   %8.1f  rel %4.2f  %s" % (wn, r, gid))
        for f in res["findings"]:
            print("   [%s/%s] %s" % (f.get("topic"), f.get("confidence"),
                                     f["conclusion"][:150]))


if __name__ == "__main__":
    main()
