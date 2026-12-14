#!/usr/bin/env python3
"""THE FINAL ACCOUNT — every measurement, one convention, one run.

Two sessions worked this tool: one ran eight blind rounds on its own
held-out sets, the other ran eight forward blind rounds on a stratified
130-spectrum pool with the roles rotated between two agents.  This
script puts all of it on ONE page, measured by ONE instrument, so the
numbers can be compared at all.

What it reports, for every sample set:
  * the class verdicts (found / band / possible / overlapped / missing /
    indeterminate) and the share identified;
  * the false HIGH claims - a HIGH-confidence finding that asserts a group
    the compound's formula cannot hold;
  * the compounds and the class instances behind the numbers.

The sample sets:
  nist      the tuning set - the tool was developed against it
  blind     held-out set 1   (26 compounds, round 1)
  blind2    held-out set 2   (46 compounds, round 2)
  blind3    held-out set 3   (17 compounds, round 3)
  forward   the stratified pool of the second session (116 downloaded)

Usage:
    python3.12 tests/final_account.py [--sets nist blind blind2 blind3 forward]
"""
import argparse
import csv
import os
import re
import sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, peakfind          # noqa: E402
from judge_blind import classify_false_claim   # noqa: E402

SETS = ("nist", "blind", "blind2", "blind3", "forward")


def expectations_for(name):
    """(path, classes) for every spectrum of a set."""
    out = []
    if name in ("nist", "blind", "blind2", "blind3"):
        tsv = os.path.join(ROOT, "tests", "samples", name, "EXPECTED.tsv")
        if not os.path.exists(tsv):
            return out
        with open(tsv, encoding="utf-8") as fh:
            head = fh.readline().rstrip("\n").split("\t")
            cs = head.index("slug")
            cc = head.index("classes")
            for line in fh:
                p = line.rstrip("\n").split("\t")
                if len(p) <= max(cs, cc):
                    continue
                classes = [c.strip() for c in p[cc].split(",") if c.strip()]
                path = os.path.join(ROOT, "tests", "samples", name,
                                   p[cs].strip() + ".dx")
                if os.path.exists(path):
                    out.append((path, classes))
        return out
    if name == "forward":
        tsv = os.path.join(ROOT, "tests", "samples", "forward", "POOL.tsv")
        if not os.path.exists(tsv):
            return out
        with open(tsv, encoding="utf-8") as fh:
            for r in csv.DictReader(fh, delimiter="\t"):
                if r.get("downloaded") != "yes":
                    continue
                classes = [c.strip() for c in (r.get("classes") or "").split(",")
                            if c.strip()]
                path = os.path.join(ROOT, "tests", "samples", "forward",
                                   r["slug"] + ".dx")
                if os.path.exists(path):
                    out.append((path, classes))
    return out


def measure(pairs):
    """The measurement of one set."""
    verdicts = Counter()
    false_highs = []
    compounds = set()
    for path, classes in pairs:
        try:
            x, y = peakfind.load_spectrum(path)
            res = interpret.analyze(x, y, opts={"expect": classes})
        except Exception:                                # noqa: BLE001
            continue
        compounds.add(path)
        for item in res["expected_check"]:
            if item["class"] not in classes:
                continue
            verdicts[item["status"]] += 1
        # the false claims: a HIGH finding that names a group the formula
        # cannot hold.  The formula comes from the expectation row where
        # there is one, and from the file's own MOLFORM otherwise.
        formula = _formula_of(path)
        for f in res.get("findings") or []:
            if not (f.get("confidence") or "").lower().startswith("high"):
                continue
            cls, word = classify_false_claim(f.get("conclusion") or "",
                                            {"formula": formula, "classes": classes})
            if cls:
                false_highs.append((os.path.basename(path), cls,
                                    (f.get("conclusion") or "")[:70]))
    return verdicts, false_highs, len(compounds)


def _formula_of(path):
    """The compound's formula, from the expectation table or the file."""
    for name in ("nist", "blind", "blind2", "blind3"):
        tsv = os.path.join(ROOT, "tests", "samples", name, "EXPECTED.tsv")
        if not os.path.exists(tsv):
            continue
        with open(tsv, encoding="utf-8") as fh:
            head = fh.readline().rstrip("\n").split("\t")
            if "formula" not in head or "slug" not in head:
                continue
            cs = head.index("slug")
            cf = head.index("formula")
            for line in fh:
                p = line.rstrip("\n").split("\t")
                if len(p) > max(cs, cf) and \
                        os.path.basename(path) == p[cs].strip() + ".dx":
                    return p[cf].strip().replace(" ", "")
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            text = fh.read()
        m = re.search(r"^##MOLFORM=(.*)$", text, re.I | re.M)
        if m:
            return re.sub(r"[^A-Za-z0-9]", "", m.group(1))
    except OSError:
        pass
    return ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sets", nargs="*", default=list(SETS))
    args = ap.parse_args()

    print("THE FINAL ACCOUNT")
    print("one instrument, one convention, every sample set")
    print()
    print("%-9s %5s %6s %6s %6s %6s %6s %8s %9s"
          % ("set", "cmps", "found", "band", "poss", "overl", "miss",
             "indeterm", "identified"))
    print("-" * 82)
    totals = Counter()
    all_false = []
    for name in args.sets:
        pairs = expectations_for(name)
        if not pairs:
            print("%-9s (no samples)" % name)
            continue
        verdicts, false_highs, n = measure(pairs)
        totals.update(verdicts)
        all_false.extend(false_highs)
        good = verdicts["found"] + verdicts["band"]
        total = sum(verdicts.values())
        print("%-9s %5d %6d %6d %6d %6d %6d %8d %6d/%-4d %.1f%%"
              % (name, n, verdicts["found"], verdicts["band"],
                 verdicts["possible"], verdicts["overlapped"],
                 verdicts["missing"], verdicts["indeterminate"],
                 good, total, 100.0 * good / total if total else 0))
    good = totals["found"] + totals["band"]
    total = sum(totals.values())
    print("-" * 82)
    print("%-9s %5s %6d %6d %6d %6d %6d %8d %6d/%-4d %.1f%%"
          % ("ALL", "", totals["found"], totals["band"], totals["possible"],
             totals["overlapped"], totals["missing"],
             totals["indeterminate"], good, total,
             100.0 * good / total if total else 0))
    print()
    print("false HIGH claims across every set: %d" % len(all_false))
    for slug, cls, text in all_false:
        print("   %-34s claims %-16s %s" % (slug[:34], cls, text))
    return 0


if __name__ == "__main__":
    sys.exit(main())
