"""Round 5 controls for the two interpretation paths and the independent judge."""
import unittest
from pathlib import Path

import judge_blind as judge
from irana import interpret, knowledge, peakfind

SAMPLES = Path(__file__).resolve().parent / "samples"


def findings(sample):
    path = SAMPLES / (sample + ".dx")
    return interpret.analyze(*peakfind.load_spectrum(path))["findings"]


class AmideWitness(unittest.TestCase):
    def test_amide_controls(self):
        for sample, subtype in [
            ("blind2/1,2-dibromoethane", None),
            ("blind/n_methylacetamide", "secondary amide"),
            ("nist/acetanilide", "primary amide"),
            ("nist/acetamide", "primary amide"),
        ]:
            with self.subTest(sample=sample):
                texts = [f["conclusion"].lower() for f in findings(sample)]
                if subtype:
                    self.assertTrue(any(subtype in text for text in texts))
                else:
                    self.assertFalse(any("secondary amide" in text for text in texts))

    def test_free_amide_requires_phase_and_corroboration(self):
        # Hayashi et al., Table 6, experimental gas-phase frequencies.
        refs = [1728, 1500, 3498, 1259]
        for phase, absent, expected in [("gas", None, True), (None, None, False),
                                       ("gas", 3498, False), ("gas", 1500, False)]:
            with self.subTest(phase=phase, absent=absent):
                peaks = [dict(wavenumber=w, relative=0.8) for w in refs if w != absent]
                result = interpret.infer_structure(peaks, opts={"phase": phase})
                self.assertEqual(any("free N-H in the gas phase" in f["conclusion"]
                                     for f in result), expected)
        nh = next(g for g in knowledge.GROUPS if g["id"] == "nh_stretch")
        ranges = [r for r in nh["ranges"] if r.get("phase") == "gas"]
        self.assertEqual([(r["lo"], r["hi"]) for r in ranges], [(3498, 3498)])


class MineralClaims(unittest.TestCase):
    def test_real_mineral_controls(self):
        for sample in ("blind/tetramethylsilane", "blind/one_bromopropane", "nist/carbon_tetrachloride"):
            with self.subTest(sample=sample):
                self.assertFalse(any(f["topic"] == "mineral family" for f in findings(sample)))
        self.assertTrue(any(f["topic"] == "mineral family" and "match the carbonate" in f["conclusion"]
                            for f in findings("natrite")))

    def test_judge_checks_the_claimed_family(self):
        formulas = dict(carbonate="CaCO3", silicate="Mg2SiO4", sulphate="CaSO4", phosphate="Ca3(PO4)2",
                        chloride="NaCl", fluoride="CaF2", borate="Na2B4O7", nitrate="KNO3",
                        vanadate="Na3VO4", arsenate="Na3AsO4", chromate="K2CrO4", tungstate="Na2WO4")
        for family, formula in formulas.items():
            text = f"The observed bands match the {family} anion signature (log-likelihood +2.37). Carbonate is an example."
            with self.subTest(family=family):
                self.assertEqual(judge.classify_false_claim(text, {"formula": "SiH4"}, "mineral family")[0], family)
                self.assertIsNone(judge.classify_false_claim(text, {"formula": formula}, "mineral family")[0])
        for formula, family in [("NaOH", None), ("SiH4", "hydroxide")]:
            text = "The observed bands are most consistent with the hydroxyl group OH(-) (log-likelihood +1.06)"
            self.assertEqual(judge.classify_false_claim(text, {"formula": formula}, "mineral family")[0], family)
        for formula in ("C4H12Si", "C2H4O2", "CoCl2"):
            self.assertEqual(judge.classify_false_claim("Carbonate anion", {"formula": formula})[0], "carbonate")
        self.assertEqual(judge.classify_false_claim("Phosphate anion",
                         {"formula": "C6H15O4P", "classes": ["phosphorus"]})[0], "phosphate")
        self.assertIsNone(judge.classify_false_claim("Acid chloride", {"formula": "C2H3ClO",
                                                                       "classes": ["acid_halide"]})[0])


if __name__ == "__main__":
    unittest.main()
