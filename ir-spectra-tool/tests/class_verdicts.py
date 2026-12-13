#!/usr/bin/env python3
"""Every expected class on every spectrum of every set, by verdict.

This is the reviewer's instrument for the class-level score.  The judge's
FALSE-CLAIM count says how often the tool asserts a group that is not
there; this says how often it READS the group that IS there.  A class
that is `found` or `band` was identified; `possible` and `overlapped`
mean the bands were seen but not committed to; `missing` means they were
not; `indeterminate` means the book says the IR cannot settle it (Mayo
Ch. 9 on phosphorus and the halogens), which is the right answer and is
NOT a defect.

Usage:
    python3.12 tests/class_verdicts.py [--sets nist blind blind2] [--csv PATH]
"""
import argparse
import csv
import os
import sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, peakfind          # noqa: E402

SETS = ("nist", "blind", "blind2")
# the book settles these: the IR cannot identify them (Mayo Ch. 9)
BOOK_SETTLED = {"indeterminate"}


def load_expectations(path):
    out = {}
    if not os.path.exists(path):
        return out
    with open(path, encoding="utf-8") as fh:
        header = fh.readline().rstrip("\n").split("\t")
        try:
            c_slug = header.index("slug")
            c_cls = header.index("classes")
        except ValueError:
            c_slug, c_cls = 0, 3
        for line in fh:
            p = line.rstrip("\n").split("\t")
            if len(p) > max(c_slug, c_cls):
                out[p[c_slug].strip()] = [c.strip() for c in p[c_cls].split(",")
                                          if c.strip()]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sets", nargs="*", default=list(SETS))
    ap.add_argument("--csv", default=None)
    args = ap.parse_args()

    rows = []
    per_class = defaultdict(Counter)
    per_set = {}
    for name in args.sets:
        directory = os.path.join(ROOT, "tests", "samples", name)
        tsv = os.path.join(directory, "EXPECTED.tsv")
        expectations = load_expectations(tsv)
        if not expectations:
            print("  (no expectations for %s)" % name)
            continue
        tally = Counter()
        for slug, classes in expectations.items():
            path = os.path.join(directory, slug + ".dx")
            if not os.path.exists(path):
                continue
            try:
                x, y = peakfind.load_spectrum(path)
                res = interpret.analyze(x, y, opts={"expect": classes})
            except Exception as exc:                   # noqa: BLE001
                print("  %-22s ERROR %s" % (slug[:22], exc))
                continue
            for item in res["expected_check"]:
                cls, status = item["class"], item["status"]
                tally[status] += 1
                per_class[cls][status] += 1
                rows.append({"set": name, "slug": slug, "class": cls,
                             "status": status})
        per_set[name] = tally

    print()
    print("CLASS VERDICTS, every expected class on every set")
    print()
    statuses = ["found", "band", "possible", "overlapped", "missing",
                "indeterminate"]
    print("%-18s %s" % ("class", "  ".join("%13s" % s for s in statuses)))
    print("-" * (18 + 15 * len(statuses)))
    for cls in sorted(per_class):
        c = per_class[cls]
        print("%-18s %s" % (cls, "  ".join("%13d" % c.get(s, 0) for s in statuses)))
    print("-" * (18 + 15 * len(statuses)))
    totals = Counter()
    for c in per_class.values():
        totals.update(c)
    print("%-18s %s" % ("TOTAL", "  ".join("%13d" % totals.get(s, 0) for s in statuses)))
    print()
    for name in args.sets:
        if name in per_set:
            t = per_set[name]
            got = t.get("found", 0) + t.get("band", 0)
            print("  %-8s identified %3d / %3d   (%.1f%%)"
                  % (name, got, sum(t.values()),
                     100.0 * got / sum(t.values()) if sum(t.values()) else 0))
    settled = sum(v for s, v in totals.items() if s in BOOK_SETTLED)
    print()
    print("  the book settles %d of them (Mayo Ch. 9); the tool is not wrong"
          " about those" % settled)
    if args.csv:
        with open(args.csv, "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=["set", "slug", "class", "status"])
            w.writeheader()
            w.writerows(rows)
        print("  written: %s" % args.csv)
    return 0


if __name__ == "__main__":
    sys.exit(main())
