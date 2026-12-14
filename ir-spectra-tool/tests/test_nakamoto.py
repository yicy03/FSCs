#!/usr/bin/env python3
"""Verify the organometallic group library against Nakamoto Part B (2009).

The Nakamoto library (metal carbonyl, metal hydride, pi-bonded olefin, Cp
ring, M-C and M-X) is the sixth source the knowledge base uses. Its values
must be traceable to the book's own text, the same way the Mayo values are
checked by test_against_book.py.

Part A: every numeric value stored for a Nakamoto group appears in the source
         PDF text layer.
Part B: the groups are OFF by default and appear only when asked for.
Part C: the ranges agree with the passages the book prints.

Usage: python3.12 tests/test_nakamoto.py [--pdf PATH]
"""
import argparse
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import knowledge as kb        # noqa: E402
from irana import interpret              # noqa: E402

DEFAULT_PDF = "/Users/chenyiyi/ir-spectra-books/naka.txt"
# The extracted text layer of the same source. The PDF in ~/Downloads is
# unreadable on this machine, so the text layer is the default source.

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


def org_met_groups():
    return [g for g in kb.GROUPS if g.get("organometallic")]


def load_source_text(pdf_path):
    if pdf_path.lower().endswith(".pdf"):
        import fitz
        doc = fitz.open(pdf_path)
        text = "\n".join(page.get_text() for page in doc)
    else:
        # The extracted text layer of the same source, for machines where the
        # PDF itself is not readable.
        with open(pdf_path, encoding="utf-8", errors="replace") as fh:
            text = fh.read()
    return (text.replace("\u2212", "-").replace("\u2013", "-")
                .replace("\u2014", "-"))


def verify_values(text):
    print("\nA. NAKAMOTO GROUPS vs THE SOURCE TEXT")
    print("-" * 70)
    numbers = set(re.findall(r"\d{3,5}(?:\.\d)?", text))
    missing = []
    for group in org_met_groups():
        for r in group["ranges"]:
            for value in (r["lo"], r["hi"]):
                if int(value) < 100:
                    continue
                if str(int(value)) not in numbers:
                    missing.append((group["id"], value))
    check(not missing, "every Nakamoto range endpoint appears in the source text",
          "" if not missing else "missing: %s" % missing[:8])

    # the table and section numbers the ranges cite must be there too
    for frag in ("TABLE 2.7", "TABLE 2.12", "2.7.1", "2.5.", "2.6."):
        check(frag in text, "the source contains %r" % frag)


def verify_library():
    print("\nB. THE LIBRARY IS OFF BY DEFAULT")
    print("-" * 70)
    groups = org_met_groups()
    check(len(groups) >= 6, "the organometallic library has %d groups" % len(groups))
    check(kb.ORGANOMETALLIC_DEFAULT is False,
          "the organometallic library is off by default",
          "(default_enabled=%s)" % kb.ORGANOMETALLIC_DEFAULT)

    for group in groups:
        hits = kb.lookup(1975, opts={})
        check(all(h["group"]["id"] != group["id"] for h in hits),
              "%s is not offered by default" % group["id"])

    on = {h["group"]["id"] for h in kb.lookup(1975, opts={"organometallic": True})}
    check("m_co_terminal" in on,
          "the terminal metal carbonyl appears when the library is enabled",
          "(got %s)" % sorted(on))

    # a wide organometallic window must never be the TOP reading of a band
    for wn in (1100, 1150, 700, 620):
        hits = kb.lookup(wn, opts={"organometallic": True})
        top = hits[0]["group"]["id"] if hits else None
        check(top not in {g["id"] for g in groups},
              "the organometallic group does not outrank the organic reading at %d cm^-1"
              % wn, "(top=%s)" % top)


def verify_readings():
    print("\nC. THE GROUPS READ THE WAY THE BOOK DESCRIBES")
    print("-" * 70)

    def candidate(bands, group, opts=None):
        peaks = [{"wavenumber": w, "relative": 0.7} for w in bands]
        res = interpret.assign_bands(peaks, opts=opts or {})
        found = [c for a in res for c in a["candidates"] if c["group_id"] == group]
        return found[0] if found else None

    # a terminal CO band, with a bridging partner, as Fe2(Cp)2(CO)4 shows
    hit = candidate([1975, 1801], "m_co_terminal", {"organometallic": True})
    check(hit is not None and not hit["broad"],
          "a terminal CO band at 1975 cm^-1 is read as a terminal metal carbonyl")

    hit = candidate([1975, 1801], "m_co_bridging", {"organometallic": True})
    check(hit is not None and not hit["broad"],
          "a bridging CO band at 1801 cm^-1 is read as a bridging metal carbonyl")

    # the terminal CO must not be the TOP reading of its band: the generic
    # M-H window is 550 cm^-1 wide, so it must never be reliable.
    peaks = [{"wavenumber": w, "relative": 0.7} for w in (1975, 1801)]
    res = interpret.assign_bands(peaks, opts={"organometallic": True})
    for a in res:
        reliable = [c["group_id"] for c in a["candidates"] if not c["broad"]]
        check("m_h_stretch" not in reliable,
              "the wide M-H window is never a reliable reading at %d cm^-1"
              % a["wavenumber"], "(got %s)" % reliable)

    # a Cp ring: the Table 2.12 modes
    for wn in (3061, 1110, 1410, 1005, 820):
        hit = candidate([wn], "m_cp_ring", {"organometallic": True})
        check(hit is not None, "the Cp ring mode at %d cm^-1 is offered" % wn)

    # the pi-bonded olefin C=C lies below the free-alkene 1623 cm^-1
    hit = candidate([1517], "m_olefin_pi", {"organometallic": True})
    check(hit is not None, "a coordinated olefin C=C at 1517 cm^-1 is offered")

    # and none of them is offered without the switch
    for group in ("m_co_terminal", "m_cp_ring", "m_olefin_pi", "m_c_stretch"):
        check(candidate([1975, 1517, 1100, 700], group) is None,
              "%s is NOT offered when the library is off" % group)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdf", default=DEFAULT_PDF)
    args = ap.parse_args()

    print("IRANA verification against Nakamoto Part B (2009)")
    print("source: %s" % args.pdf)
    if os.path.exists(args.pdf):
        verify_values(load_source_text(args.pdf))
    else:
        print("  SKIP  source PDF not found at %s (part A skipped)" % args.pdf)
    verify_library()
    verify_readings()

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
