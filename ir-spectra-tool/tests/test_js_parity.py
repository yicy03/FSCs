#!/usr/bin/env python3
"""Cross-check the JavaScript engine against the Python engine.

The browser build and the command line tool MUST agree. This runs the same
spectra through both and compares the findings and the top assignment for every
band.

Requires node (for the JS side). Usage: python3.12 tests/test_js_parity.py
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, peakfind      # noqa: E402

JS_HARNESS = os.path.join(ROOT, "build", "parity_harness.js")

CASES = [
    ("1-hexene", [3084, 3000, 1825, 1647, 1463, 1443, 1385, 994, 910]),
    ("n-methylhexanamide", [3300, 1650, 1570, 1465, 1375, 1270]),
    ("alpha-methylstyrene", [3070, 2970, 1630, 1600, 1575, 1495, 1445, 1378,
                             995, 895, 765, 705]),
    ("p-nitrotoluene", [3100, 2940, 2870, 1600, 1515, 1300, 840]),
    ("hexyl acetate", [2960, 2875, 1740, 1242, 1044, 1370]),
    ("natrite", [2968, 2862, 2506, 1778, 1452, 1420, 879, 871, 700]),
    ("kainite", [3500, 3360, 1620, 1450, 1105, 1080, 990, 620, 415, 371]),
    ("2-pentanone", [2963.9, 2960, 1717.4, 1422.9, 1366.0, 1295.5, 1235.5,
                      1170.7, 727.0, 591.9]),
    ("thiophenol", [2565, 1250, 1613, 1450, 750]),
    ("1-hexyne", [3280, 2119, 667, 2950, 2930, 1460, 1370]),
]

FAILS = []
CHECKS = 0


def check(ok, label, detail=""):
    global CHECKS
    CHECKS += 1
    if ok:
        print("  PASS  %s" % label)
    else:
        print("  FAIL  %s %s" % (label, detail))
        FAILS.append(label)


def python_side():
    out = []
    for name, bands in CASES:
        peaks = [{"wavenumber": float(b), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(bands)]
        res = interpret.assign_bands(peaks)
        top = {}
        for a in res:
            prim = [c["name"] for c in a["candidates"] if not c["broad"]]
            top["%.1f" % a["wavenumber"]] = prim[0] if prim else None
        findings = interpret.infer_structure(peaks)
        out.append({
            "name": name,
            "top": top,
            "topics": sorted(f["topic"] for f in findings),
        })
    return out


def main():
    if not os.path.exists(JS_HARNESS):
        print("missing %s" % JS_HARNESS)
        return 2
    if not subprocess.run(["which", "node"], capture_output=True).returncode == 0:
        print("SKIP: node is not installed")
        return 0

    py = python_side()
    with open(JS_HARNESS, encoding="utf-8") as fh:
        harness = fh.read()
    cases_json = json.dumps(CASES)
    harness = harness.replace("__CASES__", cases_json)
    tmp = os.path.join(ROOT, "build", "_parity_run.js")
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(harness)
    r = subprocess.run(["node", tmp], capture_output=True, text=True, timeout=180)
    if r.returncode != 0:
        print("node failed:\n%s" % r.stderr[:2000])
        return 1
    js = json.loads(r.stdout)
    os.unlink(tmp)

    print("JS/Python parity across %d spectra" % len(CASES))
    print()
    for p, j in zip(py, js):
        check(p["name"] == j["name"], "%-22s name" % p["name"])
        for wn, ptop in p["top"].items():
            jtop = j["top"].get(wn)
            check(ptop == jtop,
                  "  %-22s %8s cm-1  python=%-38s js=%s"
                  % (p["name"], wn, ptop, jtop),
                  "" if ptop == jtop else "  <- MISMATCH")
        # the findings' topics
        pt = set(p["topics"])
        jt = set(j["topics"])
        check(pt == jt,
              "  %-22s findings topics" % p["name"],
              "" if pt == jt else " python-only=%s js-only=%s"
              % (sorted(pt - jt), sorted(jt - pt)))

    print()
    print("=" * 74)
    print("%d checks, %d failures" % (CHECKS, len(FAILS)))
    if FAILS:
        for f in FAILS:
            print("  FAILED: %s" % f)
        return 1
    print("THE JAVASCRIPT ENGINE AGREES WITH THE PYTHON ENGINE")
    return 0


if __name__ == "__main__":
    sys.exit(main())
