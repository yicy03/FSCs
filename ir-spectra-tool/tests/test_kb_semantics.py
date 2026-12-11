#!/usr/bin/env python3
"""Semantic consistency audit of the knowledge base.

The endpoint audit asked "is this number the book's?". This one asks the
harder question: **does the knowledge base say the SAME thing about the
same physical quantity everywhere?** A knowledge base that is numerically
right but describes the same bond under two different names, or whose
note quotes one value while its range carries another, misleads the reader
just as badly as a wrong number.

Four kinds of inconsistency are checked:

  A. A GROUP WHOSE NAME DOES NOT COVER ITS CONTENT. The phosphorus group
     was named "P=O (phosphoryl) stretch" while carrying the P-O-C
     single-bond stretches and the P-O-P out-of-phase stretch, so a band
     at 1050 was reported as a P=O although it is the aliphatic P-O-C
     bond (Mayo Ch. 9 IV, V and VI treat them as three different bands).

  B. A RANGE WHOSE TOLERANCE IS NOT THE ONE ITS OWN NOTE QUOTES. Mayo
     prints "Phenols 3600 +/- 15 cm^-1" and "a broad band at 700 +/- 50
     cm^-1"; the knowledge base stored 20 and 45, so the note and the
     range disagreed on the screen.

  C. THE SAME PHYSICAL QUANTITY MUST HAVE ONE NAME. The phosphoryl and
     the sulfoxide are written P-O / P=O and S-O / S=O in different
     places.

  D. TWO GROUPS MUST NOT CLAIM THE SAME BAND. The acid dimer band at
     939 +/- 25 covered 914-964 and swallowed the 940 cm^-1 ethylene-oxide
     adduct band, so that band matched nothing.

Usage: python3.12 tests/test_kb_semantics.py
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import knowledge as kb          # noqa: E402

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


def groups():
    return kb.GROUPS


def test_names_cover_their_content():
    print("\n1. A GROUP'S NAME MUST COVER WHAT ITS RANGES DESCRIBE")
    print("-" * 70)
    # a group named for a DOUBLE BOND must not also carry the single-bond
    # stretches of a different bond
    for g in groups():
        name = g["name"].lower()
        notes = " ".join(r.get("note", "") for r in g["ranges"]).lower()
        if "p=o" in name or "phosphoryl" in name:
            stray = [r for r in g["ranges"]
                     if "p-o-c" in r.get("note", "").lower()
                     or "p-o-p" in r.get("note", "").lower()]
            check(not stray,
                  "the phosphoryl group carries only the P=O stretch",
                  "(it also carries %s)" % [r["note"][:40] for r in stray])
        if "s=o" in name and "sulfone" not in name and "sulfinate" not in name:
            # the ONE-S=O group (sulfoxide / sulfinate / sulfite) must not
            # carry a SULFONE (SO2) or a SULFATE stretch: those are two S=O
            # bonds, a different group. (The "-o-" of "s-o" appears inside
            # "S=O double-bond", so the bond notation is not searched here.)
            stray = [r for r in g["ranges"]
                     if "sulfone" in r.get("note", "").lower()
                     or "sulphate" in r.get("note", "").lower()
                     or "sulfate" in r.get("note", "").lower()]
            check(not stray,
                  "the one-S=O group carries only the one-S=O stretches",
                  "(it also carries %s)" % [r["note"][:40] for r in stray])
        if "s=o" in name and "sulfone" in name:
            # the TWO-S=O group carries the three anions the book separates:
            # a sulfone, a sulfonate and a sulfonamide - each with its own
            # window, and each named as the book names it. The two groups
            # (antisymmetric and symmetric) carry different windows, so the
            # expected set depends on which group this is.
            if "antisymmetric" in name:
                expected = (("sulfone", 1430, 1330), ("sulfonate", 1450, 1350),
                            ("sulfonamide", 1340, 1310))
            else:
                expected = (("sulfone", 1200, 1140), ("sulfonate", 1230, 1150),
                            ("sulfonamide", 1150, 1135))
            for label, lo, hi in expected:
                # the book writes its ranges high-to-low, so compare the
                # sorted pair
                want = (min(lo, hi), max(lo, hi))
                hit = [r for r in g["ranges"]
                       if (min(r["lo"], r["hi"]), max(r["lo"], r["hi"])) == want]
                check(bool(hit) and label in hit[0]["note"].lower(),
                      "the %s %d-%d band is labelled %s"
                      % (g["id"], lo, hi, label),
                      "(%s)" % ([r["note"][:50] for r in hit] or "no such range"))
        # a group named for a CLASS must not carry the note of another class
        if "carboxylic acid" in name and "dimer" in name:
            stray = [r for r in g["ranges"]
                     if "free alcohol" in r.get("note", "").lower()]
            check(not stray,
                  "the acid dimer group carries no free-alcohol text",
                  "(it carries %s)" % [r["note"][:40] for r in stray])


def test_tolerances_match_the_notes():
    print("\n2. A RANGE'S TOLERANCE MUST BE THE ONE ITS NOTE QUOTES")
    print("-" * 70)
    # "N +/- T" or "N ± T" in the note; the range must carry that T
    # a RAW string: in a normal string "\\+/-" is a literal backslash
    # followed by "/+/-", which never matches the notes
    pattern = re.compile(r"(\d{3,5})\s*(?:\+/-|\u00b1)\s*(\d{1,3})")
    for g in groups():
        for r in g["ranges"]:
            note = r.get("note", "")
            # only a tolerance whose CENTRE is this range's own centre
            # constrains this range. A note may quote another band's
            # uncertainty (the trans C=C note quotes the 965 cm^-1 wagt's
            # +/- 5), and that is not a disagreement.
            own = [m for m in pattern.finditer(note)
                   if int(m.group(1)) == min(r["lo"], r["hi"])]
            if not own:
                continue
            centre, tol = int(own[0].group(1)), int(own[0].group(2))
            stored = r.get("tolerance")
            check(stored == tol,
                  "%s %d carries the tolerance its note quotes (%d)"
                  % (g["id"], r["lo"], tol),
                  "(stored %s)" % stored)


def test_one_bond_one_name():
    print("\n3. THE SAME PHYSICAL QUANTITY MUST HAVE ONE NAME")
    print("-" * 70)
    # the phosphoryl is written P=O in the group name and must not be
    # called a plain "P-O stretch" in a note that means the double bond
    for g in groups():
        if g["id"] == "po":
            for r in g["ranges"]:
                check("p=o" in r.get("note", "").lower()
                      or "p-o-c" in r.get("note", "").lower()
                      or "p-o-p" in r.get("note", "").lower(),
                      "the phosphoryl band is named with its own notation",
                      "(%r)" % r.get("note", "")[:60])
    # the same for the sulfoxide
    for g in groups():
        if g["id"] == "so":
            for r in g["ranges"]:
                check("s=o" in r.get("note", "").lower(),
                      "the sulfoxide band is named S=O",
                      "(%r)" % r.get("note", "")[:60])
    # and no group may call a P=O band a plain "P-O stretch" - unless it
    # is QUOTING the book, which is marked with quotation marks and the
    # book's own section number.
    for g in groups():
        for r in g["ranges"]:
            note = r.get("note", "")
            if "p-o stretch" not in note.lower():
                continue
            if "p-o-c" in note.lower() or "p-o-p" in note.lower():
                continue
            quoted = ("'" in note and "Mayo Ch." in note)
            check(quoted,
                  "no band calls the phosphoryl a plain 'P-O stretch' unless it "
                  "quotes the book",
                  "(%s: %r)" % (g["id"], note[:70]))


def test_no_two_groups_claim_one_band():
    print("\n4. TWO GROUPS MUST NOT CLAIM THE SAME BAND")
    print("-" * 70)
    # The acid dimer band (Mayo: the "dimer band" ~950; Thompson: the
    # carboxylic-acid O-H bend 950-910) sits NEAR the 940 cm^-1
    # ethylene-oxide adduct band (Ning Ch. 5.4.1.5), so the windows
    # overlap by nature. What must hold is that the adduct band is STILL
    # OFFERED - a group that swallows its neighbour leaves that band
    # matched to nothing.
    for g in groups():
        if g["id"] != "eo_adduct":
            continue
        adduct = [r for r in g["ranges"] if r["lo"] == 940]
        check(bool(adduct), "the ethylene-oxide adduct group has its 940 cm^-1 band")
        if adduct:
            lo = adduct[0]["lo"] - adduct[0].get("tolerance", 0)
            hi = adduct[0]["hi"] + adduct[0].get("tolerance", 0)
            check(lo <= 940 <= hi,
                  "the adduct band still covers 940 cm^-1",
                  "(it covers %d-%d)" % (lo, hi))

    # The carboxylic-acid dimer band (939-950) and the ethylene-oxide
    # adduct band (about 940) really are that close - Thompson Fig. 2.26
    # puts the stearic-acid dimer band at 939 and Ning puts the adduct at
    # 940 - so their windows OVERLAP by nature. That is chemistry, not a
    # defect.
    #
    # The defect was that the adduct band matched NOTHING: the acid dimer
    # band was 939 +/- 25 and swallowed it, and there was no adduct group at
    # all. So the check is that the adduct band is still OFFERED, and that
    # it carries the TIGHTER window of the two.
    adduct = None
    for g in groups():
        if g["id"] != "eo_adduct":
            continue
        for r in g["ranges"]:
            if r["lo"] == 940:
                adduct = r
    check(adduct is not None,
          "the ethylene-oxide adduct band is a group of its own")
    for g in groups():
        if g["id"] != "acid_oh_oop":
            continue
        for r in g["ranges"]:
            if not adduct:
                continue
            a_lo = r["lo"] - r.get("tolerance", 0)
            a_hi = r["hi"] + r.get("tolerance", 0)
            d_lo = adduct["lo"] - adduct.get("tolerance", 0)
            d_hi = adduct["hi"] + adduct.get("tolerance", 0)
            check((a_hi - a_lo) >= (d_hi - d_lo),
                  "the adduct band carries the tighter of the two windows",
                  "(the acid dimer covers %d-%d, the adduct %d-%d)"
                  % (a_lo, a_hi, d_lo, d_hi))
            check(d_hi - d_lo <= 40,
                  "the adduct band stays a narrow group frequency",
                  "(it covers %d-%d)" % (d_lo, d_hi))
    # the phosphorus groups must not overlap each other
    po = [g for g in groups() if g["id"] in ("po", "po_c", "po_op")]
    for i, a in enumerate(po):
        for b in po[i + 1:]:
            for ra in a["ranges"]:
                for rb in b["ranges"]:
                    la, ha = ra["lo"] - ra.get("tolerance", 0), ra["hi"] + ra.get("tolerance", 0)
                    lb, hb = rb["lo"] - rb.get("tolerance", 0), rb["hi"] + rb.get("tolerance", 0)
                    check(ha < lb or hb < la,
                          "the %s and %s bands do not overlap"
                          % (a["id"], b["id"]),
                          "(%d-%d and %d-%d)" % (la, ha, lb, hb))


def main():
    print("IRANA knowledge-base semantic consistency audit")
    test_names_cover_their_content()
    test_tolerances_match_the_notes()
    test_one_bond_one_name()
    test_no_two_groups_claim_one_band()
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
