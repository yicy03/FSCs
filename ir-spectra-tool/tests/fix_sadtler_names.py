#!/usr/bin/env python3
"""Repair the few Sadtler card names the OCR read badly.

The card's heading is sometimes read as a line of the header - a
supplier's address, the catalogue line - so the "compound" of a handful
of the 85 cards is not the compound's name.  The INDEX name comes from
the book's own text layer, so it is used instead.

This runs on the extracted file, so a re-run of the OCR extractor is not
needed (it takes ten minutes).

Usage: python3.12 tests/fix_sadtler_names.py
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.expanduser("~/ir-spectra-books/sadtler_matched.json")

# a card name that is one of these is not a compound's name
JUNK = ("Source", "Willoughby", "Rochester", "Mol.", "M.P.", "Inc.",
        "Chem Service", "Tokyo", "Kasei", "Aldrich")


def main():
    if not os.path.exists(DATA):
        print("missing %s" % DATA)
        return 2
    with open(DATA, encoding="utf-8") as fh:
        cards = json.load(fh)
    fixed = 0
    for card in cards:
        name = card.get("compound") or ""
        if (not name or name.startswith(("0", "_")) or
                any(w in name for w in JUNK)):
            better = card.get("index_compound") or ""
            if better:
                card["compound"] = better
                fixed += 1
    with open(DATA, "w", encoding="utf-8") as fh:
        json.dump(cards, fh, indent=1)
    print("cards: %d   names repaired: %d" % (len(cards), fixed))
    return 0


if __name__ == "__main__":
    sys.exit(main())
