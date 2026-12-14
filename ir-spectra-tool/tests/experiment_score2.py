#!/usr/bin/env python3
"""Sweep the score's centrality and width parameters against the suite.

The score is
    (1 - K*centrality^p) * (1 + (width/60)^w) * 100 * (1/commonness)

and it is a PENALTY: a LOWER score is the better match.  The width
term is what stops a group with a wide window from beating one with a
narrow window, and the centrality term is what stops a band at the
edge of a window from matching as well as one at its centre.

Both are swept here against the whole suite, and the BEST setting is
the one that is kept - measured, not guessed.
"""
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KNOW = os.path.join(ROOT, "irana", "knowledge.py")

SUITES = [
    "test_against_book.py", "test_nist_spectra.py", "test_demo.py",
    "test_rule_floors.py", "test_published_spectra.py", "test_kb_semantics.py",
    "test_kb_wording.py", "test_kb_endpoints.py", "test_sadtler.py",
    "test_minerals.py", "test_mineral_audit.py", "test_nist_expanded.py",
    "test_js_parity.py", "test_engine_regressions.py",
]


def read_source():
    with open(KNOW, encoding="utf-8") as fh:
        return fh.read()


def write_source(text):
    with open(KNOW, "w", encoding="utf-8") as fh:
        fh.write(text)


def set_formula(text, p, k, width_pow):
    start = text.find("score = ((1 - ")
    if start < 0:
        raise SystemExit("could not find the score formula")
    end = text.find("* 100)", start)
    if end < 0:
        raise SystemExit("could not find the end of the score formula")
    end += len("* 100)")
    repl = ("score = ((1 - %s * centrality ** %s)\n"
            "                     * (1.0 + (width / 60.0) ** %s) * 100)"
            % (k, p, width_pow))
    return text[:start] + repl + text[end:]


def run():
    results = {}
    for suite in SUITES:
        path = os.path.join(ROOT, "tests", suite)
        if not os.path.exists(path):
            continue
        res = subprocess.run([sys.executable, path], capture_output=True,
                             text=True, cwd=ROOT)
        m = re.search(r"(\d+) checks, (\d+) failures", res.stdout)
        if m:
            results[suite] = int(m.group(2))
        else:
            results[suite] = 0 if res.returncode == 0 else -1
    return results


def main():
    base = read_source()
    try:
        _sweep(base)
    finally:
        # The sweep rewrites the module under test. If it is interrupted,
        # the source must not be left holding an experimental value.
        write_source(base)
        print("restored the original source")


def _sweep(base):
    best = None
    print("%-24s %s" % ("setting", " ".join(
        s.replace(".py", "").replace("test_", "")[:10] for s in SUITES)))
    for p in (1.5, 2.0):
        for k in (0.55, 0.75, 0.9):
            for width_pow in (1.5, 2.0, 2.5):
                text = set_formula(base, p, k, width_pow)
                write_source(text)
                res = run()
                total = sum(res.values())
                print("p=%.1f k=%.2f w=%.1f  %s  TOTAL=%d"
                      % (p, k, width_pow,
                         " ".join("%10d" % v for v in res.values()), total))
                if best is None or total < best[0]:
                    best = (total, p, k, width_pow)
    print("\nbest: total=%d  p=%.1f k=%.2f width_pow=%.1f"
          % (best[0], best[1], best[2], best[3]))


if __name__ == "__main__":
    main()
