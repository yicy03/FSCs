#!/usr/bin/env python3
"""Regression tests for the mineral module.

Checks:
  * the mineral samples built from the book's own reference minerals are
    identified as the right anion family;
  * a single band never identifies a family;
  * an organic spectrum is never reported as a mineral;
  * the mineral knowledge base matches the source book (Table 1.3).
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import knowledge as kb        # noqa: E402
from irana import interpret              # noqa: E402
from irana import minerals as mineral_mod  # noqa: E402
from irana import peakfind                # noqa: E402

SAMPLES = os.path.join(HERE, "samples", "mineral_samples.json")
PDF = ("/Users/chenyiyi/Downloads/IR-Spectra-Minerals.pdf")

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


def main():
    print("IRANA mineral-module regression tests")
    print("source: Chukanov et al., 'IR Spectra of Minerals and Related "
          "Compounds, and Reference Samples' Data' (Springer)")
    print()

    # ---------------------------------------------------------------- 1
    print("1. MINERAL SAMPLES (real band lists from the book)")
    if not os.path.exists(SAMPLES):
        print("  SKIP  %s not present" % SAMPLES)
        print("        run: python3 tests/make_mineral_samples.py")
        meta = []
    else:
        with open(SAMPLES, encoding="utf-8") as fh:
            meta = json.load(fh)
    for m in meta:
        path = os.path.join(HERE, "samples", m["file"])
        x, y = peakfind.load_spectrum(path)
        peaks = peakfind.find_peaks(x, y,
                                    orientation=peakfind.detect_orientation(y))
        res = mineral_mod.identify(peaks, limit=3)
        top = res[0]["family"] if res else None
        check(top == m["expect"],
              "%-26s -> %s" % (m["file"], m["expect"]),
              "" if top == m["expect"]
              else "(got %s; ranked: %s)" % (top, [r["family"] for r in res]))

    # ---------------------------------------------------------------- 1b
    print()
    print("1b. MINERAL REPORTING THROUGH analyze()")
    for m in meta:
        path = os.path.join(HERE, "samples", m["file"])
        x, y = peakfind.load_spectrum(path)
        res = interpret.analyze(x, y)
        mf = [r for r in res["findings"] if r["topic"] == "mineral family"]
        check(bool(mf) and m["expect"] in mf[0]["conclusion"],
              "%-26s is reported as %s by analyze()" % (m["file"], m["expect"]),
              "" if mf and m["expect"] in mf[0]["conclusion"]
              else "(got %s)" % (mf[0]["conclusion"][:70] if mf else "nothing"))

    # ---------------------------------------------------------------- 2
    print()
    print("2. NEGATIVE CHECKS")
    # a single band must not identify a family
    single = [{"wavenumber": 1410.0, "intensity": 0.6, "relative": 0.6, "index": 0}]
    res = mineral_mod.identify(single)
    check(not res, "a single 1410 cm^-1 band does not identify a mineral family",
          "(got %s)" % [r["family"] for r in res])

    # an organic spectrum must never be reported as a mineral
    for f in ("1-hexene.dx", "n-methylhexanamide.dx", "hexyl-acetate.csv",
              "alpha-methylstyrene.dx", "p-nitrotoluene.dx"):
        path = os.path.join(HERE, "samples", f)
        if not os.path.exists(path):
            continue
        x, y = peakfind.load_spectrum(path)
        res = interpret.analyze(x, y)
        mineral_findings = [r for r in res["findings"]
                            if r["topic"] == "mineral family"]
        check(not mineral_findings,
              "%-26s is not reported as a mineral" % f,
              "" if not mineral_findings else "(got %s)" % mineral_findings)

    # ---------------------------------------------------------------- 3
    print()
    print("3. KNOWLEDGE BASE vs THE SOURCE BOOK")
    # The source PDF may exist but be unreadable (macOS protects ~/Downloads),
    # in which case opening it raises instead of the file being absent. Both
    # cases mean the same thing here: this section cannot run.
    text = None
    if os.path.exists(PDF):
        try:
            import fitz
            doc = fitz.open(PDF)
            text = "\n".join(p.get_text() for p in doc)
        except Exception as exc:  # noqa: BLE001
            print("  SKIP  source PDF not readable at %s (%s)"
                  % (PDF, type(exc).__name__))
    if text is not None:
        text = (text.replace("−", "-").replace("–", "-")
                    .replace("—", "-"))
        mg = kb.KB.get("mineral_groups", {})
        missing = []
        for section in ("anion_stretching", "metal_oxygen"):
            for g in mg.get(section, []):
                for lo, hi in g["ranges"]:
                    for v in (lo, hi):
                        if v < 100:
                            continue
                        if str(v) not in text:
                            missing.append((g["bond"], v))
        check(not missing,
              "every mineral group range appears in the source book",
              "" if not missing else "missing: %s" % missing[:8])

        # the characteristic bands quoted in Table 1.3 must be present
        for frag in ("Isolated BO3", "B(OH)4", "SO3", "Uranyl", "NH4",
                     "Polyphosphates", "Isolated octahedron"):
            check(frag in text, "Table 1.3 contains %r" % frag)
    elif not os.path.exists(PDF):
        print("  SKIP  source PDF not found at %s" % PDF)

    # ---------------------------------------------------------------- 4
    print()
    print("4. THE CLASSIFIER IS BUILT FROM THE BOOK'S SPECTRA")
    for fam, spec in mineral_mod.CLASSIFIER.items():
        check(spec["n_minerals"] >= 10,
              "%-11s trained on %d reference minerals" % (fam, spec["n_minerals"]))
    for fam, spec in mineral_mod.PATTERNS.items():
        check(len(spec["patterns"]) >= 1,
              "%-11s has %d band-set pattern(s)" % (fam, len(spec["patterns"])))
        for p in spec["patterns"]:
            check(len(p["windows"]) >= 2,
                  "%-11s pattern %s is a co-occurrence, not a single band"
                  % (fam, "+".join("%d-%d" % (w[0], w[1]) for w in p["windows"])))
    print()
    print("=" * 74)
    print("%d checks, %d failures" % (CHECKS, len(FAILS)))
    if FAILS:
        for f in FAILS:
            print("  FAILED: %s" % f)
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
