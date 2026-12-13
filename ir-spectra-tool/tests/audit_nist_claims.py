#!/usr/bin/env python3
"""Audit the tool's HIGH-confidence claims over every real NIST spectrum.

WHY THIS EXISTS
---------------
A change can look clean on the five spectra it was tuned on and still add
false HIGH-confidence claims on the other fifty-three.  So every claim is
dumped for every spectrum in `tests/samples/nist/`, classified against the
compound's own formula (the manifest carries it), and the false HIGH
claims are counted.

A finding is a FALSE claim when it asserts a group the compound does not
contain.  The compound's formula decides: an amide needs N, an ester
needs O and C but not N, a halide needs Cl/Br/F/I, and so on.

Usage: python3.12 tests/audit_nist_claims.py [--verbose]
"""
import csv
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, jcamp          # noqa: E402

SAMPLES = os.path.join(HERE, "samples", "nist")
MANIFEST = os.path.join(SAMPLES, "MANIFEST.tsv")

# What the compound's FORMULA rules OUT.  A claim is FALSE when the tool
# asserts a group whose elements the formula does not contain.  The
# patterns are matched against the formula, which is the ground truth.
# Each entry is (kind, elements the group needs, keywords in the claim).
MUST_HAVE = [
    ("amide", re.compile(r"\bN\b|N "), ["amide", "Amide"]),
    ("amine", re.compile(r"\bN\b"), ["amine", "N-H", "NH2", "NH stretch"]),
    ("nitro", re.compile(r"NO2"), ["nitro", "NO2"]),
    ("nitrile", re.compile(r"CN"), ["nitrile", "C#N"]),
    ("carboxylic acid", re.compile(r"COOH|CO2H"),
     ["carboxylic acid", "acid dimer"]),
    ("ester", re.compile(r"CO2|COO"), ["ester"]),
    ("ether", re.compile(r"COC"), ["ether"]),
    ("alcohol", re.compile(r"OH"), ["alcohol", "hydroxyl", "O-H stretch"]),
    ("halide", re.compile(r"Cl|Br|\bF\b|\bI\b"),
     ["C-Cl", "C-Br", "C-F", "C-I"]),
    ("sulphoxide", re.compile(r"S"), ["S=O"]),
    ("thiol", re.compile(r"SH"), ["S-H"]),
    ("alkene", re.compile(r"C=C|="), ["C=C stretch", "olefin"]),
]


def formula_has(formula, kind):
    """Does the compound's formula carry this group's elements?"""
    norm = formula.replace(" ", "")
    if kind == "amide":
        return "N" in norm
    if kind == "amine":
        return "N" in norm
    if kind == "nitro":
        return "NO2" in norm
    if kind == "nitrile":
        return "CN" in norm
    if kind == "carboxylic acid":
        return "COOH" in norm or "CO2H" in norm
    if kind == "ester":
        return "CO2" in norm or "COO" in norm
    if kind == "ether":
        return "COC" in norm
    if kind == "alcohol":
        return "OH" in norm
    if kind == "halide":
        return bool(re.search(r"Cl|Br|F|I", norm))
    if kind == "sulphoxide":
        return "S" in norm and "O" in norm
    if kind == "thiol":
        return "SH" in norm
    if kind == "alkene":
        return "=" in norm
    return True


def read_manifest():
    """The compound and its formula for each spectrum.

    The manifest's columns are: slug, title, cas, state, npts, formula.
    """
    out = {}
    if not os.path.exists(MANIFEST):
        return out
    with open(MANIFEST, encoding="utf-8") as fh:
        header = fh.readline().rstrip("\n").split("\t")
        try:
            slug_col = header.index("slug")
            formula_col = header.index("formula")
        except ValueError:
            slug_col, formula_col = 0, 5
        for line in fh:
            parts = line.rstrip("\n").split("\t")
            if len(parts) <= max(slug_col, formula_col):
                continue
            out[parts[slug_col].strip()] = parts[formula_col].strip()
    return out


def compound_from_formula(formula):
    """The compound's name, from the manifest's formula column."""
    return formula


def main():
    verbose = "--verbose" in sys.argv
    manifest = read_manifest()
    # Molecular formulas such as C2H4O2 omit the COOH connectivity.
    # The reference cards independently establish the compound's groups.
    with open(os.path.join(SAMPLES, "EXPECTED.tsv"), encoding="utf-8") as source:
        known = {row["slug"]: set(row["classes"].split(",")) for row in csv.DictReader(source, delimiter="\t")}
    # Only connectivity-dependent tests need this alternative. An acid or
    # ester still needs two O atoms. A label cannot supply a missing atom.
    oxygen_classes = {"carboxylic acid": ("carboxylic_acid", 2), "ester": ("ester", 2),
                      "alcohol": ("alcohol", 1), "ether": ("ether", 1)}

    files = sorted(glob.glob(os.path.join(SAMPLES, "*.dx")))
    print("NIST claim audit")
    print("spectra: %d" % len(files))
    print()
    highs = 0
    false_highs = []
    per_compound = {}
    for path in files:
        name = os.path.basename(path)[:-3]
        try:
            x, y = jcamp.read_jcamp(path)
            res = interpret.analyze(x, y)
        except Exception as exc:                       # noqa: BLE001
            print("  %-24s ERROR %s" % (name[:24], exc))
            continue
        formula = manifest.get(name, "")
        elements = re.findall(r"([A-Z][a-z]?)(\d*)", formula.replace(" ", ""))
        oxygens = sum(int(n or 1) for symbol, n in elements if symbol == "O")
        has_carbon = any(symbol == "C" for symbol, _ in elements)
        reference_groups = {kind for kind, (key, count) in oxygen_classes.items()
                            if has_carbon and oxygens >= count and key in known.get(name, set())}
        claims = []
        for f in res.get("findings", []):
            conf = (f.get("confidence") or "").lower()
            if conf.startswith("high"):
                claims.append(f)
        highs += len(claims)
        per_compound[name] = (formula, len(claims))
        for f in claims:
            topic = f.get("topic") or ""
            text = (f.get("conclusion") or "")
            if verbose:
                print("  %-22s %-22s %s" % (name[:22], topic[:22], text[:70]))
            # a claim is FALSE when it names a group whose elements the
            # compound's formula does not contain
            low = text.lower()
            for kind, _pattern, keywords in MUST_HAVE:
                if kind in reference_groups or formula_has(formula, kind):
                    continue
                if any(re.search(r"(?<![a-z0-9])" + re.escape(k.lower()) + r"(?![a-z0-9])", low)
                       for k in keywords):
                    false_highs.append((name, formula, topic, text))
                    break
    print()
    print("HIGH-confidence claims over all spectra: %d" % highs)
    print("of which FALSE against the compound's formula: %d" % len(false_highs))
    for name, formula, topic, text in false_highs:
        print("   %-24s %-18s %s" % (name[:24], topic[:18], text[:70]))
    return 1 if false_highs else 0


if __name__ == "__main__":
    sys.exit(main())
