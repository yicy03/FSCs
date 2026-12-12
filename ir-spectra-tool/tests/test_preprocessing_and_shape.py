#!/usr/bin/env python3
"""Regression tests for the changes made after the first release.

Five things are checked here, each of them against a book:

1. the 3300 cm^-1 band SHAPE now reaches the structural reasoning
   (Ning Ch. 5.5.1.1: an alkyne gives a sharp band, a hydroxyl a blunt one,
   a primary amine a blunt and branched one);
2. the preprocessing switches of Wartewig Ch. 10 work: %T -> absorbance,
   the rubberband baseline and the ATR depth correction;
3. the carboxylic-acid dimer band (950-910 cm^-1, Thompson Fig. 2.26) is
   read as an acid band and not as an alcohol band;
4. the sulfate and sulfite anion bands are attached to the right anion;
5. the organometallic library is off unless it is asked for.

Usage: python3.12 tests/test_preprocessing_and_shape.py
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, knowledge, preprocess   # noqa: E402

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


def lorentzian(bands, width=36.0, floor=0.02, lo=4000, hi=400, step=1.0):
    """A synthetic spectrum: a sum of Lorentzians, like the built-in demo."""
    x = np.arange(lo, hi - 0.5, -step)
    y = np.full(x.shape, floor, float)
    for position, height in bands:
        y = y + height * (width / ((x - position) ** 2 + width))
    return x, y


def topics_of(res, name):
    return [f["conclusion"] for f in res["findings"] if f["topic"] == name]


def test_shape_reaches_the_reasoning():
    print("\n1. THE BAND SHAPE REACHES THE STRUCTURAL REASONING")
    print("-" * 70)

    # a sharp, narrow band at 3300 - the terminal alkyne
    x, y = lorentzian([(3300, 0.9)], width=4.0)
    res = interpret.analyze(x, y)
    shapes = topics_of(res, "3300 cm^-1 band shape")
    check(bool(shapes), "a sharp 3300 cm^-1 band gives a band-shape conclusion",
          "(got %s)" % [f["topic"] for f in res["findings"]])
    check(any("alkyne" in t.lower() for t in shapes),
          "a sharp 3300 cm^-1 band is read as a terminal alkyne",
          "(got %s)" % shapes)
    check(any("sharp" in t.lower() for t in shapes),
          "the conclusion quotes the measured shape", "(got %s)" % shapes)

    # a broad band at 3350 - the hydrogen-bonded hydroxyl
    x, y = lorentzian([(3350, 0.9)], width=120.0)
    res = interpret.analyze(x, y)
    shapes = topics_of(res, "3300 cm^-1 band shape")
    check(bool(shapes) and any("o-h" in t.lower() for t in shapes),
          "a broad 3300 cm^-1 band is read as an O-H or a secondary N-H",
          "(got %s)" % shapes)

    # two bands at 3400 and 3300 - the primary amine doublet
    x, y = lorentzian([(3400, 0.8), (3300, 0.8)], width=25.0)
    res = interpret.analyze(x, y)
    shapes = topics_of(res, "3300 cm^-1 band shape")
    check(bool(shapes) and any("nh2" in t.lower() or "-nh2" in t.lower() for t in shapes),
          "two bands at 3300 cm^-1 are read as a primary -NH2 doublet",
          "(got %s)" % shapes)

    # the shape must be measured on the CONVERTED spectrum, so a %T input
    # gives the same answer as an absorbance input
    x, y = lorentzian([(3300, 0.9)], width=4.0)
    percent = 100.0 - 100.0 * (y - 0.02) / 0.9
    res_t = interpret.analyze(x, percent)
    res_a = interpret.analyze(x, y)
    shape_t = topics_of(res_t, "3300 cm^-1 band shape")
    shape_a = topics_of(res_a, "3300 cm^-1 band shape")
    # The WIDTH in cm^-1 differs by construction: a Lorentzian in %T is not a
    # Lorentzian in absorbance. What must agree is the CONCLUSION, and the
    # shape LABEL ("sharp"), which is what the reasoning turns on.
    check(bool(shape_t) and bool(shape_a),
          "a %T spectrum gives a band-shape conclusion",
          "(got %s)" % shape_t)
    check(all("alkyne" in t.lower() for t in shape_t + shape_a),
          "the %T and absorbance spectra give the SAME band-shape reading",
          "(%s vs %s)" % (shape_t, shape_a))
    check(all("sharp" in t.lower() for t in shape_t + shape_a),
          "the band is still measured as sharp after the conversion",
          "(%s vs %s)" % (shape_t, shape_a))


def test_preprocessing():
    print("\n2. THE PREPROCESSING SWITCHES (Wartewig Ch. 10)")
    print("-" * 70)

    # %T -> absorbance
    x, y = lorentzian([(1710, 0.9)], width=25.0)
    percent = 100.0 - 90.0 * (y - 0.02) / 0.9
    res = interpret.analyze(x, percent)
    check(res["orientation"] == "absorbance",
          "a %T spectrum is converted to absorbance", "(got %s)" % res["orientation"])
    check(any("absorbance" in n for n in res["prep_notes"]),
          "the conversion is reported", "(got %s)" % res["prep_notes"])
    check(res["n_peaks"] >= 1, "the band is still found after the conversion")

    # the book's floor: transmittance below 1e-5 is 5 absorbance units
    flat = np.full(100, 1e-9)
    absorbance = preprocess.to_absorbance(flat, scale=1.0)
    check(abs(float(absorbance[0]) - 5.0) < 1e-6,
          "a transmittance of 1e-9 gives 5 absorbance units (Wartewig Sec. 10.3)",
          "(got %s)" % absorbance[0])

    # the rubberband baseline removes a tilt
    x = np.arange(4000, 399, -1.0)
    tilted = 0.0008 * (4000 - x) + np.exp(-((x - 1710) ** 2) / 64.0)
    before = float(np.min(tilted))
    corrected = preprocess.correct_baseline(x, tilted, 64)
    check(abs(float(np.min(corrected))) < 0.02,
          "the rubberband baseline removes the tilt",
          "(min before %.4f, after %.4f)" % (before, float(np.min(corrected))))
    check(float(np.max(corrected)) > 0.4,
          "the rubberband baseline keeps the bands",
          "(max %s)" % float(np.max(corrected)))

    # the baseline must not eat the peak
    res = interpret.analyze(x, tilted, opts={"baseline": True})
    check(res["n_peaks"] >= 1, "a band survives the baseline correction",
          "(got %d peaks)" % res["n_peaks"])

    # the ATR correction multiplies by wn/1000 (Wartewig eq. 10.14)
    values = np.array([1.0, 2.0, 3.0])
    axis = np.array([1000.0, 2000.0, 3000.0])
    corrected = preprocess.correct_atr(axis, values)
    check(np.allclose(corrected, values * axis / 1000.0),
          "the ATR correction multiplies the absorbance by wn/1000 (eq. 10.14)")

    # and it is reported
    res = interpret.analyze(x, tilted, opts={"atr": True})
    check(any("ATR" in n for n in res["prep_notes"]),
          "the ATR correction is reported", "(got %s)" % res["prep_notes"])


def test_acid_dimer_band():
    print("\n3. THE CARBOXYLIC-ACID DIMER BAND")
    print("-" * 70)

    # the band alone is only a possible assignment: it needs the carbonyl
    hit = interpret.assign_bands([{"wavenumber": 939, "relative": 0.5}])
    candidates = {c["group_id"]: c for a in hit for c in a["candidates"]}
    check("acid_oh_oop" in candidates,
          "the 939 cm^-1 band is offered as the acid dimer band")
    check(candidates["acid_oh_oop"]["broad"],
          "the dimer band alone is not a reliable reading")
    check("needs_also" in candidates["acid_oh_oop"],
          "the dimer band asks for its carbonyl partner")

    # with the carbonyl AND the O-H envelope it becomes reliable.
    # Mayo Ch. 6 IV.B.2 lists FOUR dimer frequencies, and this reading asks
    # for three of them: the carbonyl (c), the O-H stretch (a) and the dimer
    # band (d).  The O-H envelope is what separates an acid from an
    # aromatic ring, whose bands fall in the same 930-990 cm^-1 window.
    peaks = [{"wavenumber": 939, "relative": 0.5},
             {"wavenumber": 1710, "relative": 0.9},
             {"wavenumber": 3000, "relative": 0.8}]
    hit = interpret.assign_bands(peaks)
    candidates = {c["group_id"]: c for a in hit for c in a["candidates"]}
    check(not candidates["acid_oh_oop"]["broad"],
          "the dimer band becomes reliable once the carbonyl and O-H are there")

    # and it must no longer be read as an alcohol band
    check("oh_oop" not in candidates or candidates["oh_oop"]["group_id"] != "oh_oop",
          "the 939 cm^-1 band is not the alcohol torsion any more")

    # the alcohol torsion stays at 700 +/- 50
    hit = interpret.assign_bands([{"wavenumber": 700, "relative": 0.5}])
    candidates = {c["group_id"]: c for a in hit for c in a["candidates"]}
    check("oh_oop" in candidates, "the 700 cm^-1 alcohol torsion is still offered")


def test_mineral_anions():
    print("\n4. THE SULPHATE AND SULPHITE ANIONS")
    print("-" * 70)
    mg = knowledge.KB["mineral_groups"]["anion_stretching"]
    by_bond = {g["bond"]: g for g in mg}

    sulphate = next((g for b, g in by_bond.items() if b.startswith("SO4")), None)
    sulphite = next((g for b, g in by_bond.items() if b.startswith("SO3")), None)
    check(sulphate is not None, "the sulphate anion is in the knowledge base")
    check(sulphite is not None, "the sulfite anion is in the knowledge base")
    if sulphate:
        check([1080, 1160] in [list(r) for r in sulphate["ranges"]],
              "the sulphate anion carries the 1080-1160 cm^-1 band",
              "(got %s)" % sulphate["ranges"])
    if sulphite:
        check([930, 990] in [list(r) for r in sulphite["ranges"]],
              "the sulfite anion carries the 930-990 cm^-1 band",
              "(got %s)" % sulphite["ranges"])
        check("SO3" in sulphite["note"],
              "the sulfite note names the sulfite", "(got %r)" % sulphite["note"])


def test_water_band_assignment():
    print("\n6. THE WATER BAND IS THE OVERTONE, NOT A STRETCH")
    print("-" * 70)
    # Ning Ch. 5.3.1.1: "If a sample contains isolated water, it shows an
    # absorption band at 1630 cm-1 and an overtone at about 3300 cm-1."
    # So 3300 is the OVERTONE of the 1630 bending fundamental - the reverse
    # of "an O-H stretching fundamental in Fermi resonance".
    hit = interpret.assign_bands([{"wavenumber": 3300, "relative": 0.5}])
    candidates = {c["group_id"]: c for a in hit for c in a["candidates"]}
    check("water_artifact" in candidates,
          "the 3300 cm-1 band is offered as a water band")
    note = candidates["water_artifact"]["note"].lower()
    check("overtone" in note,
          "the 3300 cm-1 band is described as an OVERTONE", "(got %r)" % note[:90])
    # the note may mention the fundamental (that is the 1630 band it comes
    # from), but it must not CALL the 3300 band the fundamental
    check(not note.startswith("oh stretching fundamental")
          and "stretching fundamental" not in note,
          "the 3300 cm-1 band is not described as a stretching fundamental",
          "(got %r)" % note[:90])

    # and the 1630 cm-1 band is the fundamental it comes from
    hit = interpret.assign_bands([{"wavenumber": 1630, "relative": 0.5}])
    candidates = {c["group_id"]: c for a in hit for c in a["candidates"]}
    check("water_artifact" in candidates,
          "the 1630 cm-1 band is offered as a water band")
    check("fundamental" in candidates["water_artifact"]["note"].lower(),
          "the 1630 cm-1 band is described as the FUNDAMENTAL",
          "(got %r)" % candidates["water_artifact"]["note"][:90])


def test_organometallic_is_off():
    print("\n5. THE ORGANOMETALLIC LIBRARY IS OFF BY DEFAULT")
    print("-" * 70)
    default = {h["group"]["id"] for h in knowledge.lookup(1975)}
    enabled = {h["group"]["id"] for h in knowledge.lookup(1975, opts={"organometallic": True})}
    check("m_co_terminal" not in default,
          "the terminal metal carbonyl is not offered by default")
    check("m_co_terminal" in enabled,
          "the terminal metal carbonyl appears when it is asked for")
    check(knowledge.ORGANOMETALLIC_DEFAULT is False,
          "the policy says the library is off by default")


def main():
    print("IRANA regression test: preprocessing, band shape and the new groups")
    test_shape_reaches_the_reasoning()
    test_preprocessing()
    test_acid_dimer_band()
    test_mineral_anions()
    test_water_band_assignment()
    test_organometallic_is_off()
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
