#!/usr/bin/env python3
"""THE REVIEWER'S COMPARISON — the two measurement conventions, side by side.

WHY THIS FILE EXISTS
--------------------
Round 1 produced two different sets of numbers for the same run, because
the two harnesses used two different definitions:

  * the delegate's harness counts a class as FOUND only when the tool's
    verdict is exactly "found", and counts a class as MISSED only when
    the verdict is exactly "missing";
  * the reviewer's harness counts a class as found when the verdict is
    "found" OR "band" (a band in the class's own window IS an
    identification), and counts a class as missed when the verdict is
    anything else ("possible", "overlapped", "missing").

Neither is wrong; they answer different questions. But a comparison
between two sets only means anything when the SAME convention is used on
both, so this file computes every metric under BOTH conventions and
prints them together.

It also computes the reviewer's STRICT false-claim count (a HIGH finding
that asserts a group the compound does not contain) next to the
delegate's BROAD count (which also fires on a conclusion whose finer
detail - a substitution pattern, an alkyl skeleton - is not what the
structure has). The broad count is the larger number and it is a
different, weaker claim.

Usage:
    python3.12 tests/compare_conventions.py [--blind-dir DIR]
"""
import argparse
import json
import os
import re
import sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

BLIND = os.path.join(ROOT, "tests", "samples", "blind")
TUNED = os.path.join(ROOT, "tests", "samples", "nist")

# The reviewer's own chemistry: which classes a claim names, and the
# words that name them.  Copied from judge_blind.py so that the two
# files cannot drift apart silently.
sys.path.insert(0, HERE)
from judge_blind import (CLASS_WORDS, FORMULA_FREE, IMPLIED,   # noqa: E402
                         _formula_allows, _is_an_offer, read_expectations)


def strict_false_claims(res, expectations):
    """HIGH findings that assert a group the compound does not contain."""
    out = []
    have = set(expectations.get("classes") or [])
    for f in res.get("findings") or []:
        if not (f.get("confidence") or "").lower().startswith("high"):
            continue
        text = f.get("conclusion") or ""
        low = text.lower()
        for cls, words in CLASS_WORDS.items():
            if cls in have:
                continue
            if cls in IMPLIED and (IMPLIED[cls] & have):
                continue
            hit = None
            for w in words:
                wl = w.lower()
                if re.search(r"[+#=]", wl):
                    if wl in low:
                        hit = w
                        break
                elif re.search(r"(?<![a-z0-9])" + re.escape(wl) +
                               r"(?![a-z0-9])", low):
                    hit = w
                    break
            if not hit:
                continue
            if _is_an_offer(text):
                continue
            if cls not in FORMULA_FREE and \
                    _formula_allows(expectations.get("formula", ""), cls):
                continue
            out.append((f.get("topic"), text, cls))
            break
    return out


def measure_set(directory, tsv, limit=None, engine=None):
    """Every metric for one set, under both conventions."""
    interpret, peakfind = engine
    expectations = read_expectations(tsv)
    files = sorted(f for f in os.listdir(directory)
                   if f.endswith(".dx") or f.endswith(".jdx"))
    if limit:
        files = files[:limit]
    rows = []
    for fn in files:
        slug = fn.rsplit(".", 1)[0]
        exp = expectations.get(slug, {"formula": "", "classes": [], "cas": "",
                                      "notes": ""})
        try:
            x, y = peakfind.load_spectrum(os.path.join(directory, fn))
            res = interpret.analyze(x, y)
        except Exception as exc:                       # noqa: BLE001
            print("  %-26s ERROR %s" % (slug[:26], exc))
            continue
        verdicts = {}
        if exp.get("classes"):
            check = interpret.check_expected(
                res.get("assignments") or [], res.get("findings") or [],
                exp["classes"])
            for item in check:
                verdicts[item["class"]] = item["status"]
        rows.append({
            "slug": slug,
            "bands": len(res.get("assignments") or []),
            "assigned": sum(1 for a in res.get("assignments") or []
                            if a.get("candidates")),
            "reliable": sum(1 for a in res.get("assignments") or []
                            if [c for c in a.get("candidates", [])
                                if not c.get("broad")]),
            "high": sum(1 for f in res.get("findings") or []
                        if (f.get("confidence") or "").lower().startswith("high")),
            "strict_false": len(strict_false_claims(res, exp)),
            "verdicts": verdicts,
            "n_expected": len(exp.get("classes") or []),
        })
    return rows


