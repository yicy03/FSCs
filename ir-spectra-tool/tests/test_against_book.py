#!/usr/bin/env python3
"""Verify the knowledge base against the source book, and replay the book's answers.

Part A: every numeric value stored in data/group_frequencies.json must appear in
         the source PDF text layer.
Part B: the interpreter must reproduce the assignments the book gives for its
         own worked answers (Ch. 15).

Usage:
  python3.12 tests/test_against_book.py [--pdf PATH]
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

DEFAULT_PDF = "/Users/chenyiyi/ir-spectra-books/mayo.txt"
# The extracted text layer of the same book. The PDF in ~/Downloads is
# unreadable on this machine (macOS protects the Downloads folder), so the
# text layer is the default source; pass --pdf to use a PDF instead.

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


# ---------------------------------------------------------------- part A
def load_source_text(pdf_path):
    if pdf_path.lower().endswith(".pdf"):
        import fitz
        doc = fitz.open(pdf_path)
        chunks = []
        for page in doc:
            chunks.append(page.get_text())
        text = "\n".join(chunks)
    else:
        # The extracted text layer of the same book, for machines where the
        # PDF itself is not readable.
        with open(pdf_path, encoding="utf-8", errors="replace") as fh:
            text = fh.read()
    # normalise the bond glyphs and dashes the way the tables use them
    text = (text.replace("\x01", "-").replace("\x02", "=").replace("\x03", "~")
                .replace("\x04", "#").replace("\x05", "*")
                .replace("\u2013", "-").replace("\u2014", "-").replace("\u2212", "-"))
    return text


def numbers_in_text(text):
    """All numeric tokens in the source, as strings."""
    return set(re.findall(r"\d{3,5}(?:\.\d)?", text))


def verify_values(text):
    print("\nA. KNOWLEDGE BASE vs SOURCE TEXT")
    print("-" * 70)
    src_nums = numbers_in_text(text)

    missing = []
    for g in kb.GROUPS:
        # Only groups whose source is the Mayo book are checked against it.
        # Groups distilled from another source carry their own source string
        # and are verified by that source's own suite.
        if any(k in g.get("source", "") + g.get("secondary_source", "")
               for k in ("Ning", "Lin-Vien", "Sadtler", "Chukanov", "Thompson",
                         "Nakamoto")):
            continue
        for r in g["ranges"]:
            # a range may itself come from another book
            if any(k in r.get("source", "")
                   for k in ("Ning", "Lin-Vien", "Sadtler", "Chukanov", "Thompson",
                             "Nakamoto", "Hayashi et al.")):
                continue
            for val in (r["lo"], r["hi"]):
                if int(val) < 100:
                    continue
                if str(int(val)) not in src_nums:
                    missing.append((g["name"], val))
    check(not missing, "all group range endpoints appear in the source text",
          "" if not missing else "missing: %s" % missing[:8])

    # Nominal band centres (single-value ranges) must appear in the source.
    # Ranges given as a window (lo != hi) are printed as a span, not a centre,
    # and bands carrying an explicit tolerance are quoted in the book with an
    # uncertainty (e.g. "3450 +/- 60"), so their centre need not be printed.
    missing_tol = []
    for g in kb.GROUPS:
        for r in g["ranges"]:
            if r.get("tolerance") or r["lo"] != r["hi"]:
                continue
            v = int(r["lo"])
            if v >= 100 and str(v) not in src_nums:
                missing_tol.append((g["name"], v))
    check(not missing_tol, "single-value band centres appear in the source text",
          "" if not missing_tol else "missing: %s" % missing_tol[:8])

    # tables
    t71 = kb.table("table_7_1_carbonyl_vs_ring_size")
    vals = [v for row in t71["rows"] for v in row["values"].values()]
    check(all(str(v) in src_nums for v in vals),
          "Table 7.1 carbonyl-vs-ring-size values appear in the source",
          "" if all(str(v) in src_nums for v in vals)
          else "missing: %s" % [v for v in vals if str(v) not in src_nums])

    t24 = kb.table("table_2_4_methyl_bend_electronegativity")
    v24 = [r["wn"] for r in t24["rows"]]
    check(all(str(v) in src_nums for v in v24),
          "Table 2.4 methyl-bend values appear in the source",
          "" if all(str(v) in src_nums for v in v24)
          else "missing: %s" % [v for v in v24 if str(v) not in src_nums])

    t21 = kb.table("table_2_1_alkane_normal_modes")
    v21 = [r["wn"] for r in t21["rows"]]
    check(all(str(v) in src_nums for v in v21),
          "Table 2.1 alkane normal-mode values appear in the source",
          "" if all(str(v) in src_nums for v in v21)
          else "missing: %s" % [v for v in v21 if str(v) not in src_nums])

    # key prose claims
    claims = [
        ("the 3000 cm^-1 dividing rule", "3000 cm"),
        ("acetone reference 1715", "1715"),
        ("C=C conjugation lowers 20-30", "20-30 cm"),
        ("ester 20-40 cm^-1 above ketones", "20-40 cm"),
        ("amide I about 65 lower than 1715", "65 cm"),
        ("out-of-plane bend region 1000-650", "1000-650"),
        ("sum tone region 2000-1650", "2000-1650"),
        ("amine salt region 2800-2200", "2800-2200"),
        ("nitro antisym 1601-1531", "1601"),
        ("carboxylate 1580 and 1360", "1580"),
        ("secondary amide 1550", "1550"),
        ("aldehyde C-H 2851/2750", "2750"),
    ]
    for label, frag in claims:
        check(frag in text, "prose claim present in source: %s" % label,
              "" if frag in text else "(fragment %r not found)" % frag)

    # the printed Table 12.1 must have 16 partial structural units in total
    comp = kb.KB["ir_raman_complementarity"]
    psu_names = (comp["weak_ir_strong_raman"] + comp["strong_ir_weak_raman"]
                 + comp["strong_in_both"])
    check(len(psu_names) == 16, "printed Table 12.1 lists 16 partial structural units",
          "(found %d)" % len(psu_names))

    # the table's own rows must agree with the summary lists
    t121 = kb.table("table_12_1_ir_versus_raman")
    flat = []
    for row in t121["rows"]:
        flat += [row["c1"], row["c2"], row["c3"]]
    flat = [f for f in flat if f]
    check(sorted(flat) == sorted(psu_names),
          "Table 12.1 rows agree with the complementarity lists",
          "" if sorted(flat) == sorted(psu_names)
          else "row-only: %s" % sorted(set(flat) - set(psu_names)))

    # bond orders in the printed table must match the PDF glyph runs
    for frag in ("C#C stretch", "C#N stretch", "C=C stretch", "N=N stretch",
                 "C=O stretch", "C=S stretch", "NO2 stretch"):
        check(frag in psu_names, "Table 12.1 entry present with correct bond order: %s" % frag)


# ---------------------------------------------------------------- part B
# The book's worked answers, Chapter 15. Each entry is a set of IR band
# positions with the group the book assigns to them.
BOOK_ANSWERS = [
    {
        "id": "Ch15 Ex.1 Curve 9C (1-hexene)",
        "bands": [3084, 3000, 1825, 1647, 1463, 1443, 1385, 994, 910],
        "expect": ["ch_sp2", "cc_stretch", "oop_vinyl_terminal", "oop_vinyl_trans",
                   "ch3_deform"],
    },
    {
        "id": "Ch15 Ex.1 Curve 8B (trans-substituted olefin)",
        "bands": [3030, 1665, 1460, 1440, 1380, 968],
        "expect": ["ch_sp2", "cc_stretch", "oop_trans", "ch3_deform"],
    },
    {
        "id": "Ch15 Ex.1 Curve 9B (vinylidene, 890 band)",
        "bands": [3080, 3000, 1782, 1650, 890],
        "expect": ["ch_sp2", "cc_stretch", "oop_vinylidene"],
    },
    {
        "id": "Ch15 Ex.2 Curve 6-C (vinyl + monosubstituted arene)",
        "bands": [3084, 3020, 1633, 1508, 1452, 1002, 992, 910, 780, 698],
        "expect": ["ch_sp2", "cc_stretch", "arom_ring", "oop_vinyl_terminal",
                   "oop_vinyl_trans", "arom_pucker"],
    },
    {
        "id": "Ch15 Ex.2 Curve 18-B (monosubstituted arene)",
        "bands": [3025, 1678, 1493, 1455, 1378, 998, 770, 698],
        "expect": ["ch_sp2", "arom_ring", "ch3_deform", "arom_pucker"],
    },
    {
        "id": "Ch15 Ex.3 Curve 16-A (C6H10 hydrocarbon)",
        "bands": [3080, 3020, 1822, 1633, 1508, 1452, 1002, 992, 910, 780, 698],
        "expect": ["ch_sp2", "cc_stretch", "arom_ring", "oop_vinyl_terminal"],
    },
    {
        "id": "Ch15 Ex.4 Curve 14-B (polymer, (CH2)n rock)",
        "bands": [2920, 2850, 1475, 1372, 730, 720],
        "expect": ["ch_sp3", "ch3_deform", "ch2_rock"],
    },
    {
        "id": "Ch15 Ex.8 Curve 3-B (halo compound, no aromatics)",
        "bands": [2960, 2870, 1460, 1380, 700],
        "expect": ["ch_sp3", "ch3_deform"],
    },
    {
        "id": "Ch15 Ex.12 Curve 1-A (hydrogen bonded, primary amine)",
        "bands": [3350, 1620, 1460, 1375],
        "expect": ["oh_stretch", "nh2_scissor", "ch3_deform"],
    },
    {
        "id": "Ch15 Ex.14 Curve 6-B (chloro compound)",
        "bands": [3140, 3084, 2960, 2870, 1460, 1380],
        "expect": ["ch_sp2", "ch_sp3", "ch3_deform"],
    },
    {
        "id": "Ch15 Ex.16 Curve 21-A (ester)",
        "bands": [2970, 2870, 1730, 1242, 1044],
        "expect": ["ch_sp3", "carbonyl", "ester_co"],
    },
    {
        "id": "Ch15 Ex.17 Curve 7-A (secondary amide)",
        "bands": [3320, 1650, 1550, 1450, 1375],
        "expect": ["nh_stretch", "amide_I", "amide_II"],
    },
    {
        "id": "Ch15 Ex.15 Curve 18-A (nitro aromatic)",
        "bands": [3100, 2940, 2870, 1600, 1515, 1300, 840],
        "expect": ["ch_sp2", "ch_sp3", "arom_ring", "nitro_asym", "nitro_sym"],
    },
]


def _fake_peaks(bands):
    """Synthetic peaks of uniform moderate strength for the given band positions."""
    return [{"wavenumber": float(b), "intensity": 0.6, "relative": 0.55, "index": i}
            for i, b in enumerate(bands)]


def _peaks_with(bands):
    """Synthetic peaks where `bands` is a list of (wavenumber, relative height)."""
    return [{"wavenumber": float(b), "intensity": h, "relative": h, "index": i}
            for i, (b, h) in enumerate(bands)]


def _topics(findings):
    return [f["topic"] for f in findings]


def verify_book_answers():
    print("\nB. INTERPRETER vs THE BOOK'S OWN ANSWERS")
    print("-" * 70)
    for case in BOOK_ANSWERS:
        peaks = _fake_peaks(case["bands"])
        assignments = interpret.assign_bands(peaks)
        found = set()
        for a in assignments:
            for c in a["candidates"]:
                found.add(c["group_id"])
        missing = [e for e in case["expect"] if e not in found]
        check(not missing, "%s" % case["id"],
              "" if not missing else "expected but not assigned: %s" % missing)

    # structural conclusions
    print("\n  Structural inference checks:")
    cases = [
        ("vinyl group detected from 910+990",
         [3084, 1647, 994, 910], "alkene substitution"),
        ("secondary amide contour",
         [3320, 1650, 1550], "secondary amide"),
        ("aliphatic ester from C=O 1740 + C-O 1240",
         [2970, 2870, 1740, 1240], "carbonyl type"),
        ("monosubstituted arene from 770 + 698",
         [3025, 1600, 1500, 770, 698], "aromatic substitution"),
    ]
    for label, bands, topic in cases:
        peaks = _fake_peaks(bands)
        res = interpret.infer_structure(peaks)
        topics = _topics(res)
        check(topic in topics, label,
              "" if topic in topics else "topics found: %s" % topics)

    # the nitro group needs BOTH NO2 stretches strong (Ch. 9 III.B), so it is
    # tested with realistic relative heights rather than uniform ones
    nitro = _peaks_with([(3100, 0.2), (1600, 0.65), (1515, 0.95), (1300, 0.9), (840, 0.6)])
    res = interpret.infer_structure(nitro)
    check("nitrogen oxygen" in _topics(res),
          "a strong NO2 pair is reported as a nitro group",
          "(topics: %s)" % _topics(res))

    # ... and a single strong band in that window must NOT be a nitro group
    only_one = _peaks_with([(1600, 0.65), (1575, 0.9), (1378, 0.5)])
    res = interpret.infer_structure(only_one)
    check("nitrogen oxygen" not in _topics(res),
          "a lone strong band near 1575 is not reported as a nitro group",
          "(topics: %s)" % _topics(res))

    # negative cases: a lone band must not "confirm" a group
    print("\n  Negative checks (a lone band must not confirm a group):")
    negatives = [
        ("a lone 1650 band does not prove a secondary amide",
         [1650], "secondary amide"),
        ("a lone 1550 band does not prove a carboxylate",
         [1550], "carbonyl type"),
        ("a lone 1647 band does not prove a primary amine",
         [1647], "amine type"),
    ]
    for label, bands, topic in negatives:
        peaks = _fake_peaks(bands)
        res = interpret.infer_structure(peaks)
        topics = _topics(res)
        if topic == "carbonyl type":
            # the carboxylate rule needs a second band near 1360
            bad = any("carboxylate" in f["conclusion"] for f in res)
        else:
            bad = topic in topics
        check(not bad, label, "" if not bad else "topics found: %s" % topics)

    # the vinyl overtone must not be reported as a carbonyl
    print("\n  Overtone handling:")
    peaks = _peaks_with([(3084, .55), (1647, .55), (1825, .2), (994, .55), (910, .8)])
    res = interpret.infer_structure(peaks)
    texts = " ".join(f["conclusion"] for f in res)
    check("overtone" in texts, "the 1825 band is reported as the vinyl overtone, not a carbonyl")
    check("acid halide" not in texts, "a lone 1825 band is not reported as an acid halide")

    # a confirmed amide must not also be called an alkene, a nitro or a carboxylate
    print("\n  Cross-exclusion checks:")
    amide = _fake_peaks([3300, 1650, 1570, 1450, 1375])
    res = interpret.infer_structure(amide)
    texts = " ".join(f["conclusion"] for f in res)
    check("C=C present" not in texts,
          "an amide I band is not also reported as a C=C")
    check("nitro" not in texts.lower(),
          "an amide II band is not also reported as a nitro group")
    check("carboxylate" not in texts.lower(),
          "an amide II band is not also reported as a carboxylate ion")

    # the aromatic decision procedure must give ONE pattern
    styrene = _fake_peaks([3070, 2970, 1630, 1600, 1495, 1445, 1378, 995, 895, 765, 705])
    res = interpret.infer_structure(styrene)
    arom = [f for f in res if f["topic"] == "aromatic substitution"]
    check(len(arom) == 1, "exactly one aromatic substitution pattern is reported",
          "(got %d: %s)" % (len(arom), [f["conclusion"][:40] for f in arom]))
    if arom:
        check("monosubstituted" in arom[0]["conclusion"],
              "alpha-methylstyrene is identified as monosubstituted benzene",
              "(got %s)" % arom[0]["conclusion"][:60])

    # ---- features added after the Ning cross-check ----
    print("\n  Region walkthrough:")
    pk = _fake_peaks([3300, 1650, 1570, 1465, 1375, 1270])
    assigns = interpret.assign_bands(pk)
    walk = interpret.region_walkthrough(pk, assigns)
    check(len(walk) == 6, "six regions are walked", "(got %d)" % len(walk))
    check(walk[0]["region"].startswith("4000"), "the walk starts at the high wavenumber edge",
          "(got %s)" % walk[0]["region"])
    filled = [w for w in walk if w["bands"]]
    check(len(filled) >= 3, "bands are placed into the regions",
          "(only %d regions have bands)" % len(filled))
    if walk:
        check(walk[0]["bands"][0]["wavenumber"] == 3300.0,
              "the 3300 cm^-1 band lands in the 4000-2500 region",
              "(got %s)" % (walk[0]["bands"][0]["wavenumber"] if walk[0]["bands"] else None))

    print("\n  Band shape measurement:")
    import numpy as np
    xs = np.arange(4000, 399, -1.0)
    ys = 0.02 + 0.9 / (1 + ((xs - 3300) / 3.0) ** 2) + 0.9 / (1 + ((xs - 3400) / 40.0) ** 2)
    sharp = interpret.measure_shape(xs, ys, 3300)
    blunt = interpret.measure_shape(xs, ys, 3400)
    check(sharp["shape"] == "sharp", "a narrow band is measured as sharp", "(got %s)" % sharp)
    check(blunt["shape"] in ("blunt", "broad"),
          "a wide band is measured as blunt or broad", "(got %s)" % blunt)
    check(sharp["width"] > 0 and blunt["width"] > 0,
          "FWHM is positive on a descending wavenumber axis",
          "(sharp %s, blunt %s)" % (sharp["width"], blunt["width"]))

    print("\n  Cross-exclusion with the olefin out-of-plane bend:")
    # a C=C at 1647 with an out-of-plane bend must NOT be called an amide
    olefin = _fake_peaks([3084, 1647, 994, 910])
    res = interpret.infer_structure(olefin)
    texts = " ".join(f["conclusion"] for f in res)
    check("amide" not in texts.lower(),
          "an alkene with out-of-plane bends is not called an amide")
    # a lone 1649 band with no olefin bend IS an amide carbonyl (Ning Ex. 5.1)
    amide_like = _peaks_with([(2924, 0.95), (2853, 0.95), (1649, 0.9), (1372, 0.2)])
    res = interpret.infer_structure(amide_like)
    texts = " ".join(f["conclusion"] for f in res)
    check("amide" in texts.lower(),
          "a strong 1649 band with no olefin bend is called an amide",
          "(conclusions: %s)" % texts[:120])

    print("\n  Methyl branching:")
    # a split 1385/1365 doublet means a branched alkyl group
    branched = _peaks_with([(2960, 0.6), (1385, 0.5), (1365, 0.45)])
    res = interpret.infer_structure(branched)
    texts = " ".join(f["conclusion"] for f in res)
    check("isopropyl" in texts.lower() or "gem-dimethyl" in texts.lower()
          or "tert-butyl" in texts.lower(),
          "a split methyl umbrella doublet indicates a branched alkyl group",
          "(conclusions: %s)" % texts[:140])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdf", default=DEFAULT_PDF)
    args = ap.parse_args()

    print("IRANA verification against the source book")
    print("source: %s" % args.pdf)
    if os.path.exists(args.pdf):
        text = load_source_text(args.pdf)
        verify_values(text)
    else:
        print("  SKIP  source PDF not found at %s (part A skipped)" % args.pdf)
    verify_book_answers()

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
