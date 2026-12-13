#!/usr/bin/env python3
"""Extract the Sadtler RAMAN cards of Lin-Vien et al., Chapter 18.

Source: Lin-Vien, N.; Daimay, M.; Colthup, N.; Fateley, W.; Grasselli, J.
"The Handbook of Infrared and Raman Characteristic Frequencies of Organic
Molecules", Elsevier 1991, Ch. 18 ("Selected Infrared and Raman Spectra
from the Sadtler Research Laboratories ... for Compounds with Structures
Discussed in Chapters 2-17").

WHAT IS ON THE PAGES
--------------------
The chapter opens with an INDEX that gives, for each card, the chapter
number of the book's functional-group chapter the compound belongs to, the
compound's name and the page it is on:

    8
    acrylonitrile      338
    butyronitrile      339

Then each card is a scanned Sadtler card:

    2798 R cis-3-HEXENE
    RAMAN DATA        Cary 83
    ...
    2935/116.5  2876/89.1  1662/181.6
    Spectral slit width 6 cm-1

so the printed table is a list of WAVENUMBER/INTENSITY pairs - the strong
RAMAN lines only.

WHY THIS SCRIPT EXISTS
----------------------
`tests/validate_sadtler.py` checks that the tool finds the groups a
Raman spectrum is good for, and `tests/test_sadtler.py` checks the
documented compounds.  Their input used to live in the scratch directory,
which is pruned after about 24 hours, so they could no longer be run.  The
extractor is kept here, next to the validators, and its output goes to a
directory that survives.

Usage:
    python3.12 tests/extract_sadtler.py [--out PATH]

Output (JSON): a list of
    {"compound": "cis-3-hexene", "chapter": 6, "page": 27,
     "bands": [{"wn": 2935, "int": 116.5}, ...]}
"""
import json
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

DEFAULT_OUT = os.path.expanduser("~/ir-spectra-books/sadtler_matched.json")
TESS = "/opt/homebrew/bin/tesseract"
DPI = 300

# A printed Raman line: "2935/116.5" - the wavenumber, a slash, and the
# relative intensity.
PAIR_RE = re.compile(r"(\d{3,4})\s*/\s*(\d{1,4}(?:\.\d)?)")

# The chapter numbers this selection uses, and the functional-group
# chapter each one stands for (from the Chapter 18 contents).
CHAPTERS = {
    6: "alkenes", 7: "alkynes", 8: "nitriles", 9: "carbonyls",
    10: "amines", 11: "nitro compounds", 12: "nitrogen-oxygen compounds",
    13: "isocyanates", 14: "sulfur compounds", 15: "silicon compounds",
    16: "phosphorus compounds", 17: "aromatic and heteroaromatic compounds",
}


def find_pdf():
    import glob
    hits = glob.glob(os.path.expanduser(
        "~/Downloads/The_Handbook*Chapter_18*.pdf"))
    if hits:
        return hits[0]
    raise SystemExit("the Chapter 18 PDF is not in ~/Downloads")


def render(path, outdir, dpi=DPI):
    os.makedirs(outdir, exist_ok=True)
    subprocess.run(
        ["pdftoppm", "-r", str(dpi), "-png", path, os.path.join(outdir, "sg")],
        check=True)
    return sorted(os.path.join(outdir, f) for f in os.listdir(outdir)
                  if f.endswith(".png"))


def ocr(img, psm=6):
    proc = subprocess.run([TESS, img, "stdout", "--psm", str(psm)],
                          capture_output=True, check=False)
    return proc.stdout.decode("utf-8", "replace")


