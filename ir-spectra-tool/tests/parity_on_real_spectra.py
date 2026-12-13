#!/usr/bin/env python3
"""Run the BROWSER engine and the PYTHON engine over the real spectra.

The parity test (`tests/test_js_parity.py`) compares the two engines on
SYNTHETIC band lists. This compares them on the real held-out spectra
and on the FULL result - the structural findings, not only the ranked
candidates - because the round-2 changes are all in the structural
rules, and a finding is what the user actually reads.

The browser side goes through the whole path: parse the file, preprocess
it, find the peaks, assign them, infer the structure. The Python side
does the same. If the two ever disagree on a real spectrum, the browser
tells the user something the command line does not.

Usage:
    python3.12 tests/parity_on_real_spectra.py [--dir DIR] [--limit N]
"""
import argparse
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, peakfind          # noqa: E402

HARNESS = os.path.join(ROOT, "build", "parity_harness.js")


def findings_of(res):
    """The structural findings, in a comparable form."""
    return sorted((f.get("confidence") or "", f.get("topic") or "",
                   f.get("conclusion") or "") for f in res.get("findings") or [])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=os.path.join(ROOT, "tests", "samples", "blind"))
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()

    files = sorted(f for f in os.listdir(args.dir)
                   if f.endswith(".dx") or f.endswith(".jdx"))
    if args.limit:
        files = files[:args.limit]

    samples = []
    python_results = {}
    for fn in files:
        slug = fn.rsplit(".", 1)[0]
        with open(os.path.join(args.dir, fn), encoding="utf-8",
                  errors="replace") as fh:
            text = fh.read()
        samples.append({"name": slug, "text": text, "tol": 6.0})
        x, y = peakfind.load_spectrum(os.path.join(args.dir, fn))
        python_results[slug] = findings_of(interpret.analyze(x, y))

    payload = {"samples": samples, "lookups": [], "cases": []}
    proc = subprocess.run(["node", HARNESS], input=json.dumps(payload),
                          capture_output=True, text=True)
    if proc.returncode != 0:
        print("the browser harness failed:\n%s" % proc.stderr[-2000:])
        return 2
    browser = json.loads(proc.stdout)

    same = 0
    diffs = []
    for i, sample in enumerate(samples):
        slug = sample["name"]
        py = set(python_results[slug])
        br = set(findings_of(browser["raw"][i]))
        if py == br:
            same += 1
        else:
            diffs.append((slug, py - br, br - py))

    print("PARITY ON THE REAL SPECTRA")
    print("directory: %s" % args.dir)
    print("spectra: %d" % len(files))
    print("identical structural findings: %d / %d" % (same, len(files)))
    for slug, only_py, only_br in diffs:
        print()
        print("  %s" % slug)
        for item in sorted(only_py):
            print("    python only : %s" % (item[2][:96],))
        for item in sorted(only_br):
            print("    browser only: %s" % (item[2][:96],))
    return 0 if not diffs else 1


if __name__ == "__main__":
    sys.exit(main())
