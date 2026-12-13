#!/usr/bin/env python3
"""Extract the ground truth of Lin-Vien et al., Appendix 1, by OCR.

Source: Lin-Vien, N.; Daimay, M.; Colthup, N.; Fateley, W.; Grasselli, J.
"The Handbook of Infrared and Raman Characteristic Frequencies of Organic
Molecules", Elsevier 1991, Appendix 1 ("Infrared and Raman Spectra of
Common Organic Compounds - From the Aldrich Library of FT-IR Spectra and
the Dollish, Fateley and Bentley Collection").

WHAT IS ON THE PAGES
--------------------
Each page holds one or two compounds: an Aldrich FT-IR spectrum (the upper
panel) and a Raman spectrum (the lower panel), under a header that prints
the IR PEAK POSITIONS for that compound.

The peak list is a compact unruled ARRAY OF WAVENUMBERS in the upper right
of each card - three columns, three or fewer rows - with NO intensities:

    1577.8  1160.7  868.1
    1461.0  1079.9  782.4
    1400.2   997.8  672.7

so the numbers must be read by POSITION, not by a "wavenumber/intensity"
pattern - there is no slash in the card.

Page 9 (isoprene) is a Dollish-Fateley RAMAN card with no IR peak list, so
it carries no ground truth and is excluded.

WHY THIS SCRIPT EXISTS
----------------------
`tests/validate_appendix1.py` checks that the tool assigns a group to each
printed peak and that it finds the groups the compound's own structure
demands.  Its input used to live in the scratch directory, which is pruned
after about 24 hours, so the check could no longer be run.  The extractor is
kept here, next to the validator, and its output goes to a directory that
survives.

Usage:
    python3.12 tests/extract_appendix1.py [--out PATH]

Output (JSON): a list of
    {"name": "bromobenzene", "ir_peaks": [457.1, 683.8, ...]}
"""
import json
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

DEFAULT_OUT = os.path.expanduser("~/ir-spectra-books/appendix1.json")
TESS = "/opt/homebrew/bin/tesseract"
DPI = 300

# The peak list sits in the RIGHT-HAND columns of each card's header (at
# about 72% of the page width and beyond).  The header also prints the
# compound's physical constants ("FW 147.00", "mp -24 C"), which are
# numbers too, so the peak list is found by POSITION, not by a
# "wavenumber/intensity" pattern - there is no slash in the card.
PEAK_X_MIN = 0.68          # fraction of the page width
NAME_X_MAX = 0.32          # the compound name is in the left block
# The page's own header and footer are above and below every card.
PAGE_HEADER_Y = 90         # pixels, at 300 dpi
HEADER_Y_FRACTION = 0.17   # the header strip of a card

# A wavenumber in the peak list: four digits and one decimal.  The OCR
# drops the decimal point on some of them ("7824" for "782.4", "15778" for
# "1577.8"), so a four- or five-digit number is accepted when it is in the
# IR range - a five-digit one is a four-digit value with the point lost.
NUMBER_RE = re.compile(r"^(\d{3,5})(?:\.(\d))?$")

# A compound name: letters, and the digits that belong to a locant
# ("1,3-dichlorobenzene", "2-Picoline").
NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9,\-\s()']{2,50}$")
# The card's FIRST line holds the ALDRICH catalogue number and the CAS
# number ("D5682-9 CAS [106-46-7]"), and the compound's name is on the
# line BELOW it.  A catalogue number is digits and dashes only, and the
# CAS number is six digits.
CATALOGUE_RE = re.compile(r"^[A-Z]?\d{3,6}-?\d?$")
# A name must start with a letter OR with a locant ("1,3-"), but a name
# that is only digits is a number, not a name.
NOT_A_NAME = re.compile(r"^[\d\s.,%()\-]+$")


def find_pdf():
    """The book's PDF.  The file name carries a run of dashes and a
    typographic em dash, so it is matched by glob rather than spelled
    out - a spelled-out name breaks the moment the dashes are counted
    wrongly."""
    import glob
    hits = glob.glob(os.path.expanduser(
        "~/Downloads/The_Handbook*Appendix_1*.pdf"))
    if hits:
        return hits[0]
    raise SystemExit("the Appendix 1 PDF is not in ~/Downloads")


def render(path, outdir, dpi=DPI):
    """The PDF's pages as PNG images."""
    os.makedirs(outdir, exist_ok=True)
    subprocess.run(
        ["pdftoppm", "-r", str(dpi), "-png", path, os.path.join(outdir, "pg")],
        check=True)
    return sorted(os.path.join(outdir, f) for f in os.listdir(outdir)
                  if f.endswith(".png"))


def words_tsv(img):
    """Every word of the page, with its box."""
    proc = subprocess.run([TESS, img, "stdout", "tsv"],
                          capture_output=True, check=False)
    out = []
    for line in proc.stdout.decode("utf-8", "replace").splitlines()[1:]:
        f = line.split("\t")
        if len(f) < 12 or not f[11].strip():
            continue
        try:
            left, top, width, height = (int(f[6]), int(f[7]),
                                        int(f[8]), int(f[9]))
        except ValueError:
            continue
        out.append({"text": f[11].strip(), "left": left, "top": top,
                    "width": width, "height": height})
    return out


