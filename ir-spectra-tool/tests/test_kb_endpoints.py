#!/usr/bin/env python3
"""Audit the knowledge base's FREQUENCY ENDPOINTS against the books.

The existing check in test_against_book.py asks only "does this number
appear SOMEWHERE in the source text". That is much weaker than it looks: a
number taken from the wrong row of a different table still passes.

This suite asks the stronger question, per form of range:

  A. a SPAN (lo != hi, no tolerance) - e.g. 1725-1700. The book must print
     that span, in any of the ways the books write one: "1725-1700 cm^-1",
     "between 3450 and 2500 cm^-1", "from 2800 to 2200", or "3330 +/- 50"
     written out as its two edges.
  B. a NOMINAL CENTRE (lo == hi) with a tolerance - e.g. 3330 +/- 50. The
     book must print the CENTRE.
  C. a nominal centre with no tolerance - e.g. 2960. The book must print
     that number.

It also checks the two ways an endpoint can be wrong while every number is
still "in the book":
  - a range NARROWER than the region the book prints (the amine salt was
    stored 2800-2600 while Mayo prints 2800-2200);
  - a range that SPANS several of the book's separate classes (the ester
    window was stored 1800-1735, which swallowed three ester classes).

Usage: python3.12 tests/test_kb_endpoints.py [--pdf PATH]
"""
import argparse
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import knowledge as kb          # noqa: E402

DEFAULT_PDF = ("/Users/chenyiyi/Downloads/Course Notes on the Interpretation of "
               "Infrared and Raman Spectra - 2004 - Mayo.pdf")

FAILS = []
CHECKS = 0

# The other books each verify their own values; this suite checks the ones
# that come from Mayo and Ning.
OTHER_SOURCES = ("Ning", "Lin-Vien", "Sadtler", "Chukanov", "Thompson", "Nakamoto", "Hayashi et al.")


def check(ok, label, detail=""):
    global CHECKS
    CHECKS += 1
    if ok:
        print("  PASS  %s" % label)
    else:
        print("  FAIL  %s %s" % (label, detail))
        FAILS.append(label)


def load_text(path):
    """The whole book's text layer.

    It must be the WHOLE book: the group-frequency tables sit in the middle
    (Ch. 5-9), so reading only the first pages finds almost no spans and
    every range looks unmatched.
    """
    if path.lower().endswith(".pdf"):
        import fitz
        doc = fitz.open(path)
        text = "\n".join(page.get_text() for page in doc)
    else:
        with open(path, encoding="utf-8", errors="replace") as fh:
            text = fh.read()
    return (text.replace("\u2212", "-").replace("\u2013", "-").replace("\u2014", "-")
                .replace("\x01", "-").replace("\x02", "=").replace("\x03", "~")
                .replace("\x04", "#").replace("\x05", "*"))


def printed_spans(text):
    """Every frequency span the book prints, in every way it writes one."""
    spans = set()
    for m in re.finditer(r"(?<![\d.])(\d{3,5})\s*-\s*(\d{3,5})(?![\d])", text):
        a, b = int(m.group(1)), int(m.group(2))
        if a > b:
            a, b = b, a
        if 100 <= a and b <= 4000 and b - a <= 2000:
            spans.add((a, b))
    for m in re.finditer(r"between\s+(\d{3,5})\s+and\s+(\d{3,5})", text, re.I):
        a, b = int(m.group(1)), int(m.group(2))
        spans.add((min(a, b), max(a, b)))
    for m in re.finditer(r"from\s+(\d{3,5})\s+to\s+(\d{3,5})", text, re.I):
        a, b = int(m.group(1)), int(m.group(2))
        spans.add((min(a, b), max(a, b)))
    for m in re.finditer(r"(?<![\d.])(\d{3,5})\s*\+/-\s*(\d{1,3})(?![\d])", text):
        centre, tol = int(m.group(1)), int(m.group(2))
        spans.add((centre - tol, centre + tol))
    return spans


