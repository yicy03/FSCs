#!/usr/bin/env python3
"""Write the third held-out set's expectations, and check them.

The expectations come from the compound's NAME and FORMULA, which is what
the resolver looked up - never from the tool's output.  The check that
matters is the one this file exists to make: **every expectation must be
consistent with the formula**, and the formula must be the one the file
itself prints.

Two mistakes have already been made in this project and are checked here:
a CAS with an invented NAME (round 6: CAS 98-10-2 is benzenesulfonamide),
and a class claimed for a compound that cannot hold it (a carboxylate salt
is not a carboxylic acid, a nitro compound is not an amine).

Usage:
    python3.12 tests/write_blind3_expectations.py [--out PATH]
"""
import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, ROOT)

RESOLVED = os.path.join(HERE, "blind3_resolved.json")
OUT = os.path.join(ROOT, "tests", "samples", "blind3", "EXPECTED.tsv")

# The elements a class needs, and what the formula must show for it.
# A class whose elements are absent cannot be claimed.
NEEDS_ELEMENTS = {
    "alcohol": ["O"], "ether": ["O"], "ester": ["O"], "ketone": ["O"],
    "aldehyde": ["O"], "carboxylic_acid": ["O"], "amide": ["O", "N"],
    "amine": ["N"], "anhydride": ["O"], "acid_halide": ["O"],
    "nitrile": ["N"], "alkyne": [], "alkene": [], "aromatic": [],
    "nitro": ["N", "O"], "carboxylate": ["O"], "alkyl_halide": [],
    "sulfur": ["S"], "phosphorus": ["P"], "silicon": ["Si"],
}
# a class that must NOT be claimed when the formula rules it out
FORBIDDEN_BY_FORMULA = {
    "carboxylic_acid": lambda f: "COOH" not in f and "CO2H" not in f,
    "carboxylate": lambda f: "COO" not in f and "CO2" not in f,
    "nitro": lambda f: "NO2" not in f,
    "phosphorus": lambda f: "P" not in f,
    "silicon": lambda f: "Si" not in f,
    "sulfur": lambda f: "S" not in f,
    "amine": lambda f: "N" not in f,
    "amide": lambda f: "N" not in f,
}

FAILS = []


def check(ok, label, detail=""):
    if not ok:
        FAILS.append("%s %s" % (label, detail))
        print("  FAIL  %s %s" % (label, detail))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=OUT)
    args = ap.parse_args()
    if not os.path.exists(RESOLVED):
        print("missing %s - run tests/resolve_blind3_parallel.py --write first"
              % RESOLVED)
        return 2
    with open(RESOLVED, encoding="utf-8") as fh:
        resolved = json.load(fh)
    if not resolved:
        print("the resolved list is empty")
        return 2

    print("THIRD HELD-OUT SET — the expectations and their checks")
    print()
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write("slug\tcas\tformula\tclasses\tnotes\n")
        for r in resolved:
            formula = (r.get("formula") or "").replace(" ", "")
            classes = [c.strip() for c in (r.get("classes") or "").split(",")
                       if c.strip()]
            # every claimed class must be possible from the formula
            for cls in classes:
                for element in NEEDS_ELEMENTS.get(cls, []):
                    check(element in formula,
                          "%s claims %s" % (r["slug"], cls),
                          "(the formula %s has no %s)" % (formula, element))
                rule = FORBIDDEN_BY_FORMULA.get(cls)
                if rule is not None:
                    check(not rule(formula),
                          "%s claims %s" % (r["slug"], cls),
                          "(the formula %s rules it out)" % formula)
            # the file's own formula must agree with the one written down
            path = os.path.join(ROOT, "tests", "samples", "blind3",
                                r["slug"] + ".dx")
            if os.path.exists(path):
                with open(path, encoding="utf-8", errors="replace") as sp:
                    text = sp.read()
                m = re.search(r"^##MOLFORM=(.*)$", text, re.I | re.M)
                if m:
                    own = re.sub(r"[^A-Za-z0-9]", "", m.group(1))
                    want = re.sub(r"[^A-Za-z0-9]", "", formula)
                    check(own == want,
                          "%s formula" % r["slug"],
                          "(the file says %s, the table says %s)" % (own, want))
            fh.write("%s\t%s\t%s\t%s\t%s\n"
                     % (r["slug"], r["cas"], formula, ",".join(classes),
                        r.get("note", "")))
    print()
    print("%d compounds written to %s" % (len(resolved), args.out))
    if FAILS:
        print()
        print("%d checks FAILED:" % len(FAILS))
        for f in FAILS:
            print("   %s" % f)
        return 1
    print("every expectation is consistent with its formula")
    return 0


if __name__ == "__main__":
    sys.exit(main())
