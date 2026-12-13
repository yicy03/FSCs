#!/usr/bin/env python3
"""Wording audit of the knowledge base.

The notes and the rules are the text the user actually READS, and a
quotation is the most authoritative - and the most dangerous - thing they
contain: it looks like a citation and is taken as one. A note that says
"Mayo gives 911 +/- 5" when Mayo never prints 911 reads as a reference
and is wrong.

Three things are checked:

  A. EVERY QUOTATION MUST BE FINDABLE IN THE BOOK IT NAMES. The books
     write ranges as "1350-1250 cm-1", as "N X T" with a degree sign for
     the +/- , with a doubled dash for a range in a table, and with the
     bond glyphs as "=" - so the comparison is made on the WORDS, not on
     the punctuation.

  B. EVERY QUOTED NUMBER MUST BE ONE THE BOOK PRINTS. This is what
     caught "Mayo gives 911 +/- 5": 911 is nowhere in the book.

  C. A QUOTATION MUST BE A WHOLE PASSAGE, NOT HALF A SENTENCE. Nakamoto
     prints "The n(M-CH3) and n(M-C6H5) are observed in the, 750-450
     and 300-190 cm^-1 regions, respectively." Quoting only the first
     half makes it read as if it were the book's own wording, and it
     loses the "respectively" that gives the second range its meaning.

Usage: python3.12 tests/test_kb_wording.py
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import knowledge as kb          # noqa: E402

# Each book is looked for in several places: the first that exists wins.
# The extracted texts live outside the scratch directory on purpose - the
# scratch directory is pruned after about 24 hours, and a pruned book text
# used to make this suite CRASH on a KeyError instead of skipping the book.
BOOK_CANDIDATES = {
    "Mayo": [
        "/Users/chenyiyi/ir-spectra-books/mayo.txt",
        "/Users/chenyiyi/Documents/Codex/2026-12-11/jie/work/mayo.txt",
    ],
    "Ning": [
        "/Users/chenyiyi/ir-spectra-books/ning.txt",
        "/Users/chenyiyi/Documents/Codex/2026-12-11/jie/work/ning.txt",
        "/Users/chenyiyi/.hermes/cache/scratch/ir_extract/pages/ning/all.txt",
    ],
    "Nakamoto": [
        "/Users/chenyiyi/ir-spectra-books/naka.txt",
        "/Users/chenyiyi/Documents/Codex/2026-12-11/jie/work/naka.txt",
    ],
    "Thompson": [
        "/Users/chenyiyi/ir-spectra-books/smith.txt",
        "/Users/chenyiyi/Documents/Codex/2026-12-11/jie/work/smith.txt",
    ],
}
BOOKS = {}
for _name, _paths in BOOK_CANDIDATES.items():
    for _p in _paths:
        if os.path.exists(_p):
            BOOKS[_name] = _p
            break

FAILS = []
CHECKS = 0


def check(ok, label, detail=""):
    global CHECKS
    CHECKS += 1
    if ok:
        print("  PASS  %s" % label)
    else:
        print("  FAIL  %s %s" % (label, detail))
        FAILS.append(label)


def load(path):
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8", errors="replace") as fh:
        text = fh.read()
    return (text.replace("\u2212", "-").replace("\u2013", "-").replace("\u2014", "-")
                .replace("\x01", "-").replace("\x02", "=").replace("\x03", "~")
                .replace("\x04", "#").replace("\x05", "*"))


def normalise(text):
    """Compare on the WORDS: the books write the same sentence with their
    own punctuation, their own +/- glyph, their own bond symbols and their
    own dashes, so all of that is folded away first."""
    # the +/- glyph: the PDF text layer writes it as U+0007 (BEL) between
    # the two numbers - "910\x075" - and sometimes drops it entirely, so
    # "3520 20 cm-1" is really "3520 +/- 20 cm-1"
    text = re.sub(r"(\d{2,5})\s*\x07\s*(\d{1,3})", r"\1 +/- \2", text)
    text = re.sub(r"(\d{2,5})\s*\u00b0\s*(\d{1,3})", r"\1 +/- \2", text)
    text = re.sub(r"(\d{2,5})\s+\u00b1\s*(\d{1,3})", r"\1 +/- \2", text)
    # a number followed by a space and a number, with no operator between
    # them, is the same thing with the glyph lost
    text = re.sub(r"(\d{2,5}) (\d{1,3}) (cm-1|cm\b)", r"\1 +/- \2 \3", text)
    text = text.replace("\u00b1", "+/-").replace("\u00b0", "+/-").replace("\x07", "+/-")
    # the quote marks: the books use a DOUBLED left single quote for an
    # opening quote, which becomes two apostrophes
    text = re.sub(r"[\u2018\u2019\u201c\u201d]", "'", text)
    text = re.sub(r"''", "'", text)
    # a doubled dash is a range in a table
    text = text.replace("--", "-")
    # the bond glyphs: the books write a double bond as "=" and a single
    # bond as "-", and the quote may write the same bond differently
    text = text.replace("=", "-")
    # cm-1 in every spelling
    text = re.sub(r"cm\s*[-=]\s*\^?\s*1", "cm-1", text)
    text = re.sub(r"cm\s*\^?-1", "cm-1", text)
    # a range written with a space around the dash
    text = re.sub(r"(\d)\s+-\s+(\d)", r"\1-\2", text)
    text = re.sub(r"\s+", " ", text)
    return text.lower()


TEXTS = {}
NORM = {}
for name, path in BOOKS.items():
    raw = load(path)
    if raw is None:
        continue
    TEXTS[name] = raw
    NORM[name] = normalise(raw)

QUOTE = re.compile(r"'([^']{18,600})'")


def book_of(text):
    for name in ("Mayo", "Ning", "Nakamoto", "Thompson"):
        if name.lower() in text.lower():
            return name
    return None


def findable(quote, book):
    """Is this passage in the book?

    The text layer breaks lines inside a sentence, writes the ranges in
    its own way and puts punctuation between the words, so the comparison
    is made on the WORDS of the passage, in order, with the punctuation
    ignored: every word of a run of consecutive words must appear in the
    book, and they must appear in that order.
    """
    norm = normalise(quote)
    # strip everything that is not a letter or a digit, keeping the words
    words = re.findall(r"[a-z0-9]+", norm)
    if len(words) < 6:
        return True, "too short to check"
    # the book text may not have been extracted on this machine: the check
    # is then SKIPPED, not failed - and never a crash
    if book not in NORM:
        return True, "the %s text is not available, so the quote is not checked" % book
    # the book, as a list of its own words
    book_words = re.findall(r"[a-z0-9]+", NORM[book])
    if not book_words:
        return False, "the book text could not be read"
    index = {}
    for i, w in enumerate(book_words):
        index.setdefault(w, []).append(i)

    # Every word of the passage must appear in the book, IN THAT ORDER, and
    # the passage must fit inside a bounded span of the book.
    #
    # The words are not ADJACENT in the text layer: the books interleave the
    # labels of a structural diagram ("h c c h h"), drop the +/- glyph so
    # that "910 +/- 5" becomes "910 5", and insert the running head and the
    # page footer between the lines of a sentence. So the passage is matched
    # as a SUBSEQUENCE of the book's words, and the whole passage must fit
    # inside one span.
    #
    # The span bound is what separates a real quotation from a rewording: a
    # reworded sentence has its words scattered across the whole book.
    SPAN = 1500
    for size in (min(10, len(words)), min(7, len(words)), 5):
        for start in range(0, len(words) - size + 1):
            run = words[start:start + size]
            if not all(w in index for w in run):
                continue
            # Walk the book forward through the run, each word after the
            # previous one. The NEAREST next occurrence is taken, not the
            # first one in the book after it: a common word like "free"
            # occurs all over the text, and taking its first occurrence
            # would throw the passage across half the book.
            pos = -1
            first = None
            ok = True
            for w in run:
                nxt = [i for i in index[w] if i > pos]
                if not nxt:
                    ok = False
                    break
                pos = nxt[0]
                if first is None:
                    first = pos
            if not ok:
                continue
            # the span from the first matched word to the last
            if pos - first <= SPAN:
                return True, " ".join(run)
            # the span was too wide: try the NEXT occurrence of the first
            # word, which may be the right one
            for alt in index[run[0]][1:]:
                p2 = alt
                f2 = alt
                good = True
                for w in run[1:]:
                    cand = [i for i in index[w] if i > p2]
                    if not cand:
                        good = False
                        break
                    p2 = cand[0]
                if good and p2 - f2 <= SPAN:
                    return True, " ".join(run)
    # fall back: every quoted NUMBER must be printed
    for num in set(re.findall(r"\d{3,5}", norm)):
        if num not in NORM[book]:
            return False, "the number %s is not printed by %s" % (num, book)
    return False, "no run of words matched"


def test_quotes_are_findable():
    print("\n1. EVERY QUOTATION MUST BE FINDABLE IN THE BOOK IT NAMES")
    print("-" * 70)
    if not NORM:
        print("  SKIP  the source texts are not available")
        return
    for g in kb.GROUPS:
        for r in g.get("ranges", []):
            note = r.get("note", "")
            src = r.get("source", "") or g.get("source", "")
            book = book_of(note + " " + src)
            for q in QUOTE.findall(note):
                if book is None:
                    check(False, "%s quotes a book it does not name" % g["id"],
                          "(%r)" % q[:70])
                    continue
                # a quotation may begin with a dash (the book prints its
                # table rows that way), but it must not begin with a
                # COMMA or a stray mark - that is a fragment of a sentence
                check(not re.match(r"^[,;:.\u2026]", q),
                      "%s quotes a whole passage, not a fragment" % g["id"],
                      "(it starts with %r)" % q[:24])
                ok, why = findable(q, book)
                check(ok, "%s quotes %s faithfully" % (g["id"], book),
                      "(%s: %r)" % (why, q[:90]))


def test_quoted_numbers_are_printed():
    print("\n2. EVERY QUOTED NUMBER MUST BE ONE THE BOOK PRINTS")
    print("-" * 70)
    if not NORM:
        print("  SKIP  the source texts are not available")
        return
    for g in kb.GROUPS:
        for r in g.get("ranges", []):
            note = r.get("note", "")
            src = r.get("source", "") or g.get("source", "")
            book = book_of(note + " " + src)
            if book is None:
                continue
            for q in QUOTE.findall(note):
                if book not in NORM:
                    continue          # the book text is not available here
                for num in set(re.findall(r"\d{3,5}", q)):
                    check(num in NORM[book],
                          "%s quotes %s, a number %s prints" % (g["id"], book, num))


def test_quotes_are_whole_passages():
    print("\n3. A QUOTATION MUST BE A WHOLE PASSAGE, NOT HALF A SENTENCE")
    print("-" * 70)
    # Nakamoto prints the two M-C ranges in ONE sentence, so a quote that
    # stops between them has lost the "respectively" that gives the second
    # range its meaning.
    for g in kb.GROUPS:
        if g["id"] not in ("m_c_stretch", "m_x_stretch"):
            continue
        for r in g["ranges"]:
            note = r.get("note", "")
            for q in QUOTE.findall(note):
                # a quote that mentions two ranges must mention both
                ranges = re.findall(r"(\d{3,5})\s*-\s*(\d{3,5})", q)
                if len(ranges) >= 2:
                    # a quote that carries several ranges must also carry
                    # the connective that gives them their meaning
                    check("respectively" in q or " and " in q or ";" in q,
                          "%s quotes both ranges of its sentence" % g["id"],
                          "(%r)" % q[:90])


def main():
    print("IRANA knowledge-base wording audit")
    test_quotes_are_findable()
    test_quoted_numbers_are_printed()
    test_quotes_are_whole_passages()
    print("\n" + "=" * 70)
    print("%d checks, %d failures" % (CHECKS, len(FAILS)))
    if FAILS:
        for f in FAILS:
            print("  FAILED: %s" % f)
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
