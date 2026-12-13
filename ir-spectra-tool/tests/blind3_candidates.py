#!/usr/bin/env python3
"""The candidate list for the THIRD held-out set.

WHY A THIRD SET
---------------
The first two held-out sets agree on the class-recovery rate to within
0.1 of a percentage point, which says the 26-compound estimate was
sound.  But 72 held-out compounds still estimate a 3.8-point gap with a
wide error bar, and several classes have only two or three instances in
the whole corpus:

| class | instances in all three sets |
|---|---:|
| alkyne | 2 |
| carbonyl | 2 |
| ketone | 4 |
| acid_halide | 4 |
| carboxylate | 4 |

So the third set aims at SAMPLE SIZE in the thin classes, and it adds
the compounds the first two sets left out of the easy ones - every class
that the tool can be tested on at all.

WHAT THE SET MUST NOT BE
------------------------
A third look at the same compounds.  Every CAS below is checked against
the set it is in, and a compound already in `tests/samples/nist/`,
`tests/samples/blind/` or `tests/samples/blind2/` is not repeated - a
repeat adds no evidence and makes the corpus look bigger than it is.

The expectations are written from the compound names and formulas, and
the download is verified against the spectrum's own `##TITLE=` and
`##CAS REGISTRY NO=` - CAS 98-10-2 taught this project that a correct
CAS with an invented NAME passes a CAS check and is still wrong.
"""
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# The compounds already in the corpus.  A candidate that is in here is
# skipped, so the set cannot quietly re-test what is already known.
def _seen():
    seen = set()
    for d in ("nist", "blind", "blind2"):
        path = os.path.join(ROOT, "tests", "samples", d, "EXPECTED.tsv")
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as fh:
            fh.readline()
            for line in fh:
                parts = line.rstrip("\n").split("\t")
                if len(parts) > 1:
                    seen.add(parts[1].strip())      # the CAS
    return seen


SEEN_CAS = _seen()

