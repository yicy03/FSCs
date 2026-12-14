"""The expected functional groups a user may name for a sample.

The expectation is a CHECK, never an assumption: the tool reads its verdicts
off the findings and the band candidates it already produced, so ticking a
class can neither create a conclusion nor hide one.
"""
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from irana import interpret, knowledge

ROOT = Path(__file__).resolve().parents[1]


def findings(bands):
    peaks = [{"wavenumber": wn, "relative": rel} for wn, rel in bands]
    return interpret.infer_structure(peaks)


class ClassMappingTests(unittest.TestCase):
    def test_every_class_names_real_groups(self):
        ids = {g["id"] for g in knowledge.GROUPS}
        classes = interpret.expected_classes()
        self.assertTrue(classes)
        for key, spec in classes.items():
            self.assertTrue(spec["groups"], key)
            for group in spec["groups"]:
                self.assertIn(group, ids, key)
            self.assertTrue(spec["label"], key)
            self.assertTrue(spec["needs"], key)

    def test_the_class_list_covers_the_common_groups(self):
        classes = set(interpret.expected_classes())
        for key in ("alcohol", "ether", "ester", "ketone", "aldehyde",
                    "carboxylic_acid", "amide", "amine", "nitrile", "alkyne",
                    "alkene", "aromatic", "nitro", "carboxylate", "alkyl_halide"):
            self.assertIn(key, classes)

    def test_a_finding_is_mapped_to_its_class(self):
        result = findings([(3636, 1.0), (1151, 0.6), (2960, 0.5)])
        alcohol = [f for f in result if f["topic"] == "alcohol type"]
        self.assertTrue(alcohol)
        self.assertIn("alcohol", interpret.classes_of(alcohol[0]))
        # an advisory finding asserts no class, so it is never flagged
        advisory = {"topic": "organic vs inorganic",
                    "conclusion": "Multiple bands near 3000 cm^-1 are consistent with "
                                  "an organic C-H envelope (Ning Ch. 5.4.1.1).",
                    "confidence": "high"}
        self.assertEqual(interpret.classes_of(advisory), [])
        for finding in result:
            if not interpret.classes_of(finding):
                self.assertIsNone(finding["expected"])

    def test_the_ambiguous_carbonyl_maps_to_both_classes(self):
        # the tool reports the ester / ketone overlap as a low-confidence
        # finding; it must be read as BOTH possible classes, not as one
        result = findings([(1745, 1.0), (1175, 0.2)])
        overlap = [f for f in result if "overlap" in f["conclusion"].lower()]
        self.assertTrue(overlap)
        classes = interpret.classes_of(overlap[0])
        self.assertIn("ester", classes)
        self.assertIn("ketone", classes)


class CheckTests(unittest.TestCase):
    def test_a_supported_class_is_found(self):
        peaks = [{"wavenumber": wn, "relative": rel}
                 for wn, rel in [(3636, 1.0), (1151, 0.6), (2960, 0.5)]]
        assignments = interpret.assign_bands(peaks)
        result = interpret.infer_structure(peaks, assignments)
        check = interpret.check_expected(assignments, result, ["alcohol"])
        self.assertEqual(check[0]["status"], "found")
        self.assertTrue(check[0]["findings"])

    def test_a_class_the_spectrum_lacks_is_missing_not_confirmed(self):
        peaks = [{"wavenumber": wn, "relative": rel}
                 for wn, rel in [(3636, 1.0), (1151, 0.6), (2960, 0.5)]]
        assignments = interpret.assign_bands(peaks)
        result = interpret.infer_structure(peaks, assignments)
        check = interpret.check_expected(assignments, result, ["ketone"])
        self.assertEqual(check[0]["status"], "missing")
        self.assertEqual(check[0]["evidence"], [])
        # and the tool says what it does support instead
        self.assertTrue(check[0]["competing"])

    def test_a_band_in_the_window_but_read_as_another_group(self):
        # chlorobenzene: the C-Cl stretch sits under the ring out-of-plane
        # bend.  Mayo Ch. 9, Halogen Group Frequencies I: "It is seldom
        # possible to tell from the IR or Raman spectrum that a halogen is
        # present" - so the class is not merely overlapped, it is
        # INDETERMINATE: the IR cannot settle it either way.
        peaks = [{"wavenumber": wn, "relative": rel}
                 for wn, rel in [(3060, 0.5), (1586, 0.6), (1486, 0.7),
                                 (736, 0.8), (711, 0.5)]]
        assignments = interpret.assign_bands(peaks)
        result = interpret.infer_structure(peaks, assignments)
        check = interpret.check_expected(assignments, result, ["alkyl_halide"])
        self.assertEqual(check[0]["status"], "indeterminate")
        # the class still says what it would need
        self.assertTrue(check[0]["needs"])

    def test_unknown_keys_are_dropped(self):
        check = interpret.check_expected([], [], ["not_a_class"])
        self.assertEqual(check, [])

    def test_the_expectation_never_changes_the_findings(self):
        peaks = [{"wavenumber": wn, "relative": rel}
                 for wn, rel in [(1745, 1.0), (1236, 1.0), (1046, 0.41)]]
        plain = interpret.infer_structure(peaks)
        with_expect = interpret.infer_structure(peaks, opts={"expect": ["ester", "nitrile"]})
        strip = lambda fs: [{k: v for k, v in f.items()
                             if k not in ("classes", "expected")} for f in fs]
        self.assertEqual(strip(plain), strip(with_expect))

    def test_a_finding_outside_the_expectation_is_flagged(self):
        peaks = [{"wavenumber": wn, "relative": rel}
                 for wn, rel in [(3636, 1.0), (1151, 0.6), (2960, 0.5)]]
        result = interpret.infer_structure(peaks, opts={"expect": ["nitrile"]})
        alcohol = [f for f in result if "alcohol" in f["conclusion"].lower()]
        self.assertTrue(alcohol)
        self.assertIs(alcohol[0]["expected"], False)
        # and a ticked class is marked as expected
        result = interpret.infer_structure(peaks, opts={"expect": ["alcohol"]})
        alcohol = [f for f in result if "alcohol" in f["conclusion"].lower()]
        self.assertIs(alcohol[0]["expected"], True)

    def test_without_an_expectation_nothing_is_flagged(self):
        peaks = [{"wavenumber": wn, "relative": rel}
                 for wn, rel in [(3636, 1.0), (1151, 0.6), (2960, 0.5)]]
        for finding in interpret.infer_structure(peaks):
            self.assertIsNone(finding["expected"])

    def test_the_candidate_carries_the_tag(self):
        peaks = [{"wavenumber": 3636, "relative": 1.0}]
        assignments = interpret.assign_bands(peaks, opts={"expect": ["alcohol"]})
        tagged = [c for a in assignments for c in a["candidates"] if c["expected"]]
        self.assertTrue(tagged)
        self.assertTrue(all(c["group_id"] in
                            knowledge.KB["expected_classes"]["alcohol"]["groups"]
                            for c in tagged))


class CliTests(unittest.TestCase):
    def test_the_expect_flag_is_accepted(self):
        out = subprocess.run(
            [sys.executable, "-m", "irana.cli", "analyze",
             str(ROOT / "tests" / "samples" / "1-hexene.dx"),
             "--expect", "alkene,nitrile"],
            capture_output=True, text=True, cwd=str(ROOT))
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertIn("EXPECTED FUNCTIONAL GROUPS", out.stdout)
        self.assertRegex(out.stdout, r"nitrile \(C#N\)\s+INDETERMINATE")


if __name__ == "__main__":
    unittest.main()
