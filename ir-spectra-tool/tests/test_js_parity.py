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
from pathlib import Path
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, peakfind, knowledge, minerals      # noqa: E402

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
    ("near divider", [2999.5, 3000, 3000.5]),
    ("Thompson Fig 2.18", [2825, 2714, 1724]),
    ("masked aldehyde upper leg", [2714, 1724]),
    ("Nakamoto Fig 2.20 solid cis", [1975, 1933, 1801, 1766]),
    ("ambiguous salt or nitro", [1550, 1355]),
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
               "ramanConfirmed": "raman_confirmed", "ramanNotes": "raman_notes"}
    if isinstance(value, list):
        return [normalize(item) for item in value]
    if isinstance(value, dict):
        return {aliases.get(key, key): normalize(item) for key, item in value.items()}
    return value


def main():
    if not os.path.exists(JS_HARNESS):
        print("missing %s" % JS_HARNESS)
        return 2
    if not subprocess.run(["which", "node"], capture_output=True).returncode == 0:
        print("SKIP: node is not installed")
        return 0

    py = python_side()
    samples = []
    expected_raw = []
    for path in sorted((Path(HERE) / "samples").iterdir()):
        if path.suffix not in (".csv", ".dx"):
            continue
        x, y = peakfind.load_spectrum(path)
        samples.append({"name": path.name, "text": path.read_text()})
        expected_raw.append(interpret.analyze(x, y))
    x = list(range(2300, 1599, -1))
    y = [99 - max(0, 20 - abs(wn - 1647)) - max(0, 4 - abs(wn - 1658)) for wn in x]
    raman_peaks = [{"wavenumber": 1647, "relative": 1}]
    samples.append({"name": "transmittance.csv", "text": "\n".join(f"{wn},{val}" for wn, val in zip(x,y)),
                    "raman": raman_peaks, "tol": 2})
    expected_raw.append(interpret.analyze(x, y, x, [99-val for val in y], tol=2))
    for name, axis, signal in (
            ("dense.csv", list(range(2000)), [int(idx % 7 in (3, 4)) for idx in range(2000)]),
            ("plateau.csv", [1000 + idx / 2 for idx in range(71)],
             [int(idx % 4 in (1, 2)) for idx in range(71)])):
        samples.append({"name": name, "text": "123oops,4\n" + "\n".join(
            f"{wn},{val}" for wn, val in zip(axis, signal))})
        expected_raw.append(interpret.analyze(axis[::-1], signal[::-1]))
    # Declared transmittance overrides the upward heuristic on a short axis.
    rows = [100, 90, 80, 90, 100]
    calibrated = "##XFACTOR=2\n##YFACTOR=0.5\n##YUNITS=TRANSMITTANCE\n##XYPOINTS=(XY..XY)\n"
    calibrated += "\n".join(f"{500-i},{v}" for i,v in enumerate(rows))
    samples.append({"name": "calibrated.dx", "text": calibrated})
    expected_raw.append(interpret.analyze([1000-2*i for i in range(5)], [v/2 for v in rows],
                                          orientation="transmittance"))
    lookups = []
    for wn in sorted({val for group in knowledge.GROUPS for band in group["ranges"] for val in
                      (band["lo"], band["hi"], (band["lo"] + band["hi"]) / 2,
                       min(band["lo"], band["hi"]) - band.get("tolerance", 0),
                       max(band["lo"], band["hi"]) + band.get("tolerance", 0))} | {2195}):
        for mode in ("ir", "raman"):
            lookups.append([wn, mode, [910, 1820, 1570, 1650, 1240, 2600, 1710]])
    payload = {"cases": CASES, "samples": samples, "lookups": lookups}
    result = subprocess.run(["node", JS_HARNESS], input=json.dumps(payload), capture_output=True,
                            text=True, timeout=180, check=True)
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
        for field in ("peaks", "orientation", "assignments", "findings", "walkthrough", "raman_notes"):
            check(expected[field] == normalize(actual)[field], "%s: %s" % (source["name"], field))
    mismatches = []
    for (wn, mode, others), actual in zip(lookups, browser["lookups"], strict=True):
        expected = [[hit["group"]["id"], hit["range"], hit["score"], hit["specificity"], hit["broad"], hit["supported"]]
                    for hit in knowledge.lookup(wn, spectrum=mode, wavenumbers=others)]
        if actual != expected:
            mismatches.append((wn, mode))
    check(not mismatches, "%d full ranked IR/Raman lookups" % len(lookups), str(mismatches[:5]))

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
