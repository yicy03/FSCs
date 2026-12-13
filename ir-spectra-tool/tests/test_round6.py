"""Round 6: diagnostic patterns must distinguish real negative controls."""
import tempfile
import unittest
from functools import lru_cache
from pathlib import Path

import judge_blind
from irana import interpret, jcamp, peakfind


@lru_cache(maxsize=None)
def read_sample(sample):
    path = Path(judge_blind.HERE) / "samples" / (sample + ".dx")
    return interpret.analyze(*peakfind.load_spectrum(path))


def verdict(sample, group):
    result = read_sample(sample)
    return interpret.check_expected(result["assignments"], result["findings"], [group])[0]


class RoundSix(unittest.TestCase):
    def test_packed_axis_and_first_table_metadata(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "two.dx"
            path.write_text("##XUNITS=1/CM\n##XFACTOR=0.5\n##FIRSTX=104\n##LASTX=100\n"
                            "##NPOINTS=5\n##YFACTOR=2\n##YUNITS=dispersion index\n"
                            "##XYDATA=(X++(Y..Y))\n208 1 2 3\n202 4 5\n##END=\n"
                            "##XFACTOR=8\n##YFACTOR=9\n##YUNITS=absorption index\n")
            axis, values = jcamp.read_jcamp(path)
            self.assertEqual(axis, [104, 103, 102, 101, 100])
            self.assertEqual(values, [2, 4, 6, 8, 10])
            self.assertTrue(values.dispersion)

    def test_specific_winners(self):
        for sample, expected in [("nist/dimethyl_sulfone", {1338: "so2_asym", 1354: "so2_asym", 1162: "so2_sym"}),
                                 ("nist/nitromethane", {1594: "nitro_asym", 1383: "nitro_sym"})]:
            bands = {band["wavenumber"]: band["candidates"] for band in read_sample(sample)["assignments"]}
            for position, group in expected.items():
                with self.subTest(sample=sample, position=position):
                    self.assertEqual(bands[position][0]["group_id"], group)
                    self.assertFalse(bands[position][0]["broad"])

    def test_corroborated_classes(self):
        for sample, group in [("nist/diethyl_ether", "ether"), ("nist/dimethyl_ether", "ether"),
                              ("nist/methyl_tbutyl_ether", "ether"), ("blind2/tetrahydrofuran", "ether"),
                              ("blind2/diethyl_ether", "ether"), ("nist/acetone", "ketone"),
                              ("nist/acetaldehyde", "aldehyde"), ("nist/dimethyl_sulfone", "sulfur")]:
            with self.subTest(sample=sample):
                self.assertEqual(verdict(sample, group)["status"], "found")

    def test_negative_controls(self):
        for sample, group in [("blind/n_methylacetamide", "ketone"), ("blind/nitroethane", "ether"),
                              ("nist/thiophene", "sulfur"), ("blind2/ammonium_acetate", "amine"),
                              ("blind/dimethyl_disulfide", "sulfur"), ("nist/dimethylamine", "amine")]:
            with self.subTest(sample=sample):
                self.assertNotEqual(verdict(sample, group)["status"], "found")
        self.assertTrue(any("dispersion index" in note for note in read_sample("nist/thiophene")["prep_notes"]))
        for sample in ("nist/acetone", "blind2/1,2-dibromoethane", "nist/dimethyl_sulfone"):
            with self.subTest(sample=sample):
                self.assertFalse(any(not candidate["broad"] and candidate["group_id"] == "oh_bend"
                                     for band in read_sample(sample)["assignments"] for candidate in band["candidates"]))
        self.assertFalse(any(finding["topic"] == "mineral family" for finding in
                             read_sample("blind2/trichloromethane")["findings"]))

    def test_weak_nitrile_is_not_a_positive_control(self):
        for sample, status in [("propionitrile", "missing"), ("acrylonitrile", "overlapped"),
                               ("benzonitrile", "band"), ("acetonitrile", "band")]:
            with self.subTest(sample=sample):
                self.assertEqual(verdict("nist/" + sample, "nitrile")["status"], status)


if __name__ == "__main__":
    unittest.main()
