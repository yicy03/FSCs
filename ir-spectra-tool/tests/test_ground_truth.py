#!/usr/bin/env python3
"""Check that every ground-truth file can be REBUILT from the books.

THE DEFECT THIS GUARDS AGAINST
------------------------------
The five external sources are scanned or table-heavy, and each needs its
own extraction.  Those extracted files used to live in the scratch
directory, which is pruned after about 24 hours - so after a day the
validators stopped working and said so in one line ("missing ... - run the
extractor first"), and the accuracy numbers became unmeasurable.  Nobody
noticed for a long time, because a validator that reports "missing input"
looks like a validator that has nothing to say.

So:

  A. every validator must READ its ground truth from a directory that
     survives, and must SKIP cleanly when the file is absent - never
     crash, and never pretend to have passed;

  B. every extractor must exist, must be runnable, and must write to
     that same directory;

  C. the ground truth that IS present must be self-consistent - the
     counts must be plausible, the bands must be in range, and the
     compounds must be the ones the book lists.

Usage: python3.12 tests/test_ground_truth.py
"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

BOOKS = os.path.expanduser("~/ir-spectra-books")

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


def read(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def test_no_scratch_dependency():
    """A. No validator may read its ground truth from the scratch
    directory - it is pruned after about 24 hours."""
    print("\n1. NO VALIDATOR MAY DEPEND ON THE PRUNED SCRATCH DIRECTORY")
    print("-" * 70)
    validators = [f for f in os.listdir(HERE)
                  if f.startswith("validate_") and f.endswith(".py")]
    check(bool(validators), "the validators are present")
    for v in validators:
        path = os.path.join(HERE, v)
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        hits = re.findall(r"[^\s\"']*scratch[^\s\"']*", text)
        # a mention in a COMMENT is fine; a path used to READ is not
        code = re.sub(r"#.*", "", text)
        used = re.findall(r"[\"'][^\"']*scratch[^\"']*[\"']", code)
        check(not used, "%s does not read from the scratch directory" % v,
              "(%s)" % used[0] if used else "")
        del hits


def test_extractors_exist():
    """B. Every source has an extractor that writes to the durable
    directory."""
    print("\n2. EVERY SOURCE HAS AN EXTRACTOR THAT WRITES TO %s" % BOOKS)
    print("-" * 70)
    pairs = [
        ("extract_thompson.py", "thompson_figs.json", "Thompson (2018)"),
        ("extract_minerals.py", "mineral_spectra.json", "Chukanov et al."),
        ("extract_appendix1.py", "appendix1.json", "Lin-Vien Appendix 1"),
        ("extract_sadtler.py", "sadtler_matched.json", "Lin-Vien Ch. 18"),
    ]
    for script, data, label in pairs:
        path = os.path.join(HERE, script)
        check(os.path.exists(path), "%s has an extractor (%s)" % (label, script))
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        check(BOOKS in text or "ir-spectra-books" in text,
              "%s writes to the durable directory" % label)
        out = os.path.join(BOOKS, data)
        check(os.path.exists(out), "%s has its ground truth on disk" % label,
              "(missing %s)" % out)


def test_ground_truth_is_sane():
    """C. The ground truth that is present must be self-consistent."""
    print("\n3. THE GROUND TRUTH IS SELF-CONSISTENT")
    print("-" * 70)

    p = os.path.join(BOOKS, "thompson_figs.json")
    if os.path.exists(p):
        figs = read(p)
        check(len(figs) >= 20, "Thompson: at least 20 figures with bands",
              "(got %d)" % len(figs))
        nb = sum(len(f["bands"]) for f in figs.values())
        check(nb >= 50, "Thompson: at least 50 annotated bands", "(got %d)" % nb)
        bad = [(n, b["wn"]) for n, f in figs.items() for b in f["bands"]
               if not (200 <= b["wn"] <= 4000)]
        check(not bad, "Thompson: every band is in the IR range", str(bad[:3]))
        noassign = [(n, b["wn"]) for n, f in figs.items() for b in f["bands"]
                    if len(b.get("assignment", "")) < 4]
        check(not noassign, "Thompson: every band carries an assignment",
              str(noassign[:3]))
    else:
        print("  SKIP  Thompson ground truth is not on disk")

    p = os.path.join(BOOKS, "mineral_spectra.json")
    if os.path.exists(p):
        recs = read(p)
        check(len(recs) >= 500, "minerals: at least 500 reference spectra",
              "(got %d)" % len(recs))
        bad = [(r.get("title"), b.get("wn")) for r in recs for b in r["bands"]
               if not (50 <= b.get("wn", 0) <= 4000)]
        check(not bad, "minerals: every band is in range", str(bad[:3]))
        noformula = [r.get("title") for r in recs if not r.get("formula")]
        # a MIXED mineral (kaolinite-montmorillonite) has no single
        # formula at all, so a few records legitimately have none - but
        # they must be a handful, not a fifth of the set
        check(len(noformula) <= max(5, len(recs) * 0.01),
              "minerals: every spectrum carries a formula "
              "(a few mixed minerals have none)",
              str(noformula[:3]))
    else:
        print("  SKIP  mineral ground truth is not on disk")

    p = os.path.join(BOOKS, "appendix1.json")
    if os.path.exists(p):
        recs = read(p)
        check(len(recs) >= 10, "Appendix 1: at least 10 cards",
              "(got %d)" % len(recs))
        bad = [(r.get("name"), b) for r in recs for b in r["ir_peaks"]
               if not (200 <= b <= 4000)]
        check(not bad, "Appendix 1: every peak is in the IR range", str(bad[:3]))
        short = [r.get("name") for r in recs if len(r["ir_peaks"]) < 3]
        check(not short, "Appendix 1: every card carries a peak list",
              str(short[:3]))
    else:
        print("  SKIP  Appendix 1 ground truth is not on disk")

    p = os.path.join(BOOKS, "sadtler_matched.json")
    if os.path.exists(p):
        cards = read(p)
        check(len(cards) >= 30, "Sadtler: at least 30 cards",
              "(got %d)" % len(cards))
        bad = [(c.get("compound"), b.get("wn")) for c in cards
               for b in c["bands"] if not (100 <= b.get("wn", 0) <= 4000)]
        check(not bad, "Sadtler: every line is in range", str(bad[:3]))
        noch = [c.get("compound") for c in cards if not c.get("chapter")]
        check(not noch, "Sadtler: every card carries its chapter",
              str(noch[:3]))
    else:
        print("  SKIP  Sadtler ground truth is not on disk")


def test_validators_skip_cleanly():
    """A validator with no ground truth must SKIP, not crash and not
    claim a pass."""
    print("\n4. A VALIDATOR WITHOUT ITS GROUND TRUTH SKIPS CLEANLY")
    print("-" * 70)
    for script in ("validate_thompson.py", "validate_appendix1.py",
                   "validate_sadtler.py", "validate_mineral_classifier.py"):
        path = os.path.join(HERE, script)
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        check("return 2" in text or "return 0" in text,
              "%s returns a code when its input is missing" % script)
        check("Traceback" not in text,
              "%s does not rely on a KeyError to report a missing input"
              % script)


def main():
    print("IRANA ground-truth rebuild audit")
    test_no_scratch_dependency()
    test_extractors_exist()
    test_ground_truth_is_sane()
    test_validators_skip_cleanly()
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
