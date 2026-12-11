#!/usr/bin/env python3
"""Regression tests for the strength-floor and JSON fixes.

Three defects are covered here:

1. **`min_relative` was applied to EVERY window of a rule, not just the
   primary band.** A partner band is evidence that a group is there, not a
   measure of it, and several partners are weak by nature: the 2600 cm^-1
   carboxylic-acid sum tone ("one to three WEAK sharp bands", Mayo Ch. 6
   IV.B.b). The acid rule could therefore never fire, and every real acid
   spectrum was read as a ketone.
2. **The nitro rule used one wide window pair**, so the ordinary alkyl methyl
   umbrella at 1378 (Mayo Table 2.4) passed as the symmetric NO2. Mayo Ch. 9
   III.B gives the nitro group as two classes with their own windows, and
   Mayo's own p-nitrotoluene answer puts the aromatic symmetric stretch at
   1300 - outside the table.
3. **`cli.py analyze --json` crashed** with "Object of type ndarray is not
   JSON serializable", because `analyze()` returned numpy arrays.

Usage: python3.12 tests/test_rule_floors.py
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, knowledge as kb      # noqa: E402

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


def peaks(*bands):
    return [{"wavenumber": w, "relative": r} for w, r in bands]


def topics_of(bands):
    pk = peaks(*bands)
    res = interpret.assign_bands(pk)
    return [f["topic"] for f in interpret.infer_structure(pk, res)]


def test_floor_semantics():
    print("\n1. THE STRENGTH FLOOR APPLIES TO THE PRIMARY BAND ONLY")
    print("-" * 70)

    rule = {"bands": [[2500, 3000], [2500, 2700], [1650, 1800]],
            "min_relative": 0.6, "partner_min_relative": [0.0, 0.15]}
    for rel in (0.05, 0.3, 0.9):
        ok, _ = interpret._rule_matches(
            rule, peaks((3000, .8), (2600, rel), (1710, .9)))
        check(ok, "the rule still matches with the sum tone at relative %.2f" % rel)

    # the primary band IS still floored
    ok, _ = interpret._rule_matches(
        {"bands": [[2500, 3000], [2500, 2700]], "min_relative": 0.6},
        peaks((3000, .3), (2600, .9)))
    check(not ok, "the primary band is still floored by min_relative")

    # a rule with no declared partner floor accepts a faint partner
    ok, _ = interpret._rule_matches(
        {"bands": [[2500, 3000], [2500, 2700]], "min_relative": 0.6},
        peaks((3000, .8), (2600, .02)))
    check(ok, "a partner with no declared floor only has to be present")

    # every multi-window rule with a strength floor declares a partner floor
    missing = []
    for cat, block in kb.DIAG.items():
        for r in block["rules"]:
            if r.get("min_relative") and len(r.get("bands", [])) > 1:
                if "partner_min_relative" not in r:
                    missing.append((cat, r["then"][:44]))
    check(not missing,
          "every rule with a strength floor declares a partner floor",
          "(missing: %s)" % missing)


def test_carboxylic_acid():
    print("\n2. THE CARBOXYLIC ACID IS RECOGNISED")
    print("-" * 70)
    # Mayo Ch. 6 IV.B: the dimer has four characteristic frequencies -
    # O-H ~3000, the "2600 cm^-1" sum tones, C=O ~1720 and the 950 cm^-1
    # dimer band. The sum tone is WEAK, which is what the floor fix allows.
    topics = topics_of([(3000, .8), (2600, .3), (1710, .9), (939, .5)])
    check("alcohol type" in topics,
          "the four dimer frequencies give a carboxylic acid",
          "(got %s)" % topics)
    check("nitrogen oxygen" not in topics,
          "the acid is not confused with a nitro group", "(got %s)" % topics)

    # and the sum tone is still required for the FOUR-frequency rule
    #
    # Mayo Ch. 6 IV.B gives the dimer FOUR characteristic frequencies: the
    # O-H stretch ~3000, the "2600 cm^-1" sum tones, the carbonyl ~1720
    # and the dimer band ~950. The four-frequency rule needs the sum tone.
    #
    # But the sum tones are "one to three WEAK bands" that are "sharper
    # and more easily seen for solids than for liquids", so in a LIQUID
    # they are an unresolved shoulder on the broad O-H envelope and the
    # %T -> absorbance conversion leaves no band centre there at all.
    # That is why the acid is also recognised by the OTHER pair the book
    # calls characteristic: the carbonyl and the dimer band, which Mayo
    # says "occurs ONLY for the dimer".
    four = [r for r in kb.DIAG["alcohol_type"]["rules"]
            if r["bands"] == [[2500, 3000], [2500, 2700], [1650, 1800]]][0]
    ok, _ = interpret._rule_matches(four, peaks((3000, .8), (1710, .9), (939, .5)))
    check(not ok,
          "the four-frequency rule still requires the 2600 cm^-1 sum tone")

    # the two-band rule - the carbonyl and the dimer band - is what lets a
    # LIQUID acid spectrum be recognised
    topics = topics_of([(3000, .8), (1710, .9), (939, .5)])
    check("alcohol type" in topics,
          "the carbonyl and the 939 cm^-1 dimer band give the acid even "
          "without the sum tone",
          "(got %s)" % topics)

    # but an O-H band and a carbonyl ALONE are still not an acid: the
    # dimer band is what makes it one
    topics = topics_of([(3000, .8), (1710, .9)])
    check("alcohol type" not in topics,
          "an O-H band and a carbonyl alone are not a carboxylic acid",
          "(got %s)" % topics)


def test_nitro():
    print("\n3. THE NITRO GROUP NEEDS BOTH STRONG BANDS")
    print("-" * 70)
    # Mayo Ch. 9 III.B: the aromatic nitro is 1555-1487 (vs) + 1357-1318 (s),
    # and the book's own p-nitrotoluene answer puts the symmetric stretch at
    # 1300 cm^-1.
    topics = topics_of([(1515, .95), (1300, .9), (1600, .65), (840, .6)])
    check("nitrogen oxygen" in topics,
          "the p-nitrotoluene band set is read as a nitro group",
          "(got %s)" % topics)

    topics = topics_of([(1515, .95), (1350, .9), (1600, .65)])
    check("nitrogen oxygen" in topics,
          "the table's symmetric-NO2 window also works", "(got %s)" % topics)

    # a lone strong band near 1575 with an ordinary alkyl methyl umbrella
    # must NOT be a nitro group
    topics = topics_of([(1600, .65), (1575, .9), (1378, .5)])
    check("nitrogen oxygen" not in topics,
          "a lone band near 1575 plus a methyl umbrella is not a nitro group",
          "(got %s)" % topics)

    # the aliphatic class
    topics = topics_of([(1570, .9), (1350, .9)])
    check("nitrogen oxygen" in topics,
          "the aliphatic nitro pair is read as a nitro group", "(got %s)" % topics)


def test_weak_partners_still_work():
    print("\n4. A WEAK PARTNER DOES NOT KILL THE READING")
    print("-" * 70)
    # a secondary amide whose Amide II is weaker than its Amide I
    topics = topics_of([(1650, .8), (1550, .3), (3300, .6)])
    check("secondary amide" in topics,
          "a secondary amide with a weak Amide II is still reported",
          "(got %s)" % topics)

    # an anhydride whose two carbonyls differ in strength
    topics = topics_of([(1820, .8), (1760, .25)])
    check(any("anhydride" in t.lower() for t in
              [f["conclusion"] for f in
               interpret.infer_structure(peaks((1820, .8), (1760, .25)),
                                         interpret.assign_bands(peaks((1820, .8), (1760, .25))))]),
          "an anhydride with unequal carbonyls is still reported",
          "(got %s)" % topics)


def test_acid_is_not_a_ketone():
    print("\n5. THE ACID IS NOT ALSO REPORTED AS A KETONE")
    print("-" * 70)
    # Mayo Ch. 7 Table 7.7 puts "Acids, aliphatic" at 1725-1710 and
    # "Ketones, aliphatic, open chain" at 1725-1700 - the SAME window. The
    # two are told apart by the OTHER bands of the acid dimer (Mayo Ch. 6
    # IV.B), so once the acid is established the ketone reading of the same
    # band is redundant.
    pk = peaks((3000, .8), (2600, .3), (1710, .9), (939, .5))
    res = interpret.assign_bands(pk)
    carbonyl_texts = [f["conclusion"] for f in interpret.infer_structure(pk, res)
                      if f["topic"] == "carbonyl type"]
    check(not any("ketone" in t.lower() for t in carbonyl_texts),
          "the ketone reading is not offered once the acid dimer is established",
          "(got %s)" % carbonyl_texts)

    # but a plain ketone IS still reported
    pk2 = peaks((1715, .9), (1375, .6), (1450, .7), (2950, .6), (2850, .6))
    res2 = interpret.assign_bands(pk2)
    ketone_texts = [f["conclusion"] for f in interpret.infer_structure(pk2, res2)
                    if f["topic"] == "carbonyl type"]
    check(any("ketone" in t.lower() for t in ketone_texts),
          "a plain ketone is still reported as a ketone",
          "(got %s)" % ketone_texts)

    # and a 2950 + 1715 pair alone must NOT be called an acid
    pk3 = peaks((2950, .7), (1715, .7))
    res3 = interpret.assign_bands(pk3)
    texts3 = [f["conclusion"] for f in interpret.infer_structure(pk3, res3)]
    check(not any("carboxylic acid" in t.lower() for t in texts3),
          "a 2950 + 1715 pair alone is not called a carboxylic acid",
          "(got %s)" % texts3)


def test_json_output():
    print("\n5. THE RESULT IS JSON-ENCODABLE")
    print("-" * 70)
    sample = os.path.join(HERE, "samples", "1-hexene.dx")
    result = subprocess.run(
        [sys.executable, os.path.join(ROOT, "irana", "cli.py"),
         "analyze", sample, "--json"], capture_output=True, text=True)
    check(result.returncode == 0, "cli.py analyze --json exits cleanly",
          (result.stderr.strip()[-300:] if result.returncode else ""))
    if result.returncode == 0:
        try:
            payload = json.loads(result.stdout)
            check(True, "the output parses as JSON")
            check("peaks" in payload and "findings" in payload,
                  "the JSON holds the peaks and the findings")
            check(all(isinstance(p["wavenumber"], float) for p in payload["peaks"]),
                  "the peak values are plain numbers")
        except ValueError as exc:
            check(False, "the output parses as JSON", "(%s)" % exc)


def main():
    print("IRANA regression test: the strength floor and the JSON output")
    test_floor_semantics()
    test_carboxylic_acid()
    test_nitro()
    test_weak_partners_still_work()
    test_acid_is_not_a_ketone()
    test_json_output()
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
