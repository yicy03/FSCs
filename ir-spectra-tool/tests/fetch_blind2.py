#!/usr/bin/env python3
"""Download the SECOND held-out set and write its expectations.

The expectations are written from the COMPOUND'S OWN NAME AND FORMULA,
before the tool sees a spectrum - the file this produces is the ground
truth the measurement is scored against, so it must not be touched
afterwards.

Every download is VERIFIED against the spectrum's own `##CAS REGISTRY NO=`
header: the WebBook's index page sometimes links a spectrum of a
different compound, and a silent wrong download is worse than none.

The set lives in its own directory.  The first held-out set
(tests/samples/blind/) keeps its identity: it is the set the round-2
and round-3 fixes were measured against.

Usage:
    python3.12 tests/fetch_blind2.py [--limit N]
"""
import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, ROOT)

import probe_nist as probe                     # noqa: E402
from blind2_candidates import rows            # noqa: E402

OUT = os.path.join(ROOT, "tests", "samples", "blind2")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)

    candidates = rows()
    if args.limit:
        candidates = candidates[:args.limit]

    kept = []
    failures = []
    for i, (slug, cas, formula, classes, notes) in enumerate(candidates, 1):
        best = probe.best_spectrum(cas)
        if best is None:
            failures.append((slug, cas, "no verified IR spectrum"))
            print("%3d/%d %-28s %-14s NO SPECTRUM"
                  % (i, len(candidates), slug[:28], cas), flush=True)
            continue
        path = os.path.join(OUT, slug + ".dx")
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(best["text"])
        kept.append({"slug": slug, "cas": cas, "formula": formula,
                     "classes": classes, "notes": notes,
                     "npoints": best["npoints"], "index": best["index"],
                     "units": best["units"], "title": best["title"]})
        print("%3d/%d %-28s %-14s OK  index=%d npoints=%-6d %s"
              % (i, len(candidates), slug[:28], cas, best["index"],
                 best["npoints"], best["title"][:34]), flush=True)

    # the expectations, written from the candidate list, not from the tool
    exp = os.path.join(OUT, "EXPECTED.tsv")
    with open(exp, "w", encoding="utf-8") as fh:
        fh.write("slug\tcas\tformula\tclasses\tnotes\n")
        for r in kept:
            fh.write("%s\t%s\t%s\t%s\t%s\n"
                     % (r["slug"], r["cas"], r["formula"], r["classes"],
                        r["notes"]))
    # the manifest of what was fetched
    with open(os.path.join(OUT, "MANIFEST.tsv"), "w", encoding="utf-8") as fh:
        fh.write("slug\tcas\tindex\tnpoints\tunits\ttitle\n")
        for r in kept:
            fh.write("%s\t%s\t%d\t%d\t%s\t%s\n"
                     % (r["slug"], r["cas"], r["index"], r["npoints"],
                        r["units"] or "", r["title"] or ""))
    with open(os.path.join(OUT, "FAILURES.tsv"), "w", encoding="utf-8") as fh:
        fh.write("slug\tcas\treason\n")
        for slug, cas, why in failures:
            fh.write("%s\t%s\t%s\n" % (slug, cas, why))

    print()
    print("downloaded: %d   failed: %d   -> %s"
          % (len(kept), len(failures), OUT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
