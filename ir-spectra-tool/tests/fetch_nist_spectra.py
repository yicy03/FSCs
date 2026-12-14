#!/usr/bin/env python3
"""Fetch the NIST IR spectra used by the test suite, and verify each one.

TWO THINGS THIS GETS RIGHT, BOTH LEARNED THE HARD WAY:

1. IDENTITY IS THE CAS, NOT THE TITLE.  The WebBook writes nitrobenzene
   as "Benzene, nitro-" and bromomethane as "Methane, bromo-", so a
   title-equality test rejects 21 perfectly good spectra.  The file's own
   "##CAS REGISTRY NO=" header must equal the CAS that was requested:
   that is the check that catches a WRONG CAS, which silently downloads
   a different compound's spectrum.

2. INDEX 0 IS A LOW-RESOLUTION SUMMARY.  Its 880 points over 3500 cm^-1
   are 4 cm^-1 apart, which smears a band and shifts the apparent
   maximum: acetonitrile's C#N reads 2296 from Index 0 but 2256 from the
   Coblentz Index 1 and 2279 from the liquid Index 2.  The file that
   represents the compound best is the one with the MOST points, so the
   index list is scanned and the largest file is kept.

Usage:
    python3.12 tests/fetch_nist_spectra.py            # all of them
    python3.12 tests/fetch_nist_spectra.py acetonitrile benzene
"""
import os
import re
import subprocess
import sys
import time
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "samples", "nist")
BASE = "https://webbook.nist.gov/cgi/cbook.cgi"

