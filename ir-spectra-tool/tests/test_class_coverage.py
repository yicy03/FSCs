"""Positive controls for expected classes, through peak picking and assignment."""
import unittest
from pathlib import Path

import numpy as np

from irana import interpret, peakfind


SIGNATURES = {
    "alkane": [(2960, 1), (1462, .4)],
    "alcohol": [(3636, .7), (1151, 1), (2960, .5)],
    "ether": [(1110, 1), (2840, .4), (2950, .4)],
    "ester": [(1740, .9), (1242, 1), (1044, .55)],
    "ketone": [(1734, 1), (2960, .6)],
    "aldehyde": [(1723, 1), (2731, .45), (2830, .4)],
    "carboxylic_acid": [(3000, .9), (2600, .25), (1715, 1), (950, .4)],
    "amide": [(1655, 1), (1545, .7), (3300, .6)],
    "amine": [(3450, .7), (3360, .6), (1610, 1)],
    "anhydride": [(1820, .85), (1755, 1), (1080, .65)],
    "acid_halide": [(1820, 1), (790, .3), (2960, .4)],
    "nitrile": [(2250, .85), (2225, .75), (2960, 1)],
    "alkyne": [(3330, .7), (2120, .18), (630, 1)],
    "alkene": [(3084, .45), (1647, .7), (994, .75), (910, .8)],
    "aromatic": [(3060, .5), (1600, .7), (1495, .6), (750, 1)],
    "nitro": [(1550, 1), (1340, .6)],
    "carboxylate": [(1580, 1), (1337, .7)],
    "alkyl_halide": [(720, .7), (2960, 1)],
    "sulfur": [(1045, 1), (690, .2), (671, .2)],
    "phosphorus": [(1250, 1), (1025, .6)],
    "silicon": [(2105, 1), (820, .5), (2960, .4)],
}


def check_trace(key, bands):
    """Lorentzians as in make_samples.py, without its file-writing side effects."""
    axis = np.arange(4000., 399., -1.)
    trace = np.full_like(axis, .02)
    for centre, height in bands:
        half_width = 200 if key == "carboxylic_acid" and centre == 3000 else 4
        trace += height / (1 + ((axis - centre) / half_width) ** 2)
    opts = {"expect": [key]}
    if key == "ketone":
        opts["phase"] = "gas"
    return interpret.analyze(axis, trace, opts=opts)["expected_check"][0]


class ClassCoverage(unittest.TestCase):
    def test_all_classes_have_named_controls(self):
        self.assertEqual(set(SIGNATURES), set(interpret.expected_classes()))

    def test_identifiable_classes_are_found(self):
        for key, bands in SIGNATURES.items():
            if key in {"alkane", "alkyl_halide", "phosphorus", "acid_halide"}:
                continue
            with self.subTest(key=key):
                self.assertEqual(check_trace(key, bands)["status"], "found")

    def test_ir_cannot_establish_halogen_or_phosphorus(self):
        for key in ("alkane", "alkyl_halide", "phosphorus"):
            with self.subTest(key=key):
                self.assertEqual(check_trace(key, SIGNATURES[key])["status"], "indeterminate")

    @unittest.expectedFailure
    def test_acid_halide_found_gap(self):
        """Its only current diagnostic has one carbonyl witness: possible, not found."""
        self.assertEqual(check_trace("acid_halide", SIGNATURES["acid_halide"])["status"], "found")

    def test_acid_halide_still_has_a_candidate(self):
        self.assertEqual(check_trace("acid_halide", SIGNATURES["acid_halide"])["status"], "possible")

    def test_single_nitrile_is_only_a_candidate(self):
        for centre in (2240, 2250):
            with self.subTest(centre=centre):
                self.assertEqual(check_trace("nitrile", [(centre, .7), (2960, 1)])["status"], "possible")
        bands = [(2258, .58), (2299, .30), (2960, 1)]
        self.assertEqual(check_trace("nitrile", bands)["status"], "possible")
        for bands in ([(2225, .7)], [(2250, .75), (2225, .02)], [(2242, .75), (2238, .7)]):
            with self.subTest(bands=bands):
                self.assertNotEqual(check_trace("nitrile", bands + [(2960, 1)])["status"], "found")

    def test_interfering_or_weak_nitrile_bands_do_not_assert(self):
        for rival in (1950, 2100, 2280):
            with self.subTest(rival=rival):
                bands = [(2250, .4), (2225, .5), (rival, 1)]
                self.assertFalse(check_trace("nitrile", bands)["findings"])
        self.assertEqual(check_trace("nitrile", [(2250, .02), (2960, 1)])["status"], "possible")

    def test_alkyne_needs_two_credible_bands(self):
        for bands in ([(3330, .7)], [(2120, .2)], [(2225, .2)],
                      [(3330, .7), (2120, .02)], [(3330, .1), (2120, .2)]):
            with self.subTest(bands=bands):
                self.assertNotEqual(check_trace("alkyne", bands + [(2960, 1)])["status"], "found")

    def test_substituted_alkyne_and_acetylene_are_different_ir_controls(self):
        samples = Path(__file__).resolve().parent / "samples" / "nist"
        for name, expected in (("propyne", "found"), ("acetylene", "possible")):
            with self.subTest(name=name):
                axis, trace = peakfind.load_spectrum(samples / (name + ".dx"))
                check = interpret.analyze(axis, trace, opts={"expect": ["alkyne"]})["expected_check"]
                self.assertEqual(check[0]["status"], expected)


if __name__ == "__main__":
    unittest.main()