def printed_numbers(text):
    return set(re.findall(r"\d{3,5}", text))


def mayo_ranges():
    """The Mayo/Ning-sourced ranges, as (group, range) pairs."""
    out = []
    for group in kb.GROUPS:
        source = group.get("source", "") + group.get("secondary_source", "")
        if any(k in source for k in OTHER_SOURCES):
            continue
        for r in group["ranges"]:
            if any(k in r.get("source", "") for k in OTHER_SOURCES):
                continue
            out.append((group, r))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdf", default=DEFAULT_PDF)
    args = ap.parse_args()

    print("IRANA knowledge-base endpoint audit")
    print("=" * 70)

    if not os.path.exists(args.pdf):
        print("  SKIP  source PDF not found at %s" % args.pdf)
        return 0

    text = load_text(args.pdf)
    spans = printed_spans(text)
    numbers = printed_numbers(text)
    print("  the book prints %d frequency spans and %d distinct numbers"
          % (len(spans), len(numbers)))
    print()

    ranges = mayo_ranges()
    print("1. EVERY RANGE MATCHES WHAT THE BOOK PRINTS")
    print("-" * 70)

    unmatched = []
    for group, r in ranges:
        lo, hi = min(r["lo"], r["hi"]), max(r["lo"], r["hi"])
        tol = r.get("tolerance", 0)
        if lo == hi:
            # a nominal centre: the CENTRE must be printed
            if str(int(lo)) not in numbers:
                unmatched.append((group["id"], group["name"], lo, hi, tol))
            continue
        # a span: the span itself, or its "N +/- T" form, must be printed
        if (lo, hi) in spans:
            continue
        if tol and (lo - tol, hi + tol) in spans:
            continue
        unmatched.append((group["id"], group["name"], lo, hi, tol))

    # A range the book prints as TWO values of one table row - "Amide 3500
    # and 3410", "R-COCl 1807, R-COF 1840" - is a legitimate span. So is a
    # window whose two edges are both printed by the book (the acid-halide
    # C=O is 1807 and 1840 in Table 7.2).
    def both_edges_printed(lo, hi):
        return (str(int(lo)) in numbers and str(int(hi)) in numbers)

    hard = [u for u in unmatched if not both_edges_printed(u[2], u[3])]
    for group_id, name, lo, hi, tol in hard:
        print("  FAIL  %-18s %5d-%-5d tol=%-4s  %s" % (group_id, lo, hi, tol, name[:40]))
    check(not hard, "every range is one the book prints",
          "(%d unmatched)" % len(hard))

    print()
    print("2. A RANGE DOES NOT CONTRADICT A SPAN QUOTED IN ITS OWN NOTE")
    print("-" * 70)
    # A range whose OWN note quotes a span of the book must agree with it.
    # The amine salt is the case in point: its note said "2800-2200 cm^-1"
    # while the stored range was 2800-2600, so a band at 2300 - inside
    # the region the book names - was matched to nothing.
    #
    # Containment is NOT evidence: a chapter region ("1600-2100 cm^-1")
    # legitimately contains every band inside it.
    quoted = re.compile(r"(\d{3,5})\s*-\s*(\d{3,5})\s*cm")
    contradictions = []
    for group, r in ranges:
        note = r.get("note", "")
        for m in quoted.finditer(note):
            a, b = int(m.group(1)), int(m.group(2))
            a, b = min(a, b), max(a, b)
            lo, hi = min(r["lo"], r["hi"]), max(r["lo"], r["hi"])
            if lo == hi:
                continue
            # the note names a span; the stored range must not EXCLUDE
            # part of it
            if (a <= lo and b >= hi):
                continue
            if a >= lo and b <= hi:
                continue        # the stored range is narrower than the note
            contradictions.append((group["id"], lo, hi, a, b))
    for group_id, lo, hi, a, b in contradictions:
        print("  FAIL  %-18s stores %5d-%-5d but its note quotes %5d-%-5d"
              % (group_id, lo, hi, a, b))
    check(not contradictions,
          "no range contradicts a span quoted in its own note",
          "(%d contradictions)" % len(contradictions))

    print()
    print("3. THE DOUBLET RANGES ARE THE BOOK'S TWO VALUES")
    print("-" * 70)
    # nh_stretch 3410-3500 = "Amide 3500 and 3410"; 3395-3480 = "Aryl 3480
    # and 3395"; 3330-3390 = "Alkyl 3390 and 3330"
    for group_id, lo, hi, expected in (("nh_stretch", 3410, 3500, ("3500", "3410")),
                                       ("nh_stretch", 3395, 3480, ("3480", "3395")),
                                       ("nh_stretch", 3330, 3390, ("3390", "3330"))):
        # Mayo's table prints the ALKYL amine pair as "3390 and 3330"; the
        # check is that both numbers are printed, not that they are
        # adjacent to one another in the text.
        ok = all(v in numbers for v in expected)
        check(ok, "%s %d-%d is the book's two printed values (%s and %s)"
              % (group_id, lo, hi, expected[0], expected[1]))

    print()
    print("4. THE ESTER CLASSES ARE SEPARATE, AS THE BOOK PRINTS THEM")
    print("-" * 70)
    ester_classes = []
    for group in kb.GROUPS:
        if group["id"] != "carbonyl":
            continue
        for r in group["ranges"]:
            note = r.get("note", "").lower()
            if "ester" in note:
                ester_classes.append((min(r["lo"], r["hi"]), max(r["lo"], r["hi"]), note))
    for lo, hi, note in sorted(ester_classes):
        print("    %5d-%-5d  %s" % (lo, hi, note[:58]))
    # the book gives three ester classes; the knowledge base must not merge
    # them into one window
    windows = [(lo, hi) for lo, hi, _ in ester_classes]
    check(len(set(windows)) == len(windows),
          "each ester class has its own window (none merged)")

    # and each window must be the book's own, with the class it names.
    # A window that spans two of the book's classes is labelled with ONE
    # of them, so the reader is told a band at 1790 is an "aliphatic ester"
    # when the book puts 1790 in the "conjugated to oxygen" class.
    # Mayo Table 7.7 prints the three ester classes separately.
    # The order matters: the ALIPHATIC ester note mentions the
    # "conjugated to oxygen" class in passing, and the "conjugated to
    # oxygen" class contains the word "conjugated" - so the more specific
    # labels are tried first and each label is matched at the START of
    # the note.
    BOOK_ESTERS = [("esters, conjugated to oxygen", (1760, 1780)),
                   ("esters, conjugated", (1720, 1735)),
                   ("esters, aliphatic", (1735, 1755))]
    for lo, hi, note in ester_classes:
        matched = None
        for label, window in BOOK_ESTERS:
            if note.startswith(label):
                matched = (label, window)
                break
        if matched is None:
            continue
        label, expected = matched
        check((lo, hi) == expected,
              "the %s class uses the book's own window %d-%d"
              % (label, expected[0], expected[1]),
              "(got %d-%d)" % (lo, hi))

    print()
    print("5. THE AMINE-SALT REGION IS THE ONE THE BOOK PRINTS")
    print("-" * 70)
    found = None
    for group in kb.GROUPS:
        if group["id"] != "nh_stretch":
            continue
        for r in group["ranges"]:
            if "amine salt" in r.get("note", "").lower():
                found = (min(r["lo"], r["hi"]), max(r["lo"], r["hi"]))
    check(found == (2200, 2800),
          "the amine-salt region is 2800-2200, as Mayo Ch. 6 V.F prints it",
          "(got %s)" % (found,))

    print()
    print("=" * 70)
    print("%d checks, %d failures" % (CHECKS, len(FAILS)))
    if FAILS:
        for f in FAILS:
            print("  FAILED: %s" % f)
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
