#!/usr/bin/env python3
"""Sweep the scoring exponent and report which suites pass.

The score is
    (1 - K*centrality^p) * width_factor * 100 * commonness_factor

centrality is 1 at the window's centre and 0 at its edge, so p decides
how sharply a band away from the centre is punished.  p=2 is too
forgiving: a band a third of the way from the edge of a 100 cm^-1
window still keeps 94 % of the score, so the generic "sp2 C-H" region
3100-3000 beat the specific terminal =CH2 stretch at 3080.

This sweeps p and K and runs the whole suite for each, so the choice is
made on evidence rather than taste.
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
    "test_kb_wording.py", "test_kb_endpoints.py", "test_acetophenone.py",
    "test_figure412.py", "test_nist_expanded.py",
]

ORIG = None


def read_source():
    global ORIG
    if ORIG is None:
        ORIG = open(KNOW, encoding="utf-8").read()
    return ORIG


def write_source(text):
    with open(KNOW, "w", encoding="utf-8") as fh:
        fh.write(text)


def set_formula(text, p, k):
    pattern = re.compile(
        r"score = \(\(1 - ([\d.]+) \* centrality \* centrality\)"
        r" \* width_factor \* 100\)")
    if not pattern.search(text):
        pattern = re.compile(
            r"score = \(\(1 - ([\d.]+) \* centrality \* centrality\)\s*\*"
            r"\s*\(1\.0 \+ 60\.0 / \(60\.0 \+ width\)\) \* 100\)")
    repl = "score = ((1 - %s * centrality ** %s) * width_factor * 100)" % (k, p)
    out, n = pattern.subn(repl, text)
    if n == 0:
        raise SystemExit("could not find the score formula")
    return out


def run_suites():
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
            ok = res.returncode == 0
            results[suite] = (0, 0 if ok else 1)
    return results


def main():
    base = read_source()
    print("%-10s %-8s %s" % ("p", "K", "  ".join(s.replace(".py", "").replace("test_", "")
                                                for s in SUITES)))
    for p in (1.5, 2.0, 2.5, 3.0):
        for k in (0.55, 0.75, 0.95):
            text = set_formula(base, p, k)
            write_source(text)
            res = run_suites()
            total_fail = sum(v[1] for v in res.values())
            print("%-10s %-8s %s   TOTAL_FAIL=%d" % (
                p, k, "  ".join("%2d" % v[1] for v in res.values()), total_fail))
    write_source(base)
    print("restored the original source")


if __name__ == "__main__":
    main()
