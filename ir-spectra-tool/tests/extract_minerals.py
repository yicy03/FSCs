#!/usr/bin/env python3
"""Extract the reference mineral spectra of Chukanov et al.

Source: Chukanov, N. V.; Chervonnyi, A. D.; "Infrared Spectroscopy of
Minerals and Related Compounds", Springer, 2013.  The second chapter lists
965 reference spectra, one per mineral, each with the mineral's name, its
chemical formula and the wavenumbers of its bands:

    Bo34 Ludwigite Mg-rich Mg2Fe3+(BO3)O2 (Fig. 2.3)
    Locality: Schlegeistal, Zillertaler Alps, Austria.
    ...
    Wavenumbers (cm-1): 1315sh, 1268s, 1118sh, 950sh, 880w, 803w, 720s,
    630sh, 575sh, 502s, 480s, 412s, 346, 257w.

That list is the ground truth for the mineral classifier: the classifier
scores a band SET, and this is the largest set of real mineral spectra
that exists.

WHY THIS SCRIPT EXISTS
----------------------
`tests/validate_minerals.py` scores the classifier against these spectra
and `tests/validate_mineral_classifier.py` reports its accuracy.  Their
input used to live in the scratch directory, which is pruned after about
24 hours, so neither could be run.  The extractor is kept here, next to
the validators, and its output goes to a directory that survives.

Usage:
    python3.12 tests/extract_minerals.py [--out PATH]

Output (JSON): a list of
    {"name": "Ludwigite", "formula": "Mg2Fe3+(BO3)O2", "bands": [1315, ...]}
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

PDF = os.path.expanduser("~/Downloads/IR-Spectra-Minerals.pdf")
DEFAULT_OUT = os.path.expanduser("~/ir-spectra-books/mineral_spectra.json")

# A mineral heading: the book's own sample symbol, the mineral's name and
# its chemical formula:
#   "Bo34 Ludwigite Mg-rich Mg2Fe3+(BO3)O2 (Fig. 2.3)"
#   "B120 Alfredstelznerite Ca4[B4O4(OH)6]4.19H2O (Fig. 2.6)"
# The name and the formula are separated by a space, but BOTH may contain
# spaces ("Ludwigite Mg-rich", "Pertsevite-(OH) Mg2(BO3)(OH)"), so the
# heading is matched as a whole and the two parts are split afterwards -
# a non-greedy group here would swallow the name.
HEAD_RE = re.compile(
    r"^([A-Za-z]{1,4}\d{1,3}[a-z]?)\s+(.+?)\s*\((?:Fig|Figure)\.?\s*[\d.]+\)\s*$")
# The name starts with a capital and holds no bracket - the formula does.
NAME_SPLIT = re.compile(r"^(.*?)\s+(\S.*)$")
# A formula may be a plain sequence of element symbols ("BeO", "NiO",
# "C") - no digits and no brackets at all.  The element symbols the book
# uses are the common ones, so they are listed here.
ELEMENTS = ("Na", "K", "Ca", "Mg", "Fe", "Al", "Si", "Cu", "Zn", "Mn",
            "Co", "Ni", "Cr", "Ti", "Ba", "Sr", "Pb", "Be", "Bi", "Cd",
            "Ag", "Au", "Li", "B", "C", "N", "O", "S", "P", "F", "Cl",
            "Br", "I", "H", "V", "As", "Sb", "Sn", "Zr", "Nb", "Ta", "W",
            "Mo", "Sc", "Y", "La", "Ce", "Nd", "Sm", "Gd", "Yb", "Rb",
            "Cs", "Te", "Se", "Tl", "Ge", "Ga", "In", "Hf", "Re",
            "Hg", "Pd", "Pt", "Rh", "Ru", "Os", "Ir", "U", "Th", "Rb",
            "Ba", "Sr", "Tl", "Ac", "Pa", "Np", "Pu", "Ar", "Ne", "Kr",
            "Xe", "He", "Li", "Rb", "Sr", "Yb", "Lu", "Tm", "Er", "Ho",
            "Dy", "Tb", "Tb", "Gd", "Eu", "Pm", "Np", "Ra", "Fr", "Rn")
# The symbols are matched LONGEST FIRST and each one must not be the
# start of a longer symbol: without that, "Be" is matched as "B" and
# the rest of the formula fails to match.  A stoichiometric number may
# follow EVERY element, not only the first: "CaCO3" is Ca, C, O3.
_ELEMENTS_ALT = "|".join(sorted(ELEMENTS, key=len, reverse=True))
CHEMICAL_RE = re.compile(
    r"(?:(?:%s)(?![a-z]))(?:[0-9\.]*(?:\u00b7[0-9]*)?)"
    r"(?:(?:%s)(?![a-z])(?:[0-9\.]*(?:\u00b7[0-9]*)?))*" % (
        _ELEMENTS_ALT, _ELEMENTS_ALT))
WAVENUM_RE = re.compile(
    r"Wavenumbers\s*\(cm\s*[\u2212\u2013-]\s*1\)\s*:", re.I)
# a band: a number, optionally followed by an intensity code and
# optionally in brackets ("(2720sh)")
BAND_RE = re.compile(r"\(?\s*(\d{2,4})\s*(?:sh|s|w|m|b|vs|vw)?\s*\)?")


def load_pages():
    import fitz
    doc = fitz.open(PDF)
    out = []
    for i, page in enumerate(doc):
        out.append("=== PAGE %d ===" % (i + 1))
        out.append(page.get_text())
    return "\n".join(out)


def split_name_formula(rest):
    """The mineral's name and its chemical formula.

    The book prints "Ludwigite Mg-rich Mg2Fe3+(BO3)O2": the name may hold
    a space ("Ludwigite Mg-rich", "Pertsevite-(OH)"), and the formula
    holds the brackets, the digits and the operators.  The formula is
    therefore the LAST run of tokens that contains a digit or a bracket,
    and everything before it is the name.

    A formula may also hold NEITHER - "Bromellite BeO", "Bunsenite NiO",
    "Tenorite CuO" - so a trailing token that is a chemical formula on
    its own is taken as the formula as well.
    """
    tokens = rest.split()
    if len(tokens) < 2:
        return rest.strip(), ""
    # walk from the end while the token still looks like a formula part
    k = len(tokens)
    while k > 1:
        tok = tokens[k - 1]
        if re.search(r"[\d\[\]()+\u00b7.]", tok):
            k -= 1
            continue
        break
    formula = " ".join(tokens[k:])
    name = " ".join(tokens[:k])
    # a trailing token that is a chemical formula on its own ("BeO") is
    # part of the formula, not of the name
    if not formula:
        for cand in reversed(tokens[-2:]):
            # a Greek prefix marks a polymorph ("beta-AsS"), so the
            # prefix is allowed in front of the formula
            stripped = re.sub(r"^[\u03b1-\u03c9\u0391-\u03a9\-]+", "", cand)
            if CHEMICAL_RE.fullmatch(stripped):
                formula = cand
                name = " ".join(tokens[:-1])
                break
    if not name:
        name, formula = tokens[0], " ".join(tokens[1:])
    return name.strip(), formula.strip()


def parse(text):
    """Every mineral that has a printed wavenumber list."""
    records = []
    # the text is split into the blocks that hold one mineral each: the
    # heading, then the paragraphs, then the wavenumber list
    lines = text.split("\n")
    i = 0
    while i < len(lines):
        m = HEAD_RE.match(lines[i].strip())
        if not m:
            i += 1
            continue
        symbol, rest = m.group(1), m.group(2)
        # the name and the formula are split at the LAST space before the
        # formula starts.  The formula holds the brackets, the digits and
        # the operators; the name is what is left.
        name, formula = split_name_formula(rest)
        # the wavenumber list follows, possibly on the next lines
        j = i + 1
        bands = None
        while j < len(lines) and j < i + 40:
            line = lines[j]
            if HEAD_RE.match(line.strip()):
                break
            wm = WAVENUM_RE.search(line)
            if wm:
                # the list continues over the following lines until a
                # line that starts a new paragraph
                chunk = line[wm.end():]
                k = j + 1
                while k < len(lines):
                    nxt = lines[k]
                    if WAVENUM_RE.search(nxt) or HEAD_RE.match(nxt.strip()):
                        break
                    # a list line continues while it holds only bands
                    if BAND_RE.fullmatch(nxt.strip() or "x"):
                        chunk += " " + nxt
                        k += 1
                        continue
                    if re.match(r"^\s*\(?\d{2,4}", nxt.strip()):
                        chunk += " " + nxt
                        k += 1
                        continue
                    break
                bands = [int(b.group(1))
                         for b in BAND_RE.finditer(chunk)
                         if 50 <= int(b.group(1)) <= 4000]
                break
            j += 1
        if bands and len(bands) >= 3:
            records.append({"title": name.strip(),
                            "formula": formula.strip(),
                            "symbol": symbol,
                            "bands": [{"wn": b} for b in sorted(set(bands))]})
        i = max(j, i + 1)
    return records


def main():
    out = DEFAULT_OUT
    if "--out" in sys.argv:
        out = sys.argv[sys.argv.index("--out") + 1]
    if not os.path.exists(PDF):
        raise SystemExit("missing %s" % PDF)
    records = parse(load_pages())
    if not records:
        print("no mineral spectra were read - the book's text layer may "
              "have changed")
        return 1
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(records, fh, indent=1)
    print("minerals: %d   -> %s" % (len(records), out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