# slug, CAS, formula, classes, note
CANDIDATES = [
    # --- alkynes: the thinnest class in the corpus --------------------
    ("2_butyne",                "74-94-1",   "C4H6",    "alkyne", "a terminal and an internal C#C on one molecule"),
    ("3_3_dimethyl_1_butyne",   "63-02-3",   "C6H10",   "alkyne", "terminal alkyne"),
    ("1_pentyne",               "917-92-0",  "C5H8",    "alkyne", "terminal alkyne"),
    ("3_3_dimethyl_1_butyne_b","917-93-1",  "C6H10",   "alkyne", "a second alkyne isomer, if the WebBook carries it"),
    ("phenylacetylene",         "628-32-0",  "C8H6",    "alkyne,aromatic", "aryl alkyne"),
    ("2_ethynylpyridine",       "2518-48-3", "C7H5N",   "alkyne,aromatic", "heteroaromatic alkyne"),

    # --- ketones and aldehydes, the thin classes ----------------------
    ("butanone",                "78-92-3",   "C4H8O",   "ketone", "a methyl ketone next to an ethyl"),
    ("3_pentanone",             "96-22-0",   "C5H10O",  "ketone", "symmetrical ketone"),
    ("cyclohexanone",           "108-94-1",  "C6H10O",  "ketone", "cyclic ketone"),
    ("isobutyraldehyde",        "78-92-3",   "C4H8O",   "aldehyde", "an aliphatic aldehyde with a branched chain"),
    ("butanal",                 "123-72-8",  "C4H8O",   "aldehyde", "an aliphatic aldehyde"),
    ("valeraldehyde",           "110-62-3",  "C5H10O",  "aldehyde", "an aliphatic aldehyde"),
    ("o_tolualdehyde",          "104-87-0",  "C8H8O",   "aldehyde,aromatic", "an aromatic aldehyde with an ortho methyl"),
    ("p_tolualdehyde",          "104-49-4",  "C8H8O",   "aldehyde,aromatic", "a para-substituted aromatic aldehyde"),

    # --- acid halides -------------------------------------------------
    ("propionyl_chloride",      "764-87-0",  "C3H5ClO", "acid_halide", "aliphatic acid chloride"),
    ("butanoyl_chloride",       "109-69-3",  "C4H7ClO", "acid_halide", "aliphatic acid chloride"),
    ("pivaloyl_chloride",       "753-89-9",  "C5H9ClO", "acid_halide", "a branched acid chloride"),
    ("oxalyl_chloride",         "79-37-8",   "C2Cl2O2", "acid_halide", "two acid chlorides on one skeleton"),

    # --- carboxylate salts --------------------------------------------
    ("sodium_acetate",          "127-09-3",  "C2H3NaO2","carboxylate", "the simplest carboxylate"),
    ("potassium_acetate",       "127-08-4",  "C2H3KO2", "carboxylate", "another cation, the same anion"),
    ("sodium_propionate",       "627-37-0",  "C3H5NaO2","carboxylate", "a longer chain carboxylate"),
    ("sodium_oxalate",          "68-26-8",   "C2Na2O4", "carboxylate", "a dicarboxylate"),

    # --- esters --------------------------------------------------------
    ("methyl_propionate",       "554-12-1",  "C4H8O2",  "ester", "an aliphatic ester"),
    ("ethyl_propionate",        "105-37-3",  "C5H10O2", "ester", "an aliphatic ester"),
    ("isopropyl_acetate",       "108-21-4",  "C5H10O2", "ester", "a branched ester"),
    ("butyl_acetate",           "123-86-4",  "C6H12O2", "ester", "an aliphatic ester"),
    ("methyl_benzoate",         "93-58-2",   "C8H8O2",  "ester,aromatic", "an aromatic ester"),
    ("ethyl_benzoate",          "93-89-0",   "C9H10O2", "ester,aromatic", "an aromatic ester"),

    # --- ethers --------------------------------------------------------
    ("methyl_propyl_ether",     "557-31-3",  "C4H10O",  "ether", "an unsymmetrical ether"),
    ("ethyl_isopropyl_ether",  "627-08-3",  "C5H12O",  "ether", "a branched ether"),
    ("dibutyl_ether",          "142-96-1",  "C8H18O",  "ether", "a long-chain ether"),
    ("furan",                   "110-00-9",  "C4H4O",   "aromatic", "a heteroaromatic ring with an oxygen"),
    ("2_methylfuran",           "534-22-7",  "C5H6O",   "aromatic", "a substituted heteroaromatic ring"),
    ("dioxane",                 "123-91-1",  "C4H8O2",  "ether", "a cyclic di-ether"),

    # --- alcohols ------------------------------------------------------
    ("1_butanol",               "71-36-3",   "C4H10O",  "alcohol", "a primary alcohol"),
    ("2_propanol",              "67-63-0",   "C3H8O",   "alcohol", "a secondary alcohol"),
    ("2_methylpropanol",        "78-83-1",   "C4H10O",  "alcohol", "a branched primary alcohol"),
    ("cyclohexanol",            "108-93-0",  "C6H12O",  "alcohol", "a cyclic alcohol"),
    ("benzyl_alcohol",          "100-51-6",  "C7H8O",   "alcohol,aromatic", "an aromatic alcohol"),
    ("phenol",                  "108-95-2",  "C6H6O",   "alcohol,aromatic", "a phenol"),
    ("2_ethoxyethanol",         "110-80-5",  "C4H10O2", "alcohol,ether", "a molecule with BOTH an O-H and an ether"),

    # --- nitriles and amines -------------------------------------------
    ("acetonitrile",             "75-05-8",   "C2H3N",   "nitrile", "the simplest nitrile"),
    ("butanenitrile",            "109-74-0",  "C4H7N",   "nitrile", "an aliphatic nitrile"),
    ("propanenitrile",          "107-12-0",  "C3H5N",   "nitrile", "an aliphatic nitrile"),
    ("isobutyronitrile",        "78-82-0",   "C4H7N",   "nitrile", "a branched nitrile"),
    ("methylamine",             "74-89-5",   "CH5N",    "amine", "a primary amine"),
    ("ethylamine",              "75-04-7",   "C2H7N",   "amine", "a primary amine"),
    ("propylamine",             "107-13-1",  "C3H9N",   "amine", "a primary amine"),
    ("n_methylaniline",         "100-61-6",  "C7H9N",   "amine,aromatic", "a secondary aromatic amine"),
    ("n_ndimethylaniline",      "121-69-7",  "C8H11N",  "amine,aromatic", "a tertiary aromatic amine"),
    ("piperazine",              "110-85-0",  "C4H10N2", "amine", "a diamine"),

    # --- carbonyl compounds, the class with no expected-class key ------
    ("acetophenone",            "98-86-2",   "C8H8O",   "carbonyl", "an aryl ketone"),
    ("benzophenone",            "119-61-9",  "C13H10O", "carbonyl", "a diaryl ketone"),
    ("butyraldehyde",           "123-72-8",  "C4H8O",   "carbonyl", "an aliphatic aldehyde"),
    ("mesityl_oxide",           "123-54-6",  "C9H10O",  "carbonyl", "an aryl aldehyde with methyl groups"),

    # --- sulfur and silicon, to widen the thin ones --------------------
    ("thiophenol",              "108-00-9",  "C6H6S",   "sulfur,aromatic", "an aromatic thiol"),
    ("benzenethiol",            "108-00-9",  "C6H6S",   "sulfur,aromatic", "an aromatic thiol"),
    ("cyclohexanethiol",        "1569-69-3", "C6H12S",  "sulfur", "an aliphatic thiol"),
    ("methyl_phenyl_sulfoxide", "1193-82-4", "C7H8OS",  "sulfur", "an aryl sulfoxide"),
    ("triethylsilane",          "617-84-5",  "C6H16Si", "silicon", "an Si-H compound"),
    ("diphenyl_silane",         "918-40-3",  "C12H12Si","silicon,aromatic", "an Si-H compound"),
    ("hexamethyldisiloxane",    "107-46-0",  "C6H18OSi2","silicon", "a disiloxane"),
]


def rows():
    """The candidate list, minus anything already in the corpus."""
    out = []
    for slug, cas, formula, classes, note in CANDIDATES:
        if cas in SEEN_CAS:
            continue
        out.append((slug, cas, formula, classes, note))
    return out


def duplicates():
    """Slugs or CAS numbers that appear twice in the list."""
    slugs, cases = {}, {}
    for slug, cas, *_ in CANDIDATES:
        slugs.setdefault(slug, []).append(cas)
        cases.setdefault(cas, []).append(slug)
    return {k: v for k, v in list(slugs.items()) + list(cases.items())
            if len(v) > 1}


if __name__ == "__main__":
    dup = duplicates()
    if dup:
        print("DUPLICATES in the candidate list:")
        for k, v in dup.items():
            print("   %s -> %s" % (k, v))
    keep = rows()
    print("%d candidates, %d already in the corpus (skipped)"
          % (len(CANDIDATES), len(CANDIDATES) - len(keep)))
    for slug, cas, *_ in keep:
        print("   %-24s %s" % (slug, cas))
