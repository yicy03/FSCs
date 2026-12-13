#!/usr/bin/env python3
"""The candidate list for the SECOND held-out set.

WHY A SECOND SET
----------------
The first held-out set (tests/samples/blind/, 26 compounds) measured the
gap between the tuning set and unseen data, and that gap narrowed from
6.9 to 3.8 percentage points.  A 26-compound set estimates a
3.8-point gap with a wide error bar, so the next measurement needs a
bigger sample.

The second set is a SEPARATE directory.  The first one keeps its
identity: it is the set the round-2 and round-3 fixes were measured
against, and re-using it would make those numbers un-comparable.

WHAT IS IN THE LIST
-------------------
The classes the first set covered thinly or not at all, plus the routine
classes in enough quantity to make the estimate meaningful:

  anhydride, acid halide, carboxylate salt, phosphorus, silicon,
  halide, sulfur, isocyanate/carbamate, imine, conjugated aromatic,
  and a spread of the ordinary organic classes so that the set is not
  made only of the hard cases.

EVERY CAS HERE MUST BE CHECKED AGAINST THE SPECTRUM'S OWN HEADER - a
compound the WebBook lists under a different registry number is a
wrong download, not a new compound.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

# slug, CAS, formula, classes, notes
CANDIDATES = [
    # --- anhydrides -------------------------------------------------
    ("acetic_anhydride",        "108-24-7",  "C4H6O3",   "anhydride", "two coupled carbonyls"),
    ("propanoic_anhydride",     "123-62-6",  "C6H10O3",  "anhydride", "two coupled carbonyls"),
    ("maleic_anhydride",        "108-31-6",  "C4H2O3",   "anhydride,alkene", "cyclic, conjugated"),
    ("succinic_anhydride",      "108-30-9",  "C4H4O3",   "anhydride", "five-membered ring"),
    ("benzoic_anhydride",       "108-52-9",  "C14H10O3", "anhydride,aromatic", "aromatic anhydride"),
    ("butyric_anhydride",       "106-31-4",  "C8H14O3",  "anhydride", "aliphatic anhydride"),

    # --- acid halides -----------------------------------------------
    ("acetyl_chloride",         "75-36-5",   "C2H3ClO",  "acid_halide", "no C-O-C, so not an ester"),
    ("propionyl_chloride",      "764-87-0",  "C3H5ClO",  "acid_halide", "aliphatic acid chloride"),
    ("benzoyl_chloride",        "98-88-8",   "C7H5ClO",  "acid_halide,aromatic", "aromatic acid chloride"),
    ("oxalyl_chloride",         "79-37-8",   "C2Cl2O2",  "acid_halide", "two acid chlorides"),
    ("acetyl_bromide",          "506-02-9",  "C2H3BrO",  "acid_halide", "bromo acid chloride"),

    # --- carboxylate salts ------------------------------------------
    ("sodium_acetate",          "127-09-3",  "C2H3NaO2", "carboxylate", "deprotonated; no O-H, two equal C-O"),
    ("potassium_benzoate",      "582-52-5",  "C7H5KO2",  "carboxylate,aromatic", "aromatic carboxylate"),
    ("sodium_benzoate",         "532-32-1",  "C7H5NaO2", "carboxylate,aromatic", "aromatic carboxylate"),
    ("ammonium_acetate",        "631-61-8",  "C2H7NO2",  "carboxylate,amine", "the salt of a weak acid and a weak base"),
    ("sodium_formate",          "283-52-1",  "CHNaO2",   "carboxylate", "the simplest carboxylate"),

    # --- phosphorus --------------------------------------------------
    ("triethyl_phosphate",      "78-40-0",   "C6H15O4P", "phosphorus", "P=O and P-O-C"),
    ("trimethyl_phosphate",     "512-56-1",  "C3H9O4P",  "phosphorus", "P=O and P-O-C"),
    ("triethyl_phosphite",      "122-52-1",  "C6H15O3P", "phosphorus", "P-O-C without P=O"),
    ("triphenylphosphine_oxide","791-28-6",  "C18H15OP", "phosphorus,aromatic", "P=O at 1100-1200"),
    ("thiophosphoryl_chloride", "3982-91-0", "Cl2OPS",   "phosphorus,sulfur", "P=S and P-Cl"),

    # --- silicon ------------------------------------------------------
    ("tetramethylsilane",       "75-76-3",   "C4H12Si",  "silicon", "SiMe4, no oxygen"),
    ("trimethylchlorosilane",   "75-77-4",   "C3H9ClSi", "silicon", "Si-Me and Si-Cl"),
    ("hexamethyldisiloxane",    "107-46-0",  "C6H18OSi2","silicon", "Si-O-Si"),
    ("triphenylsilane",         "867-36-7",  "C18H16Si", "silicon,aromatic", "Si-Ph with Si-H"),

    # --- halides -------------------------------------------------------
    ("bromochloromethane",      "74-97-5",   "CH2BrCl",  "alkyl_halide", "two different halogens"),
    ("iodoform",                "75-47-8",   "CHI3",     "alkyl_halide", "the C-I stretch at 660"),
    ("1-bromopropane",          "106-94-5",  "C3H7Br",   "alkyl_halide", "primary C-Br"),
    ("2-bromopropane",          "75-29-6",   "C3H7Br",   "alkyl_halide", "secondary C-Br"),
    ("trichloromethane",        "75-69-4",   "CHCl3",    "alkyl_halide", "chloroform"),
    ("1,2-dibromoethane",       "106-93-4",  "C2H4Br2",  "alkyl_halide", "dibromo"),

    # --- sulfur ---------------------------------------------------------
    ("ethanethiol",             "75-08-1",   "C2H6S",    "sulfur", "S-H at 2560"),
    ("dimethyl_disulfide",      "624-92-0",  "C2H6S2",   "sulfur", "S-S"),
    ("thiophene",               "110-84-1",  "C4H4S",    "sulfur,aromatic", "heteroaromatic S"),
    ("methanesulfonic_acid",    "75-75-2",   "CH4O3S",   "sulfur,carboxylic_acid", "sulfonic acid"),
    ("benzenesulfonamide",       "98-10-2",   "C6H7NO2S", "sulfur,amide", "the WebBook file for this CAS is the sulfonamide, not a sulfonyl chloride"),
    ("dimethyl_sulfoxide",      "67-68-1",   "C2H6OS",   "sulfur", "S=O at 1030"),

    # --- isocyanate / carbamate / imine ---------------------------------
    ("methyl_isocyanate",       "616-38-6",  "C2H3NO",   "amide", "isocyanate, N=C=O"),
    ("phenyl_isocyanate",       "103-72-0",  "C7H5NO",   "amide,aromatic", "aromatic isocyanate"),
    ("n_methylacetamide",       "79-16-3",   "C3H7NO",   "amide", "secondary amide"),
    ("acetamidine",             "407-57-6",  "C2H6N2",   "amine", "amidine, C=N"),
    ("phenyl_isothiocyanate",   "103-72-0",  "C7H5NS",   "sulfur", "N=C=S"),
    ("ethyl_isocyanate",        "151-56-4",  "C3H5NO",   "amide", "aliphatic isocyanate"),

    # --- conjugated aromatics ------------------------------------------
    ("benzophenone",            "119-61-9",  "C13H10O",  "carbonyl,aromatic", "aryl ketone"),
    ("cinnamaldehyde",          "104-55-2",  "C9H8O",    "aldehyde,alkene,aromatic", "conjugated enal"),
    ("cinnamic_acid",           "147-09-7",  "C9H8O2",   "carboxylic_acid,alkene,aromatic", "conjugated acid"),
    ("chalcone",                "94-41-1",   "C15H12O",  "carbonyl,alkene,aromatic", "diaryl enone"),
    ("benzil",                  "492-70-6",  "C14H10O2", "carbonyl,aromatic", "alpha-diketone"),
    ("diphenyl_ether",          "101-84-8",  "C12H10O",  "ether,aromatic", "diaryl ether"),
    ("triphenyl_phosphate",      "115-86-6",  "C18H15O4P", "phosphorus,aromatic", "the WebBook file for this CAS is triphenyl phosphate, not a triphenylamine"),

    # --- routine organic, for a representative sample -------------------
    ("hexanoic_acid",           "142-62-1",  "C6H12O2",  "carboxylic_acid", "the gas phase has no dimer envelope"),
    ("butanoic_acid",           "107-92-6",  "C4H8O2",   "carboxylic_acid", "aliphatic acid"),
    ("valeric_acid",            "109-52-4",  "C5H10O2",  "carboxylic_acid", "aliphatic acid"),
    ("cyclohexanecarboxylic_acid","98-89-5",  "C7H12O2",  "carboxylic_acid", "ring acid"),
    ("1_pentanol",              "71-41-0",   "C5H12O",   "alcohol", "primary alcohol"),
    ("2_butanol",               "78-92-3",   "C4H10O",   "alcohol", "secondary alcohol"),
    ("cyclohexanone",           "108-94-1",  "C6H10O",   "ketone", "cyclic ketone"),
    ("acetophenone",            "98-86-2",   "C8H8O",    "carbonyl,aromatic", "aryl ketone"),
    ("benzaldehyde",            "100-52-7",  "C7H6O",    "aldehyde,aromatic", "aromatic aldehyde"),
    ("methyl_acetate",          "79-20-9",   "C3H6O2",   "ester", "ester"),
    ("ethyl_butyrate",          "105-46-4",  "C6H12O2",  "ester", "aliphatic ester"),
    ("diethyl_ether",           "60-29-7",   "C4H10O",   "ether", "aliphatic ether"),
    ("tetrahydrofuran",         "109-99-9",  "C4H8O",    "ether", "cyclic ether"),
    ("acetonitrile",            "75-05-8",   "C2H3N",    "nitrile", "nitrile"),
    ("acrylonitrile",           "107-13-1",  "C3H3N",    "nitrile,alkene", "conjugated nitrile"),
    ("diethylamine",            "109-89-7",  "C4H11N",   "amine", "secondary amine"),
    ("benzylamine",             "100-46-9",  "C7H9N",    "amine,aromatic", "primary aromatic amine"),
    ("nitrobenzene",            "98-95-3",   "C6H5NO2",  "nitro,aromatic", "aromatic nitro"),
    ("nitroethane",             "79-10-5",   "C2H5NO2",  "nitro", "aliphatic nitro"),
    ("pyridine",                "110-86-1",  "C5H5N",    "aromatic", "heteroaromatic N"),
    ("furan",                   "110-00-9",  "C4H4O",    "aromatic", "heteroaromatic O"),
    ("piperidine",              "110-89-4",  "C5H11N",   "amine", "cyclic secondary amine"),
    ("cyclohexene",             "110-83-8",  "C6H10",    "alkene", "cyclic alkene"),
    ("1_pentyne",               "693-52-5",  "C5H8",     "alkyne", "terminal alkyne"),
    ("styrene",                 "100-42-5",  "C8H8",     "alkene,aromatic", "vinyl benzene"),
    ("phenol",                  "108-95-2",  "C6H6O",    "alcohol,aromatic", "phenol"),
    ("aniline",                 "62-53-3",   "C6H7N",    "amine,aromatic", "aniline"),
]


def rows():
    """The candidate list as (slug, cas, formula, classes, notes)."""
    return CANDIDATES


if __name__ == "__main__":
    seen = {}
    for slug, cas, *_rest in CANDIDATES:
        if slug in seen:
            print("DUPLICATE SLUG: %s" % slug)
        seen[slug] = cas
    print("%d candidates" % len(CANDIDATES))
