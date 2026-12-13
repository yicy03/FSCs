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
import shutil

import pytest

import numpy as np
from pathlib import Path
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, peakfind, knowledge, minerals      # noqa: E402

from browser_runtime import runtime_env, parity_script

JS_HARNESS = os.path.join(ROOT, "build", "parity_harness.js")

CASES = [
    ("1-hexene", [3084, 3000, 2960, 2925, 2870, 2850, 1825, 1647, 1463, 1443,
                  1385, 994, 910]),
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
    ("near divider", [2999.5, 3000, 3000.5]),
    ("incomplete pairs", [1630, 2590, 1715]),
    ("acid dimer", [3000, 2600, 1710]),
    ("ester and alkene", [1742, 1240, 1647, 910, 1820]),
    ("single mineral", [1415]),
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
        findings = interpret.infer_structure(peaks, res)
        out.append({
            "name": name,
            "top": top, "findings": findings, "assignments": res,
            "minerals": minerals.identify(peaks),
            "topics": sorted(f["topic"] for f in findings),
        })
    return out


def normalize(value):
    aliases = {"groupId": "group_id", "statedIntensity": "stated_intensity", "needsAlso": "needs_also",
               "structureNotes": "structure_notes", "ramanStrong": "raman_strong",
               "ramanConfirmed": "raman_confirmed", "ramanNotes": "raman_notes",
               "noiseMultiple": "noise_multiple", "aboveNoise": "above_noise"}
    if isinstance(value, list):
        return [normalize(item) for item in value]
    if isinstance(value, dict):
        return {aliases.get(key, key): normalize(item) for key, item in value.items()}
    return value


def main():
    global CHECKS
    CHECKS = 0
    FAILS.clear()
    if not os.path.exists(JS_HARNESS):
        print("missing %s" % JS_HARNESS)
        return 2
    if shutil.which("node") is None:
        print("SKIP: node is not installed")
        return 0

    py = python_side()
    samples = []
    expected_raw = []
    expected_opt = []
    EXPECT = ["alcohol", "aromatic", "ester", "nitrile"]
    # the built-in demo spectrum, built the same way the browser builds it
    demo_bands = [(3084, .45), (3000, .20), (2960, .55), (2925, .70),
                  (2870, .45), (2850, .55), (1825, .10), (1647, .70),
                  (1463, .85), (1443, .60), (1385, .45), (994, .75), (910, .80)]
    demo_x, demo_y = [], []
    for w in range(4000, 399, -1):
        v = 0.02
        for position, height in demo_bands:
            d = w - position
            v += height * (36 / (d * d + 36))
        demo_x.append(w)
        demo_y.append(v)
    samples.append({"name": "demo-1-hexene.csv",
                    "text": "\n".join("%d,%.6f" % (a, b) for a, b in zip(demo_x, demo_y))})
    expected_raw.append(interpret.analyze(np.asarray(demo_x), np.asarray(demo_y)))
    expected_opt.append(interpret.analyze(np.asarray(demo_x), np.asarray(demo_y),
                                          opts={"expect": EXPECT}))
    for path in sorted((Path(HERE) / "samples").iterdir()):
        if path.suffix not in (".csv", ".dx"):
            continue
        x, y = peakfind.load_spectrum(path)
        samples.append({"name": path.name, "text": path.read_text()})
        expected_raw.append(interpret.analyze(x, y))
        expected_opt.append(interpret.analyze(x, y, opts={"expect": EXPECT}))
    x = list(range(2300, 1599, -1))
    y = [99 - max(0, 20 - abs(wn - 1647)) - max(0, 4 - abs(wn - 1658)) for wn in x]
    raman_peaks = [{"wavenumber": 1647, "relative": 1}]
    samples.append({"name": "transmittance.csv", "text": "\n".join(f"{wn},{val}" for wn, val in zip(x,y)),
                    "raman": raman_peaks, "tol": 2})
    expected_raw.append(interpret.analyze(x, y, x, y, tol=2))
    expected_opt.append(interpret.analyze(x, y, x, y, tol=2, opts={"expect": EXPECT}))
    for name, axis, signal in (
            ("dense.csv", list(range(2000)), [int(idx % 7 in (3, 4)) for idx in range(2000)]),
            ("plateau.csv", [1000 + idx / 2 for idx in range(71)],
             [int(idx % 4 in (1, 2)) for idx in range(71)])):
        samples.append({"name": name, "text": "123oops,4\n" + "\n".join(
            f"{wn},{val}" for wn, val in zip(axis, signal))})
        expected_raw.append(interpret.analyze(axis[::-1], signal[::-1]))
        expected_opt.append(interpret.analyze(axis[::-1], signal[::-1],
                                              opts={"expect": EXPECT}))
    lookups = []
    for wn in sorted({val for group in knowledge.GROUPS for band in group["ranges"] for val in
                      (band["lo"], band["hi"], (band["lo"] + band["hi"]) / 2,
                       min(band["lo"], band["hi"]) - band.get("tolerance", 0),
                       max(band["lo"], band["hi"]) + band.get("tolerance", 0))} | {2195}):
        for mode in ("ir", "raman"):
            lookups.append([wn, mode, [910, 1820, 1570, 1650, 1240, 2600, 1710]])
    payload = {"cases": CASES, "samples": samples, "lookups": lookups}
    result = subprocess.run(["node", "-e", parity_script()], input=json.dumps(payload), capture_output=True,
                            text=True, timeout=180, check=True, cwd=ROOT, env=runtime_env())
    browser = json.loads(result.stdout)
    js = browser["cases"]
    check(len(js) == len(py), "same number of cases")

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

        for field in ("assignments", "findings", "minerals"):
            check(p[field] == normalize(j[field]), "%s: full %s" % (p["name"], field))
    for source, expected, actual in zip(samples, expected_raw, browser["raw"], strict=True):
        for field in ("orientation", "assignments", "findings", "walkthrough", "raman_notes"):
            check(expected[field] == normalize(actual)[field], "%s: %s" % (source["name"], field))
        # The peak LIST must be identical: the same bands, at the same
        # wavenumbers, with the same index and the same relative height.
        # The PROMINENCE is excluded: Python takes it from scipy's
        # find_peaks and the browser computes its own (the distance to the
        # lower of the two shoulders), so the two agree to ~1e-6 but can
        # differ in the last digit.
        py_peaks = [(p["wavenumber"], p["index"], p["relative"], p["intensity"])
                    for p in expected["peaks"]]
        js_peaks = [(p["wavenumber"], p["index"], p["relative"], p["intensity"])
                    for p in normalize(actual)["peaks"]]
        check(py_peaks == js_peaks, "%s: peaks" % source["name"],
              "" if py_peaks == js_peaks else "python=%s js=%s"
              % (py_peaks[:3], js_peaks[:3]))
        worst = 0.0
        for a, b in zip(expected["peaks"], normalize(actual)["peaks"]):
            worst = max(worst, abs(a["prominence"] - b["prominence"]))
        check(worst <= 1e-5, "%s: prominence agrees to 1e-5" % source["name"],
              "(worst difference %g)" % worst)
    mismatches = []
    for (wn, mode, others), actual in zip(lookups, browser["lookups"], strict=True):
        expected = [[hit["group"]["id"], hit["range"], hit["score"], hit["specificity"], hit["broad"], hit["supported"]]
                    for hit in knowledge.lookup(wn, spectrum=mode, wavenumbers=others)]
        if actual != expected:
            mismatches.append((wn, mode))
    check(not mismatches, "%d full ranked IR/Raman lookups" % len(lookups), str(mismatches[:5]))

    # the expectation check must be identical too, and it must not change what
    # the spectrum says: the findings carry only the extra class tags
    for source, expected, actual in zip(samples, expected_opt, browser["expected"], strict=True):
        for field in ("findings", "expected_check"):
            check(expected[field] == normalize(actual)[field],
                  "%s: %s with an expectation" % (source["name"], field))
        plain = [{k: v for k, v in f.items() if k not in ("classes", "expected")}
                 for f in expected_raw[samples.index(source)]["findings"]]
        stripped = [{k: v for k, v in f.items() if k not in ("classes", "expected")}
                    for f in expected["findings"]]
        check(plain == stripped,
              "%s: the expectation does not change the findings" % source["name"])

    # the quick-reference table is projected from the same knowledge base in
    # both engines, so it must come out identical
    py_reference = knowledge.reference_table("ir")
    js_reference = browser.get("reference") or []
    detail = ""
    if py_reference != js_reference:
        for i, (a, b) in enumerate(zip(py_reference, js_reference)):
            if a != b:
                detail = "row %d: python=%s js=%s" % (i, json.dumps(a)[:150],
                                                      json.dumps(b)[:150])
                break
        else:
            detail = "%d rows against %d" % (len(py_reference), len(js_reference))
    check(py_reference == js_reference,
          "the quick-reference table (%d rows)" % len(py_reference), detail)

    print()
    print("=" * 74)
    print("%d checks, %d failures" % (CHECKS, len(FAILS)))
    if FAILS:
        for f in FAILS:
            print("  FAILED: %s" % f)
        return 1
    print("THE JAVASCRIPT ENGINE AGREES WITH THE PYTHON ENGINE")
    return 0


def test_js_python_parity():
    if shutil.which("node") is None:
        pytest.skip("node is not installed")
    assert main() == 0


if __name__ == "__main__":
    sys.exit(main())
