"""Sulfoxide needs three distinct witnesses; an SO2 pair alone is not enough."""
import unittest

from test_round6 import read_sample, verdict
from irana import interpret


class RoundSeven(unittest.TestCase):
    def test_sulfoxide_pattern_on_measured_trace(self):
        result = read_sample("nist/dimethyl_sulfoxide")
        findings = [item for item in result["findings"] if item["topic"] == "sulfoxide pattern"]
        self.assertEqual([item["confidence"] for item in findings], ["medium"])
        self.assertEqual(verdict("nist/dimethyl_sulfoxide", "sulfur")["status"], "found")
        self.assertEqual([(band["wavenumber"], cand["group_id"]) for band in result["assignments"]
                          for cand in band["candidates"] if cand["group_id"] in ("so", "cs") and not cand["broad"]],
                         [(1041.35, "so")])

    def test_incomplete_patterns(self):
        anchor, upper, lower = [(1050, 0.8, True), (689, 0.3, True), (672, 0.2, True)]
        for sample in ([anchor], [anchor, upper], [anchor, lower], [upper, lower],
                       [(1050, 0.49, True), upper, lower], [anchor, (700, 0.3, True), lower],
                       [anchor, upper, (672, 0.03, True)], [anchor, upper, (672, 0.2, False)]):
            with self.subTest(sample=sample):
                peaks = [dict(wavenumber=position, relative=height, above_noise=clear)
                         for position, height, clear in sample]
                self.assertFalse(any(item["topic"] == "sulfoxide pattern" for item in interpret.infer_structure(peaks)))
                self.assertFalse(any(cand["group_id"] == "so" and not cand["broad"]
                                     for band in interpret.assign_bands(peaks) for cand in band["candidates"]))

    def test_retained_verdicts(self):
        for sample in ("blind/methyl_phenyl_sulfone", "blind2/benzenesulfonamide", "nist/thiophene"):
            with self.subTest(sample=sample):
                # The complete NH2/SO2/N-H signature now supplies a structural
                # candidate without promoting the sulfur subtype's band rank.
                expected = "found" if sample == "blind2/benzenesulfonamide" else "overlapped"
                self.assertEqual(verdict(sample, "sulfur")["status"], expected)
        amide = verdict("nist/dimethylformamide", "amide")
        self.assertEqual(amide["status"], "possible")
        for subclass in ("Primary:", "Secondary:", "Tertiary:"):
            self.assertIn(subclass, amide["needs"])
        acid = verdict("blind/hexanoic_acid", "carboxylic_acid")
        self.assertEqual(acid["status"], "missing")
        self.assertIn("1785", acid["conclusion"])
        self.assertIn("not required for the monomer", acid["conclusion"])


if __name__ == "__main__":
    unittest.main()
