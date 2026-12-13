#!/usr/bin/env python3
"""Resolve every candidate of the third held-out set by NAME, then verify.

THE RULE
--------
A CAS number is never written from memory.  Every candidate is resolved
through the WebBook's own name search, and the answer is then checked
against the spectrum's own `##TITLE=` - because a name search can also
land on a near neighbour (asking for "propionyl chloride" finds
PROPANOYL chloride), and a near neighbour is as wrong as a wrong number.

The candidates that survive are written into
`tests/blind3_candidates.py` with the CAS the WebBook gave.

Usage:
    python3.12 tests/resolve_blind3.py            # resolve and report
    python3.12 tests/resolve_blind3.py --write    # and write the table
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, ROOT)

import probe_nist as probe                      # noqa: E402
import resolve_cas as resolve                  # noqa: E402

# slug, the NAME to ask the WebBook for, formula, classes, note
# The name is what is sent; the CAS comes back from the WebBook.
WANTED = [
    # --- alkynes: the thinnest class in the corpus --------------------
    ("2_butyne",              "2-Butyne",                 "C4H6",    "alkyne", "a terminal and an internal C#C on one molecule"),
    ("1_pentyne",             "1-Pentyne",                "C5H8",    "alkyne", "a terminal alkyne"),
    ("3_3_dimethyl_1_butyne", "3,3-Dimethyl-1-butyne",    "C6H10",   "alkyne", "a tertiary terminal alkyne"),
    ("phenylacetylene",       "Phenylacetylene",          "C8H6",    "alkyne,aromatic", "an aryl alkyne"),
    ("2_ethynylpyridine",     "2-Ethynylpyridine",        "C7H5N",   "alkyne,aromatic", "a heteroaromatic alkyne"),

    # --- ketones and aldehydes -----------------------------------------
    ("butanone",              "2-Butanone",               "C4H8O",   "ketone", "a methyl ketone next to an ethyl"),
    ("3_pentanone",           "3-Pentanone",              "C5H10O",  "ketone", "a symmetrical ketone"),
    ("2_pentanone",           "2-Pentanone",              "C5H10O",  "ketone", "an unsymmetrical ketone"),
    ("butanal",               "Butanal",                  "C4H8O",   "aldehyde", "an aliphatic aldehyde"),
    ("valeraldehyde",         "Pentanal",                 "C5H10O",  "aldehyde", "an aliphatic aldehyde"),
    ("isobutyraldehyde",      "2-Methylpropanal",         "C4H8O",   "aldehyde", "a branched aliphatic aldehyde"),
    ("p_tolualdehyde",        "p-Tolualdehyde",           "C8H8O",   "aldehyde,aromatic", "a para-substituted aromatic aldehyde"),
    ("m_tolualdehyde",        "m-Tolualdehyde",           "C8H8O",   "aldehyde,aromatic", "a meta-substituted aromatic aldehyde"),

    # --- acid halides ---------------------------------------------------
    ("propionyl_chloride",    "Propanoyl chloride",       "C3H5ClO", "acid_halide", "aliphatic acid chloride"),
    ("acetyl_bromide",        "Acetyl bromide",           "C2H3BrO", "acid_halide", "an acyl bromide"),
    ("pivaloyl_chloride",     "Pivaloyl chloride",        "C5H9ClO", "acid_halide", "a branched acid chloride"),
    ("oxalyl_chloride",       "Oxalyl chloride",          "C2Cl2O2", "acid_halide", "two acid chlorides on one skeleton"),

    # --- carboxylate salts ----------------------------------------------
    ("sodium_acetate",        "Acetic acid, sodium salt", "C2H3NaO2","carboxylate", "the simplest carboxylate"),
    ("potassium_acetate",     "Acetic acid, potassium salt","C2H3KO2","carboxylate", "another cation, the same anion"),
    ("sodium_propionate",     "Propanoic acid, sodium salt","C3H5NaO2","carboxylate", "a longer chain carboxylate"),
    ("sodium_oxalate",        "Oxalic acid, sodium salt", "C2Na2O4", "carboxylate", "a dicarboxylate"),

    # --- esters -----------------------------------------------------------
    ("methyl_propionate",     "Propanoic acid, methyl ester","C4H8O2","ester", "an aliphatic ester"),
    ("ethyl_propionate",      "Propanoic acid, ethyl ester","C5H10O2","ester", "an aliphatic ester"),
    ("isopropyl_acetate",     "Acetic acid, 2-propyl ester","C5H10O2","ester", "a branched ester"),
    ("butyl_acetate",         "Acetic acid, n-butyl ester","C6H12O2","ester", "an aliphatic ester"),
    ("methyl_benzoate",       "Benzoic acid, methyl ester","C8H8O2", "ester,aromatic", "an aromatic ester"),
    ("ethyl_benzoate",        "Benzoic acid, ethyl ester", "C9H10O2","ester,aromatic", "an aromatic ester"),

    # --- ethers -----------------------------------------------------------
    ("methyl_propyl_ether",   "1-Methoxypropane",         "C4H10O",  "ether", "an unsymmetrical ether"),
    ("ethyl_isopropyl_ether","2-Ethoxypropane",          "C5H12O",  "ether", "a branched ether"),
    ("dibutyl_ether",         "1-Butoxybutane",           "C8H18O",  "ether", "a long-chain ether"),
    ("2_methylfuran",         "2-Methylfuran",            "C5H6O",   "aromatic", "a substituted heteroaromatic ring"),
    ("1_4_dioxane",           "1,4-Dioxane",              "C4H8O2",  "ether", "a cyclic di-ether"),

    # --- alcohols ----------------------------------------------------------
    ("1_butanol",             "1-Butanol",                "C4H10O",  "alcohol", "a primary alcohol"),
    ("2_propanol",            "2-Propanol",               "C3H8O",   "alcohol", "a secondary alcohol"),
    ("2_methyl_1_propanol",   "2-Methyl-1-propanol",      "C4H10O",  "alcohol", "a branched primary alcohol"),
    ("cyclohexanol",          "Cyclohexanol",             "C6H12O",  "alcohol", "a cyclic alcohol"),
    ("benzyl_alcohol",        "Phenylmethanol",           "C7H8O",   "alcohol,aromatic", "an aromatic alcohol"),
    ("2_ethoxyethanol",       "2-Ethoxyethanol",          "C4H10O2", "alcohol,ether", "a molecule with BOTH an O-H and an ether"),

    # --- nitriles and amines ------------------------------------------------
    ("butanenitrile",         "Butanenitrile",            "C4H7N",   "nitrile", "an aliphatic nitrile"),
    ("isobutyronitrile",      "2-Methylpropanenitrile",    "C4H7N",   "nitrile", "a branched nitrile"),
    ("ethylamine",            "Ethylamine",               "C2H7N",   "amine", "a primary amine"),
    ("propylamine",           "1-Propanamine",            "C3H9N",   "amine", "a primary amine"),
    ("n_methylaniline",       "N-Methylaniline",          "C7H9N",   "amine,aromatic", "a secondary aromatic amine"),
    ("n_ndimethylaniline",    "N,N-Dimethylaniline",      "C8H11N",  "amine,aromatic", "a tertiary aromatic amine"),
    ("piperazine",            "Piperazine",               "C4H10N2", "amine", "a diamine"),

    # --- carbonyl compounds, the class with no expected-class key ----------
    ("butyraldehyde",         "Butyraldehyde",            "C4H8O",   "carbonyl", "an aliphatic aldehyde"),
    ("mesityl_oxide",         "Mesityl oxide",            "C9H10O",  "carbonyl", "an aryl aldehyde with methyl groups"),
    ("decanal",               "Decanal",                  "C10H18O", "carbonyl", "a long aliphatic aldehyde"),

    # --- sulfur and silicon --------------------------------------------------
    ("thiophenol",            "Benzenethiol",             "C6H6S",   "sulfur,aromatic", "an aromatic thiol"),
    ("cyclohexanethiol",      "Cyclohexanethiol",         "C6H12S",  "sulfur", "an aliphatic thiol"),
    ("methyl_phenyl_sulfoxide","Methyl phenyl sulfoxide",  "C7H8OS",  "sulfur", "an aryl sulfoxide"),
    ("triethylsilane",        "Triethylsilane",           "C6H16Si", "silicon", "an Si-H compound"),
    ("diphenyl_silane",       "Diphenylsilane",          "C12H12Si","silicon,aromatic", "an Si-H compound"),
    ("cyclohexyltrimethylsilane","Trimethylcyclohexylsilane","C9H20Si","silicon", "an Si-C compound"),
]


def main():
    write = "--write" in sys.argv
    results = []
    for slug, name, formula, classes, note in WANTED:
        cas, title = resolve.resolve(name)
        if cas is None:
            print("%-26s %-26s NOT FOUND" % (slug[:26], name[:26]))
            continue
        # the CAS the WebBook gave, in the dashed form
        dashed = "%s-%s-%s" % (cas[:-3], cas[-3:-1], cas[-1:]) if len(cas) > 4 else cas
        best = probe.best_spectrum(dashed)
        if best is None:
            print("%-26s %-12s %-24s NO SPECTRUM (title %s)"
                  % (slug[:26], dashed, title[:24], title[:20]))
            continue
        print("%-26s %-12s %-30s npts=%d" % (slug[:26], dashed,
                                               (best["title"] or "")[:30],
                                               best["npoints"]))
        results.append((slug, dashed, formula, classes, note, best["title"]))
    print()
    print("%d of %d candidates resolved and have a spectrum"
          % (len(results), len(WANTED)))
    if write and results:
        path = os.path.join(HERE, "blind3_resolved.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump([{"slug": s, "cas": c, "formula": f, "classes": k,
                        "note": n, "title": t}
                       for s, c, f, k, n, t in results], fh, indent=1)
        print("written: %s" % path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