# slug, compound name, acceptable NIST titles, the group it must show
TARGETS = [
    ("acetonitrile",       "Acetonitrile",      ["acetonitrile"],            "nitrile"),
    ("benzonitrile",       "Benzonitrile",      ["benzonitrile"],            "aromatic nitrile"),
    ("propionitrile",      "Propanenitrile",    ["propanenitrile"],          "nitrile"),
    ("acrylonitrile",      "Acrylonitrile",     ["2-propenenitrile"],        "nitrile + alkene"),
    ("urea",               "Urea",              ["urea"],                   "amide (urea)"),
    ("acetamide",          "Acetamide",         ["acetamide"],              "primary amide"),
    ("formamide",          "Formamide",         ["formamide"],              "primary amide"),
    ("dimethylformamide",  "N,N-Dimethylformamide",
                            ["formamide, n,n-dimethyl-"],                 "tertiary amide"),
    ("nitromethane",       "Nitromethane",      ["methane, nitro-"],        "nitro"),
    ("nitrobenzene",       "Nitrobenzene",      ["benzene, nitro-"],        "nitro (aromatic)"),
    ("benzaldehyde",       "Benzaldehyde",      ["benzaldehyde"],           "aldehyde"),
    ("acetaldehyde",       "Acetaldehyde",      ["acetaldehyde"],           "aldehyde"),
    ("formaldehyde",       "Formaldehyde",      ["formaldehyde"],           "aldehyde"),
    ("hexanal",            "Hexanal",           ["hexanal"],                "aldehyde"),
    ("diethyl_ether",      "Diethyl ether",     ["ethyl ether"],            "ether"),
    ("dimethyl_ether",     "Dimethyl ether",    ["dimethyl ether"],         "ether"),
    ("methyl_tbutyl_ether", "Methyl tert-butyl ether",
                            ["propane, 2-methoxy-2-methyl-"],             "ether"),
    ("dimethyl_sulfoxide", "Dimethyl sulfoxide", ["dimethyl sulfoxide"],     "S=O sulfoxide"),
    ("dimethyl_sulfone",   "Dimethyl sulfone",  ["dimethyl sulfone"],       "S=O sulfone"),
    ("thiophene",          "Thiophene",         ["thiophene"],              "heteroaromatic S"),
    ("chloroform",         "Chloroform",        ["chloroform"],             "C-Cl"),
    ("dichloromethane",    "Dichloromethane",   ["methylene chloride"],     "C-Cl"),
    ("carbon_tetrachloride", "Carbon tetrachloride",
                            ["carbon tetrachloride"],                     "C-Cl"),
    ("bromomethane",       "Bromomethane",      ["methane, bromo-"],        "C-Br"),
    ("fluorobenzene",      "Fluorobenzene",     ["benzene, fluoro-"],       "C-F"),
    ("iodomethane",        "Iodomethane",       ["methane, iodo-"],         "C-I"),
    ("benzene",            "Benzene",           ["benzene"],                "aromatic ring"),
    ("toluene",            "Toluene",           ["toluene"],                "aromatic ring"),
    ("styrene",            "Styrene",           ["benzene, ethenyl-"],      "aromatic + alkene"),
    ("pyridine",           "Pyridine",          ["pyridine"],               "heteroaromatic N"),
    ("cyclohexene",        "Cyclohexene",       ["cyclohexene"],            "cyclic alkene"),
    ("cyclohexanone",      "Cyclohexanone",     ["cyclohexanone"],          "cyclic ketone"),
    ("acetylene",          "Acetylene",         ["acetylene"],              "alkyne"),
    ("propyne",            "Propyne",           ["propyne"],                "terminal alkyne"),
    ("formic_acid",        "Formic acid",       ["formic acid"],            "carboxylic acid"),
    ("propanoic_acid",     "Propanoic acid",    ["propanoic acid"],         "carboxylic acid"),
    ("benzoic_acid",       "Benzoic acid",      ["benzoic acid"],           "carboxylic acid"),
    ("acrylic_acid",       "Acrylic acid",      ["2-propenoic acid"],       "acid + alkene"),
    ("ethylene_glycol",    "Ethylene glycol",   ["1,2-ethanediol"],         "diol"),
    ("glycerol",           "Glycerol",          ["glycerol"],               "polyol"),
    ("cyclohexanol",       "Cyclohexanol",      ["cyclohexanol"],           "alcohol"),
    ("benzyl_alcohol",     "Benzyl alcohol",    ["benzylalcohol"],          "alcohol"),
    ("methylamine",        "Methylamine",       ["methylamine"],            "primary amine"),
    ("dimethylamine",      "Dimethylamine",     ["methanamine, n-methyl-"], "secondary amine"),
    ("trimethylamine",     "Trimethylamine",    ["trimethylamine"],         "tertiary amine"),
    ("triethylamine",      "Triethylamine",     ["triethylamine"],          "tertiary amine"),
    ("methyl_acetate",     "Methyl acetate",    ["acetic acid, methyl ester"], "ester"),
    ("ethyl_acetate",      "Ethyl acetate",     ["ethyl acetate"],          "ester"),
    ("hexyl_acetate",      "Hexyl acetate",     ["acetic acid, hexyl ester"], "ester"),
    ("methyl_benzoate",    "Methyl benzoate",   ["benzoic acid, methyl ester"], "aromatic ester"),
    ("isoamyl_acetate",    "Isoamyl acetate",
                            ["1-butanol, 3-methyl-, acetate"],               "ester"),
    ("acetone",            "Acetone",           ["acetone"],               "ketone"),
    ("acetic_acid",        "Acetic acid",       ["acetic acid"],           "carboxylic acid"),
    ("acetanilide",        "Acetanilide",       ["acetanilide"],           "amide"),
    ("aniline",            "Aniline",           ["aniline"],               "amine"),
    ("ethanol",            "Ethanol",           ["ethanol"],               "alcohol"),
    ("phenol",             "Phenol",            ["phenol"],                "phenol"),
]

TITLE_RE = re.compile(r"^##TITLE=(.*)$", re.M)
CASFILE_RE = re.compile(r"^##CAS REGISTRY NO=(.*)$", re.M | re.I)
NPTS_RE = re.compile(r"^##NPOINTS=(.*)$", re.M)
STATE_RE = re.compile(r"^##STATE=(.*)$", re.M)
CAS_RE = re.compile(r"\b(?:ID|Struct|JCAMP)=([A-Z]\d+)")


def curl(url):
    for attempt in range(3):
        try:
            res = subprocess.run(["curl", "-sS", "--max-time", "45", url],
                                 capture_output=True, timeout=60)
            if res.returncode == 0:
                return res.stdout.decode("utf-8", "replace")
        except subprocess.TimeoutExpired:
            pass
        time.sleep(1.2 * (attempt + 1))
    return ""


def norm(text):
    text = text.lower().replace(",", " ")
    text = re.sub(r"[^a-z0-9 ]+", " ", text)
    return " ".join(text.split())


