#!/usr/bin/env python3
"""Compare the class verdicts of TWO engines over the same spectra.

The two engines are the published tree and a candidate tree, and the
question is which one reads the corpus better.  The comparison runs each
engine in its own subprocess with its own PYTHONPATH, because the
`irana` package is imported by name and two copies cannot coexist in one
interpreter.

Usage:
    python3.12 tests/compare_engines.py --engine DIR [--engine DIR ...]
"""
import argparse
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

RANK = {"missing": 0, "overlapped": 1, "possible": 2,
        "indeterminate": 3, "band": 4, "found": 5}

WORKER = r'''
import os, sys, json
sys.path.insert(0, TESTS)
from irana import interpret, peakfind
R = ROOT
out = {}
for d in ("nist", "blind", "blind2", "blind3"):
    path_tsv = os.path.join(R, "tests", "samples", d, "EXPECTED.tsv")
    if not os.path.exists(path_tsv):
        continue
    with open(path_tsv, encoding="utf-8") as fh:
        head = fh.readline().rstrip("\n").split("\t")
        cs = head.index("slug")
        cc = head.index("classes")
        for line in fh:
            p = line.rstrip("\n").split("\t")
            if len(p) <= max(cs, cc):
                continue
            slug = p[cs].strip()
            classes = [c.strip() for c in p[cc].split(",") if c.strip()]
            path = os.path.join(R, "tests", "samples", d, slug + ".dx")
            if not os.path.exists(path):
                continue
            try:
                x, y = peakfind.load_spectrum(path)
                res = interpret.analyze(x, y, opts={"expect": classes})
            except Exception:
                continue
            for item in res["expected_check"]:
                if item["class"] in classes:
                    out["%s/%s/%s" % (d, slug, item["class"])] = item["status"]
print("@@@" + json.dumps(out))
'''


def run(engine_dir):
    src = WORKER.replace("TESTS", repr(HERE)).replace("ROOT", repr(ROOT))
    env = dict(os.environ)
    env["PYTHONPATH"] = engine_dir
    proc = subprocess.run([sys.executable, "-c", src], capture_output=True,
                          text=True, env=env)
    for line in reversed(proc.stdout.strip().splitlines()):
        if line.startswith("@@@"):
            return json.loads(line[3:])
    print("engine %s failed:\n%s\n%s"
          % (engine_dir, proc.stdout[-500:], proc.stderr[-500:]))
    return {}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", action="append", required=True)
    args = ap.parse_args()

    results = []
    for e in args.engine:
        verdicts = run(e)
        results.append((e, verdicts))
        counts = {}
        for v in verdicts.values():
            counts[v] = counts.get(v, 0) + 1
        good = counts.get("found", 0) + counts.get("band", 0)
        print("engine %s" % e)
        print("   verdicts=%d  identified=%d (%.1f%%)  %s"
              % (len(verdicts), good, 100.0 * good / len(verdicts) if verdicts else 0,
                 counts))

    if len(results) == 2:
        (ea, va), (eb, vb) = results
        diffs = []
        for k in set(va) | set(vb):
            a, b = va.get(k), vb.get(k)
            if a != b:
                diffs.append((k, a, b))
        print()
        print("verdicts that differ: %d" % len(diffs))
        better = [d for d in diffs
                  if RANK.get(d[1], 0) > RANK.get(d[2], 0)]
        worse = [d for d in diffs
                 if RANK.get(d[1], 0) < RANK.get(d[2], 0)]
        print("  %s is BETTER on %d" % (os.path.basename(ea), len(better)))
        for k, a, b in sorted(better):
            print("     %-54s %s=%-14s %s=%s"
                  % (k, os.path.basename(ea), a, os.path.basename(eb), b))
        print("  %s is WORSE on %d" % (os.path.basename(ea), len(worse)))
        for k, a, b in sorted(worse):
            print("     %-54s %s=%-14s %s=%s"
                  % (k, os.path.basename(ea), a, os.path.basename(eb), b))
    return 0


if __name__ == "__main__":
    sys.exit(main())