def metrics(rows):
    n = len(rows)
    if not n:
        return {}
    bands = sum(r["bands"] for r in rows)
    assigned = sum(r["assigned"] for r in rows)
    reliable = sum(r["reliable"] for r in rows)
    highs = sum(r["high"] for r in rows)
    strict = sum(r["strict_false"] for r in rows)
    expected = sum(r["n_expected"] for r in rows)

    # convention A: only "found" counts
    found_a = sum(1 for r in rows for c, s in r["verdicts"].items() if s == "found")
    missed_a = sum(1 for r in rows for c, s in r["verdicts"].items() if s == "missing")
    # convention B: "found" or "band" counts, everything else is missed
    found_b = sum(1 for r in rows for c, s in r["verdicts"].items()
                  if s in ("found", "band"))
    missed_b = expected - found_b
    return {
        "compounds": n,
        "bands": bands,
        "assigned": assigned,
        "reliable": reliable,
        "highs": highs,
        "strict_false": strict,
        "expected": expected,
        "found_A": found_a,
        "missed_A": missed_a,
        "found_B": found_b,
        "missed_B": missed_b,
        "recovery": 100.0 * assigned / bands if bands else 0,
        "reliable_recovery": 100.0 * reliable / bands if bands else 0,
        "strict_false_per_compound": strict / n,
        "found_A_pct": 100.0 * found_a / expected if expected else 0,
        "found_B_pct": 100.0 * found_b / expected if expected else 0,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--blind-dir", default=BLIND)
    ap.add_argument("--blind-tsv", default=None)
    ap.add_argument("--tuned-tsv", default=None)
    ap.add_argument("--engine-dir", default=None,
                    help="the irana package to measure (default: this tree)")
    args = ap.parse_args()

    # The engine is loaded EXPLICITLY, so that a worktree's engine can be
    # measured.  Without this the script silently measures whichever
    # `irana` happens to be importable, which is not always the one under
    # review.
    engine_dir = os.path.abspath(args.engine_dir or ROOT)
    if engine_dir not in sys.path:
        sys.path.insert(0, engine_dir)
    for name in list(sys.modules):
        if name == "irana" or name.startswith("irana."):
            del sys.modules[name]
    from irana import interpret, peakfind          # noqa: E402
    print("engine: %s" % interpret.__file__)

    blind_tsv = args.blind_tsv or os.path.join(args.blind_dir, "EXPECTED.tsv")
    tuned_tsv = args.tuned_tsv or os.path.join(TUNED, "EXPECTED.tsv")

    print("THE REVIEWER'S COMPARISON")
    print("Both sets, every metric, under both conventions.")
    print()
    engine = (interpret, peakfind)
    tuned = measure_set(TUNED, tuned_tsv, engine=engine)
    blind = measure_set(args.blind_dir, blind_tsv, engine=engine)
    mt, mb = metrics(tuned), metrics(blind)

    def line(label, key, fmt="%s"):
        a = fmt % mt.get(key, 0)
        b = fmt % mb.get(key, 0)
        try:
            d = float(b) - float(a)
            delta = "%+.2f" % d
        except (TypeError, ValueError):
            delta = "-"
        print("  %-34s %12s %12s %10s" % (label, a, b, delta))

    print("METRIC                                   TUNING       BLIND   BLIND-TUN")
    print("-" * 72)
    line("compounds", "compounds")
    line("bands", "bands")
    line("band recovery %", "recovery", "%.1f")
    line("reliable band recovery %", "reliable_recovery", "%.1f")
    line("HIGH findings", "highs")
    line("strict false HIGH claims", "strict_false")
    line("strict false per compound", "strict_false_per_compound", "%.3f")
    line("expected class instances", "expected")
    print()
    print("  convention A: only the verdict 'found' counts as found")
    line("  found", "found_A")
    line("  found %", "found_A_pct", "%.1f")
    line("  missed (verdict 'missing')", "missed_A")
    print()
    print("  convention B: 'found' or 'band' counts as found")
    line("  found", "found_B")
    line("  found %", "found_B_pct", "%.1f")
    line("  missed (everything else)", "missed_B")
    print()
    print("THE HEADLINE: the gap between the two sets, under each convention.")
    for key, name in (("found_A_pct", "found % (A)"),
                      ("found_B_pct", "found % (B)"),
                      ("strict_false_per_compound", "strict false per compound")):
        gap = mb.get(key, 0) - mt.get(key, 0)
        print("  %-32s %+.2f" % (name, gap))
    return 0


if __name__ == "__main__":
    sys.exit(main())