def title_matches(title, aliases):
    """Does a NIST title belong to the compound we asked for?

    NIST titles carry the compound name in several shapes: the IUPAC name
    ("Propanoic acid, 2-methyl-"), a reversed prefix form ("2-Propanol,
    2-methyl-"), a trade name ("ISOBUTYRIC ACID"), and a systematic
    synonym ("tert.-Butyl alcohol"). A strict comparison against one
    spelling therefore drops spectra that exist, which reads as "this
    compound has no IR spectrum" when it is really a naming mismatch.

    The file's own CAS is checked separately and is the identity test; this
    only decides whether the title plausibly names the same compound.
    """
    t = norm(title)
    t_nospace = t.replace(" ", "")
    for alias in aliases:
        a = norm(alias)
        if not a:
            continue
        a_nospace = a.replace(" ", "")
        if a_nospace and a_nospace in t_nospace:
            return True
        # NIST reverses IUPAC prefix order: "2-methylpropanoic acid" is
        # listed as "Propanoic acid, 2-methyl-". Compare the two halves.
        if "," in title and "-" in title:
            head, _, tail = title.partition(",")
            if norm(head) in t and norm(tail).strip("- ") and norm(tail).strip("- ") in norm(alias):
                return True
    return False


def resolve(name):
    """The CAS the WebBook uses for this name."""
    html = curl("%s?Name=%s&Units=SI&Mask=200"
                % (BASE, name.replace(" ", "+")))
    if not html or "Query Error" in html:
        return None
    found = CAS_RE.findall(html)
    if not found:
        return None
    return Counter(found).most_common(1)[0][0]


def best_spectrum(cas, aliases):
    """The spectrum with the most points, identity-checked against the CAS."""
    best = None
    for index in range(0, 32):
        text = curl("%s?JCAMP=%s&Index=%d&Type=IR" % (BASE, cas, index))
        m = TITLE_RE.search(text or "")
        if not m or "not found" in m.group(1).lower():
            continue
        title = m.group(1).strip()
        m2 = CASFILE_RE.search(text)
        cas_in_file = m2.group(1).strip() if m2 else ""
        digits = lambda s: re.sub(r"[^0-9]", "", s)
        if digits(cas_in_file) != digits(cas):
            continue
        if not title_matches(title, aliases):
            continue
        m3 = NPTS_RE.search(text)
        npts = int(m3.group(1)) if m3 else 0
        m4 = STATE_RE.search(text)
        state = m4.group(1).strip() if m4 else ""
        if best is None or npts > best[0]:
            best = (npts, text, title, state, index)
    return best


def write_manifest(rows):
    """The manifest: what each file is and what it must show."""
    path = os.path.join(OUT, "MANIFEST.tsv")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("slug\tname\tgroup\tstate\tnpts\tsource\n")
        for slug, name, group, state, npts in rows:
            fh.write("%s\t%s\t%s\t%s\t%s\tNIST Chemistry WebBook\n"
                     % (slug, name, group, state, npts))
    return path


def main():
    only = set(sys.argv[1:])
    os.makedirs(OUT, exist_ok=True)
    written, rejected, rows = [], [], []
    for slug, name, aliases, group in TARGETS:
        if only and slug not in only:
            continue
        cas = resolve(name)
        if not cas:
            print("NOSOLVE %-20s %s" % (slug, name))
            rejected.append((slug, name, "no CAS resolved"))
            continue
        best = best_spectrum(cas, aliases)
        if best is None:
            print("NOIR    %-20s %s" % (slug, name))
            rejected.append((slug, name, "no IR spectrum"))
            continue
        npts, text, title, state, index = best
        with open(os.path.join(OUT, slug + ".dx"), "w", encoding="utf-8") as fh:
            fh.write(text)
        print("OK      %-20s %-11s idx=%-3d npts=%-6d %-30s %s"
              % (slug, cas, index, npts, title[:30], state[:26]))
        written.append(slug)
        rows.append((slug, name, group, state, npts))
    if not only:
        path = write_manifest(rows)
        print("\nmanifest written to %s" % path)
    print("%d written, %d rejected" % (len(written), len(rejected)))
    for row in rejected:
        print("   rejected: %s (%s) - %s" % row)
    return 1 if rejected else 0


if __name__ == "__main__":
    sys.exit(main())