def parse_index(text):
    """The index of the chapter: (chapter, compound, page) triples.

    The index is a list of names, each followed by the page it is on,
    with the chapter number printed above the first name of each chapter.
    """
    out = []
    lines = [ln.strip() for ln in text.split("\n")]
    chapter = None
    i = 0
    while i < len(lines):
        line = lines[i]
        if re.fullmatch(r"\d{1,2}", line):
            n = int(line)
            if n in CHAPTERS:
                chapter = n
            i += 1
            continue
        # a name, possibly over several lines, then a page number
        if line and not re.fullmatch(r"[\d\s ]*", line):
            name = line
            j = i + 1
            page = None
            while j < len(lines) and j < i + 6:
                cand = lines[j]
                if re.fullmatch(r"\d{2,4}", cand):
                    page = int(cand)
                    j += 1
                    break
                if re.fullmatch(r"\d{1,2}", cand):
                    # a chapter number
                    if int(cand) in CHAPTERS:
                        chapter = int(cand)
                        j += 1
                        continue
                if cand:
                    name += " " + cand
                j += 1
            if page is not None and chapter is not None:
                out.append({"chapter": chapter, "compound": name,
                            "page": page})
            i = j
            continue
        i += 1
    return out


def parse_card(text):
    """The compound's name and the printed Raman lines of one card."""
    lines = [ln.strip() for ln in text.split("\n")]
    name = None
    for ln in lines[:12]:
        # the card's heading: a number, a letter, then the compound's
        # name in capitals
        m = re.match(r"^\d{3,4}\s*[A-Z]?\s*(.+?)$", ln)
        if m:
            cand = m.group(1).strip()
            if len(cand) >= 4 and re.search(r"[A-Za-z]", cand):
                name = cand
                break
        if re.match(r"^[A-Z][A-Z0-9\-,\s()']{3,}$", ln) and "RAMAN" not in ln:
            name = ln
            break
    bands = []
    for m in PAIR_RE.finditer(text):
        wn = int(m.group(1))
        if not (100 <= wn <= 4000):
            continue
        bands.append({"wn": wn, "int": float(m.group(2))})
    # the same line can be printed twice (the card repeats the list)
    seen = set()
    uniq = []
    for b in bands:
        if b["wn"] in seen:
            continue
        seen.add(b["wn"])
        uniq.append(b)
    return name, uniq


def main():
    out = DEFAULT_OUT
    if "--out" in sys.argv:
        out = sys.argv[sys.argv.index("--out") + 1]
    pdf = find_pdf()

    import fitz
    doc = fitz.open(pdf)
    index_text = "\n".join(doc[i].get_text() for i in range(2, 9))
    index = parse_index(index_text)
    print("index entries: %d" % len(index))

    with tempfile.TemporaryDirectory() as tmpdir:
        pages = render(pdf, tmpdir)
        # The INDEX prints the page of the WHOLE book, while this PDF is
        # an extract whose own pages are numbered 1..116 - so the two
        # page numbers do not agree.  What does agree is the ORDER: the
        # index lists the cards in the order they appear, so the cards are
        # read in page order and matched to the index in that order.
        cards = []
        for png in pages:
            text = ocr(png)
            m = re.search(r"Printed page (\d+) of", text)
            printed = int(m.group(1)) if m else None
            name, bands = parse_card(text)
            if name and bands:
                cards.append({"page": printed, "name": name, "bands": bands})
        print("cards with bands: %d" % len(cards))

    records = []
    for entry, card in zip(index, cards):
        name = card["name"]
        # the card's heading is sometimes read badly by the OCR - a card
        # whose "name" is a supplier's address or a line of the header
        # has been read as the compound's name.  The INDEX name comes
        # from the book's own text layer, so it is used instead.
        if (not name or name.startswith(("0", "_")) or
                any(w in name for w in ("Source", "Willoughby", "Rochester",
                                        "Mol.", "M.P.", "Inc."))):
            name = entry["compound"]
        records.append({"compound": name,
                        "index_compound": entry["compound"],
                        "chapter": entry["chapter"],
                        "page": card["page"],
                        "bands": card["bands"]})
    if not records:
        print("no cards were matched to the index")
        return 1
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(records, fh, indent=1)
    print("cards: %d   -> %s" % (len(records), out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
