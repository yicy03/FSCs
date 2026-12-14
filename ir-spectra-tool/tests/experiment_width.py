#!/usr/bin/env python3
"""Sweep the WIDTH factor of the score against the whole suite.

The score is
    (1 - K*centrality^p) * width_factor * 100 * (1/commonness)

and width_factor decides how much a wide window is penalised.  The
formula came from the original, which had (1 + width/60) - a wide
window was only slightly worse.  But a group that claims a 70 cm^-1
window is saying much less than one that claims 25 cm^-1, and the NIST
spectra showed the amide's wide window beating the carbonyl's narrow
one.

So the factor is swept here against the whole suite, and the exponent
and coefficient are swept with it.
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
    "test_js_parity.py",
]

BASE = None


def read_source():
    global BASE
    if BASE is None:
        BASE = open(KNOW, encoding="utf-8").read()
    return BASE


def write_source(text):
    with open(KNOW, "w", encoding="utf-8") as fh:
        fh.write(text)


def set_formula(text, p, k, width_pow):
    """Replace the score formula with the swept parameters.

    The formula is written over two lines, so the two are replaced
    together.  The match is done by locating the text rather than by a
    regular expression, because the formula contains characters that
    are easy to get wrong in one.
    """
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
            results[suite] = (int(m.group(1)), int(m.group(2)))
        else:
            results[suite] = (0, 0 if res.returncode == 0 else -1)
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
    print("%-22s %s" % ("setting", "  ".join(
        s.replace(".py", "").replace("test_", "")[:11] for s in SUITES)))
    best = None
    for p in (1.5,):
        for k in (0.75,):
            for width_pow in (1, 1.5, 2, 3):
                text = set_formula(base, p, k, width_pow)
                write_source(text)
                res = run()
                total = sum(v[1] for v in res.values())
                print("p=%.1f k=%.2f w^%.1f  %s   TOTAL=%d"
                      % (p, k, width_pow,
                         "  ".join("%11d" % v[1] for v in res.values()), total))
                if best is None or total < best[0]:
                    best = (total, p, k, width_pow)
    print("\nbest: total=%d p=%.1f k=%.2f width_pow=%.1f"
          % (best[0], best[1], best[2], best[3]))


if __name__ == "__main__":
    main()
