#!/usr/bin/env python3
"""Extract the ground truth of Thompson (2018) from the book's figure captions.

Source: James M. Thompson, "Infrared Spectroscopy", Pan Stanford Publishing,
2018, Ch. 2 ("The Analysis of Infrared Spectra"). Each spectrum figure's
CAPTION names every band and what it is:

    "1-Hexyne, liquid film. (A) 3280 cm-1 (3.04 um): =C-H acetylenic
     stretching vibration. (B) 2119 cm-1 (4.72 um): C#C stretching vibration."

So the caption is a ground-truth PAIR: a wavenumber and the group a textbook
author assigned to it by eye.

WHY THIS SCRIPT EXISTS
----------------------
`tests/validate_thompson.py` is the only check that compares the tool's
answer with a textbook author's own reading. Its input used to live in the
scratch directory, which is pruned after about 24 hours - so the check
silently became "missing ... run the extractor first" and nobody could run
it any more. The extractor is kept here, next to the validator, and its
output goes to a directory that survives.

Usage:
    python3.12 tests/extract_thompson.py [--out PATH]

Output (JSON):
    {"2.1": {"bands": [{"wn": 1724, "assignment": "C=O stretching vibration"}]}}
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

PDF = os.path.expanduser("~/Downloads/Infrared Spectroscopy_26_12_11_15_36_00.pdf")
TEXT = "/Users/chenyiyi/ir-spectra-books/smith.txt"
DEFAULT_OUT = os.path.expanduser("~/ir-spectra-books/thompson_figs.json")

# A caption band.  The book prints:
#   (A) 3280 cm-1 (3.04 um): =C-H acetylenic stretching vibration.
#   (A) 2970-2850 cm-1 (3.37-3.51 um): CH2 and CH3 stretching vibrations.
#   (C) Centered near 667 cm-1 (near 15 um): acetylenic =CH wagging vibration.
#
# so the wavenumber may be a single value or a RANGE, the wavelength in
# brackets is optional, a few words may sit between the marker and the
# number ("Centered near"), and the COLON may come after the wavelength
# rather than right after "cm-1".  The assignment is therefore taken from
# the first colon after the number, not from a fixed position.
#
# The range is the SPAN the band covers, so the band's position is the
# middle of the span.
BAND_RE = re.compile(
    r"\(([A-Z])\)\s*"
    r"(?:centered\s+near\s+|near\s+|around\s+|at\s+)?"
    r"(\d{3,4})\s*(?:[\u2013\u2212\-]\s*(\d{3,4}))?"
    r"(?:\s*(?:and|,)\s*(\d{3,4})\s*(?:[\u2013\u2212\-]\s*(\d{3,4}))?)?"
    r"\s*cm[\u2212\u2013\-]\s*1"
    r"(?:\s*\(\s*[^)]{0,40}\))?"
    r"[^:]{0,40}:"
    r"\s*(.+?)(?=\s*\([A-Z]\)\s*(?:Cen|near|around|at|\d)|\Z)",
    re.S | re.I)

# a caption's assignment is the first sentence: it is the part that names
# the vibration, before the book's own commentary ("This vibration is
# always found between ...").  The sentence ends at a full stop followed
# by a space and a capital - or by the next band marker, which the book
# prints as "(C)" right after the full stop.
SENTENCE_END = re.compile(r"(?<=[a-z\)\u201d\u2019])\.(?=\s+(?:[A-Z\u201c]|\([A-Z]\)))")


def load_text():
    """The text layer of the book."""
    if os.path.exists(TEXT):
        with open(TEXT, encoding="utf-8", errors="replace") as fh:
            return fh.read()
    if not os.path.exists(PDF):
        raise SystemExit("neither %s nor %s exists" % (TEXT, PDF))
    import fitz
    doc = fitz.open(PDF)
    out = []
    for i, page in enumerate(doc):
        out.append("=== PAGE %d ===" % (i + 1))
        out.append(page.get_text())
    return "\n".join(out)


def repair(text):
    """The text layer breaks words across lines ("vibra- tion")."""
    # a hyphen at the end of a line joins two halves of one word
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)
    # and it may break the line in the middle of the word
    text = re.sub(r"(\w)-\s*\n\s*(\w)", r"\1\2", text)
    return text


def extract(text):
    """Every figure caption that carries annotated bands."""
    figs = {}
    # A caption is the text between the figure's own heading and the next
    # heading - which may be the next FIGURE or the next SECTION of the
    # body text.  Both end a caption, so both are boundaries.
    head_re = re.compile(
        r"(?:Figure\s+(\d+\.\d+)|^\d+\.\d+\s+[A-Z])", re.M)
    marks = [(m.start(), m.group(1)) for m in head_re.finditer(text)]
    for i, (pos, num) in enumerate(marks):
        if num is None:
            continue           # a section heading, not a figure
        end = marks[i + 1][0] if i + 1 < len(marks) else len(text)
        chunk = text[pos:end]
        # the caption is the part before the next page marker: the block
        # after it holds the figure's own axis labels
        cap = chunk.split("=== PAGE", 1)[0]
        bands = []
        for m in BAND_RE.finditer(cap):
            lo = int(m.group(2))
            hi = int(m.group(3)) if m.group(3) else lo
            wn = (lo + hi) // 2 if hi != lo else lo
            if not (200 <= wn <= 4000):
                continue
            asg = re.sub(r"\s+", " ", m.group(6)).strip()
            # the assignment is the first sentence: that is the part that
            # names the vibration, before the book's own commentary
            asg = SENTENCE_END.split(asg)[0].strip().rstrip(".")
            # a caption can run on into the BODY TEXT after it, and the
            # figure's own axis labels ("0.90 0.85 0.80") can follow a
            # band - neither belongs to the assignment
            asg = re.split(r"\s+\d+\.\d+\s+", asg)[0].strip()
            if len(asg) < 4 or len(asg) > 110:
                continue
            bands.append({"wn": wn, "assignment": asg})
            # a marker may name a SECOND wavenumber for the same
            # vibration ("2833 and 2755 cm-1")
            lo2 = m.group(4)
            if lo2:
                hi2 = int(m.group(5)) if m.group(5) else int(lo2)
                wn2 = (int(lo2) + hi2) // 2 if hi2 != int(lo2) else int(lo2)
                if 200 <= wn2 <= 4000 and wn2 != wn:
                    bands.append({"wn": wn2, "assignment": asg})
        if bands:
            # the same figure can be captioned twice (a caption and a
            # running reference); keep the caption with the most bands
            if num not in figs or len(bands) > len(figs[num]["bands"]):
                figs[num] = {"bands": bands}
    return figs


def main():
    out = DEFAULT_OUT
    if "--out" in sys.argv:
        out = sys.argv[sys.argv.index("--out") + 1]
    text = repair(load_text())
    figs = extract(text)
    if not figs:
        print("no figure captions with bands were found - the book's text "
              "layer may have changed")
        return 1
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(figs, fh, indent=1, sort_keys=True)
    nb = sum(len(f["bands"]) for f in figs.values())
    print("figures: %d   bands: %d   -> %s" % (len(figs), nb, out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
