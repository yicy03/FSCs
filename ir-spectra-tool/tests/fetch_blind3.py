#!/usr/bin/env python3
"""Download the THIRD held-out set, from names to verified spectra.

The set's compounds are named, not numbered: `tests/blind3_resolved.json`
holds what the WebBook's own name search returned for each of them, and
this script fetches the spectrum and verifies it against the file's own
`##TITLE=` and `##CAS REGISTRY NO=` before it is kept.

WHY THE VERIFICATION IS TWICE
------------------------------
Round 6 found two cards whose name did not match their contents
(CAS 98-10-2 is benzenesulfonamide, not a sulfonyl chloride), and the
reviewer's third candidate list was written with a dozen CAS numbers from
memory, most of them wrong - CAS 78-92-3 is isopropanol, not butanone.
So:

  * the CAS comes from the WebBook's NAME search, not from memory;
  * the spectrum is kept only if its own title matches the name that was
    asked for and its own CAS matches the CAS that was requested;
  * a candidate that fails either test is recorded as a failure with the
    reason, and is NOT stored.

Usage:
    python3.12 tests/fetch_blind3.py [--limit N]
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

import probe_nist as probe                      # noqa: E402

OUT = os.path.join(ROOT, "tests", "samples", "blind3")
RESOLVED = os.path.join(HERE, "blind3_resolved.json")


def name_matches(title, slug):
    """Does the file's own title look like the compound we asked for?

    The comparison is on the DISTINCTIVE words, and the WebBook writes
    its titles backwards ("Acetic acid, sodium salt", "Propanoic acid,
    ethyl ester"), so both orders are tried.
    """
    t = (title or "").lower()
    words = [w for w in re.split(r"[^a-z0-9]+", slug.lower()) if len(w) > 2]
    if not words:
        return True
    hits = sum(1 for w in words if w[:4] in t)
    return hits >= max(1, len(words) - 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)

    if not os.path.exists(RESOLVED):
        print("missing %s - run tests/resolve_blind3.py --write first"
              % RESOLVED)
        return 2
    with open(RESOLVED, encoding="utf-8") as fh:
        candidates = json.load(fh)
    if args.limit:
        candidates = candidates[:args.limit]

    kept, failures = [], []
    for i, c in enumerate(candidates, 1):
        slug, cas = c["slug"], c["cas"]
        best = probe.best_spectrum(cas)
        if best is None:
            failures.append((slug, cas, "no verified IR spectrum"))
            print("%3d/%d %-26s %-12s NO SPECTRUM"
                  % (i, len(candidates), slug[:26], cas), flush=True)
            continue
        if not name_matches(best["title"], slug):
            failures.append((slug, cas, "the file is titled %r"
                             % (best["title"] or "")))
            print("%3d/%d %-26s %-12s TITLE MISMATCH: %s"
                  % (i, len(candidates), slug[:26], cas,
                     (best["title"] or "")[:34]), flush=True)
            continue
        with open(os.path.join(OUT, slug + ".dx"), "w", encoding="utf-8") as fh:
            fh.write(best["text"])
        c = dict(c)
        c["npoints"] = best["npoints"]
        c["index"] = best["index"]
        c["units"] = best["units"]
        kept.append(c)
        print("%3d/%d %-26s %-12s OK  index=%d npoints=%-6d %s"
              % (i, len(candidates), slug[:26], cas, best["index"],
                 best["npoints"], (best["title"] or "")[:26]), flush=True)

    exp = os.path.join(OUT, "EXPECTED.tsv")
    with open(exp, "w", encoding="utf-8") as fh:
        fh.write("slug\tcas\tformula\tclasses\tnotes\n")
        for c in kept:
            fh.write("%s\t%s\t%s\t%s\t%s\n"
                     % (c["slug"], c["cas"], c["formula"], c["classes"],
                        c["note"]))
    with open(os.path.join(OUT, "MANIFEST.tsv"), "w", encoding="utf-8") as fh:
        fh.write("slug\tcas\tnpoints\tunits\ttitle\n")
        for c in kept:
            fh.write("%s\t%s\t%d\t%s\t%s\n"
                     % (c["slug"], c["cas"], c["npoints"], c["units"] or "",
                        c.get("title") or ""))
    with open(os.path.join(OUT, "FAILURES.tsv"), "w", encoding="utf-8") as fh:
        fh.write("slug\tcas\treason\n")
        for slug, cas, why in failures:
            fh.write("%s\t%s\t%s\n" % (slug, cas, why))

    print()
    print("downloaded: %d   failed: %d   -> %s" % (len(kept), len(failures), OUT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
