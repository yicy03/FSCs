"""Show where the Python engine and the browser engine disagree.

The parity test reports a sample as FAILED but not what differs. This
prints the difference for one sample: the assignments, the findings and
the walkthrough, side by side.

    PYTHONPATH=. python3.12 tests/where_parity_breaks.py nitrobenzene.csv
"""
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

import numpy as np  # noqa: E402
from irana import interpret, peakfind  # noqa: E402

HARNESS = ROOT / "build" / "parity_harness.js"
ALIASES = {"groupId": "group_id", "statedIntensity": "stated_intensity",
           "needsAlso": "needs_also", "structureNotes": "structure_notes",
           "ramanStrong": "raman_strong", "ramanConfirmed": "raman_confirmed",
           "ramanNotes": "raman_notes", "noiseMultiple": "noise_multiple",
           "aboveNoise": "above_noise"}


def normalize(value):
    if isinstance(value, list):
        return [normalize(i) for i in value]
    if isinstance(value, dict):
        return {ALIASES.get(k, k): normalize(v) for k, v in value.items()}
    return value


def main():
    name = sys.argv[1] if len(sys.argv) > 1 else "nitrobenzene.csv"
    path = ROOT / "tests" / "samples" / name
    if not path.exists():
        print("no such sample: %s" % path)
        return 1
    x, y = peakfind.load_spectrum(path)
    py = interpret.analyze(x, y)

    payload = json.dumps([{"name": name, "text": path.read_text()}])
    out = subprocess.run(["node", str(HARNESS)], input=payload,
                         capture_output=True, text=True, timeout=300)
    if out.returncode != 0:
        print("harness failed:", out.stderr[-2000:])
        return 1
    js = json.loads(out.stdout)
    raw = js["raw"][0]
    js = normalize(raw)

    for field in ("assignments", "findings", "walkthrough"):
        a = normalize(py.get(field))
        b = js.get(field)
        if a == b:
            print("%-14s identical" % field)
            continue
        print("\n=== %s differs ===" % field)
        if isinstance(a, list) and isinstance(b, list):
            print("  python %d entries, js %d entries" % (len(a), len(b)))
            for i in range(max(len(a), len(b))):
                ea = a[i] if i < len(a) else None
                eb = b[i] if i < len(b) else None
                if ea != eb:
                    print("\n  [%d] python: %s" % (i, json.dumps(ea, ensure_ascii=False)[:400]))
                    print("  [%d] js    : %s" % (i, json.dumps(eb, ensure_ascii=False)[:400]))
                    if i > 6:
                        print("  ... more")
                        break
        else:
            print("  python:", json.dumps(a, ensure_ascii=False)[:600])
            print("  js    :", json.dumps(b, ensure_ascii=False)[:600])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
