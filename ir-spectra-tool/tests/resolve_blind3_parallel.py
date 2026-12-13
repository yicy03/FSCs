#!/usr/bin/env python3
"""Resolve the third set's candidates BY NAME, in parallel, and verify them.

The serial version took eleven minutes for sixty-two compounds, because
each one takes a name search, an index page and one spectrum per index.
Four workers make it a minute and a half, and the WebBook is not
overwhelmed by four.

Every answer is verified twice:
  * the CAS must be the one the WebBook's name search returned, and
  * the spectrum's own `##TITLE=` must look like the compound asked for.

A candidate that fails either test is recorded as a failure and is NOT
stored, because a wrong CAS yields a perfectly good spectrum of a
DIFFERENT compound (CAS 78-92-3 is isopropanol, not butanone).

Usage:
    python3.12 tests/resolve_blind3_parallel.py [--workers N] [--write]
"""
import argparse
import json
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, ROOT)

import probe_nist as probe                      # noqa: E402
import resolve_cas as resolve                  # noqa: E402
from resolve_blind3 import WANTED              # noqa: E402

RESOLVED = os.path.join(HERE, "blind3_resolved.json")


def name_matches(title, slug):
    """Does the file's own title look like the compound we asked for?"""
    t = (title or "").lower()
    words = [w for w in re.split(r"[^a-z0-9]+", slug.lower()) if len(w) > 2]
    if not words:
        return True
    hits = sum(1 for w in words if w[:4] in t)
    return hits >= max(1, len(words) - 1)


def one(candidate):
    slug, name, formula, classes, note = candidate
    cas, title = resolve.resolve(name)
    if cas is None:
        return (slug, None, formula, classes, note, "no CAS for %r" % name)
    dashed = "%s-%s-%s" % (cas[:-3], cas[-3:-1], cas[-1:]) if len(cas) > 4 else cas
    best = probe.best_spectrum(dashed)
    if best is None:
        return (slug, dashed, formula, classes, note,
                "the WebBook holds no IR spectrum for %s" % name)
    if not name_matches(best["title"], slug):
        return (slug, dashed, formula, classes, note,
                "the file is titled %r" % (best["title"] or ""))
    return (slug, dashed, formula, classes, note, None,
            best["npoints"], best["index"], best["units"], best["title"])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()

    results, failures = [], []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        for out in pool.map(one, WANTED):
            if out[5] is None:
                slug, cas, formula, classes, note, _, npts, index, units, title = out
                results.append({"slug": slug, "cas": cas, "formula": formula,
                                "classes": classes, "note": note,
                                "npoints": npts, "index": index,
                                "units": units, "title": title})
                print("OK   %-26s %-12s %-30s npts=%d"
                      % (slug[:26], cas, (title or "")[:30], npts), flush=True)
            else:
                slug, cas, formula, classes, note, why = out
                failures.append({"slug": slug, "cas": cas, "reason": why})
                print("FAIL %-26s %-12s %s" % (slug[:26], cas or "-", why),
                      flush=True)

    print()
    print("resolved: %d   failed: %d   of %d candidates"
          % (len(results), len(failures), len(WANTED)))
    if args.write:
        with open(RESOLVED, "w", encoding="utf-8") as fh:
            json.dump(results, fh, indent=1)
        print("written: %s" % RESOLVED)
        with open(os.path.join(HERE, "blind3_failures.json"), "w",
                  encoding="utf-8") as fh:
            json.dump(failures, fh, indent=1)
    return 0


if __name__ == "__main__":
    sys.exit(main())