def group_rows(words, page_width):
    """The words grouped into their printed lines.

    The lines of a card's header are about 30 px apart at 300 dpi, so the
    rows are clustered on the words' own top edge with a tolerance that
    is wide enough to hold one line and narrow enough to keep two apart.
    """
    rows = []
    for w in sorted(words, key=lambda w: w["top"]):
        placed = False
        for row in rows:
            if abs(row["top"] - w["top"]) <= 18:
                row["words"].append(w)
                # the row's top edge is the smallest one it holds
                row["top"] = min(row["top"], w["top"])
                placed = True
                break
        if not placed:
            rows.append({"top": w["top"], "words": [w]})
    for row in rows:
        row["words"].sort(key=lambda w: w["left"])
    return [row["words"] for row in rows]


def read_cards(img):
    """The compound name and its peak list, for every card on the page.

    A card's header is a run of consecutive lines:

        11380-8   CAS [541-73-1]     FW 147.00 ...   1577.8  1160.7  868.1
        1,3-Dichlorobenzene, 98%                    1461.0  1079.9  782.4
        bp 172-173 C   n 1.5457                     1400.2   997.8  672.7

    The compound's NAME is on the second line of that run, and the peak
    list is the block of numbers on the RIGHT of the same lines.  The
    lines BELOW the header hold the spectrum and the chemical structure,
    and the OCR reads the structure's labels as words ("apap", "pond"),
    so a name is only accepted when a peak list sits on its own lines.
    """
    from PIL import Image
    width, height = Image.open(img).size
    words = words_tsv(img)
    rows = group_rows(words, width)

    # the peak numbers of every line, keyed by the line
    peaks_by_row = {}
    for idx, line in enumerate(rows):
        vals = []
        for w in line:
            if w["left"] < PEAK_X_MIN * width:
                continue
            m = NUMBER_RE.match(w["text"])
            if not m:
                continue
            if m.group(2) is not None:
                val = float("%s.%s" % (m.group(1), m.group(2)))
            else:
                # the OCR dropped the decimal point: "7824" is 782.4
                val = float(m.group(1))
                if val > 4000:
                    val = val / 10.0
            if 200 <= val <= 4000:
                vals.append(val)
        peaks_by_row[idx] = vals

    cards = []
    # the peak block of a card is a run of CONSECUTIVE lines that each
    # carry numbers on the right.  The compound's name is on one of those
    # lines, to the LEFT.  Anchoring on the peak block - not on the words
    # - is what keeps the chemical STRUCTURE's labels ("apap", "pond")
    # out of the result: they are printed below the header, with no
    # peak list beside them.
    idx = 0
    while idx < len(rows):
        if not peaks_by_row.get(idx):
            idx += 1
            continue
        # the run of consecutive peak lines
        end = idx
        while end + 1 < len(rows) and peaks_by_row.get(end + 1):
            end += 1
        peaks = []
        for j in range(idx, end + 1):
            peaks.extend(peaks_by_row[j])
        peaks = sorted(set(peaks), reverse=True)
        # the name: the card's heading is "D5682-9 CAS [106-46-7]" and
        # the compound's name is on the line BELOW it, so the name is
        # looked for on the first line of the peak block and on the one
        # after it
        name = None
        for j in (idx, idx + 1):
            if j < 0 or j >= len(rows):
                continue
            name = find_name(rows[j], width)
            if name:
                break
        if name and 3 <= len(peaks) <= 14:
            cards.append({"name": name, "ir_peaks": peaks})
        idx = end + 1
    return cards


def find_name(line, width):
    """The compound's name, if the line carries one."""
    # a line that holds the CAS number is the card's FIRST line, and the
    # compound's name is on the one below it
    if any(w["text"].upper() == "CAS" for w in line):
        return None
    for w in line:
        if w["left"] > NAME_X_MAX * width:
            continue
        if not NAME_RE.match(w["text"]):
            continue
        low = w["text"].lower()
        if low in ("copyright", "ebook", "printed", "page", "lin-vien",
                   "daimay", "elsevier", "technology", "rights",
                   "reserved", "proquest", "nicolet", "wavenumbers",
                   "wavemumre", "microns", "raman", "neat", "nujol",
                   "science", "technology", "all", "and"):
            continue
        cand = w["text"]
        # the catalogue number is on the card's FIRST line; the
        # compound's name is on the line below it
        if CATALOGUE_RE.match(cand):
            continue
        if cand.startswith("[") or cand.startswith("("):
            continue
        # the name may continue on the NEXT word of the same line
        try:
            pos = line.index(w)
        except ValueError:
            pos = 0
        for w2 in line[pos + 1:]:
            if w2["left"] > NAME_X_MAX * width:
                break
            if not NAME_RE.match(w2["text"]):
                break
            if CATALOGUE_RE.match(w2["text"]):
                break
            cand += " " + w2["text"]
        cand = re.sub(r",\s*\d+(\.\d+)?\s*%?$", "", cand).strip()
        cand = re.sub(r"\s+", " ", cand)
        # a name is at least four characters, is not a number, and has a
        # letter in it - the OCR's misread of a structure label is often
        # a number, and a real name always has letters
        if len(cand) >= 4 and not NOT_A_NAME.match(cand):
            if re.search(r"[A-Za-z]", cand):
                return cand
    return None


def main():
    out = DEFAULT_OUT
    if "--out" in sys.argv:
        out = sys.argv[sys.argv.index("--out") + 1]
    pdf = find_pdf()

    with tempfile.TemporaryDirectory() as tmpdir:
        pages = render(pdf, tmpdir)
        records = []
        for png in pages:
            for card in read_cards(png):
                records.append(card)
                print("  %-30s %2d peaks" % (card["name"][:30],
                                             len(card["ir_peaks"])))
    if not records:
        print("no cards with a printed peak list were read")
        return 1
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(records, fh, indent=1)
    print("records: %d   -> %s" % (len(records), out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
