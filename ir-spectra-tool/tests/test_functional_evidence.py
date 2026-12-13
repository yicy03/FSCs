"""Regression checks for corroborating bands and competing substitution rules."""
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from irana import interpret, knowledge


def findings(bands):
    return interpret.infer_structure([{"wavenumber": x, "relative": y} for x,y in bands])


class EvidenceTests(unittest.TestCase):
    def test_two_small_features_do_not_establish_an_amide(self):
        bands = [(2950,1),(1645,.025),(1550,.03)]
        self.assertFalse(any(r["topic"]=="secondary amide" for r in findings(bands)))
        pair = [(1650, .8), (1550, .3)]
        for extra in ([], [(3100, .6)], [(3285, .6), (3315, .6)]):
            self.assertFalse(any(r["topic"] == "secondary amide" for r in findings(pair + extra)))
        self.assertTrue(any(r["topic"] == "secondary amide" for r in findings(pair + [(3300, .6)])))

    def test_ester_requires_separate_fingerprint_regions(self):
        def ester(bands):
            return any(r["conclusion"].startswith("Ester candidate:") for r in findings(bands))
        self.assertFalse(ester([(1744,1),(1198,.5),(1191,.4)]))
        self.assertTrue(ester([(1744,1),(1198,.5),(1080,.3)]))

    def test_anhydride_requires_carbonyl_pair(self):
        def supported(others):
            hits=knowledge.lookup(1050,wavenumbers=[1050,*others],relatives={1050:1,**others})
            return any(h["group"]["id"]=="anhydride_co" and h["supported"] for h in hits)
        self.assertFalse(supported({1780:.6}))
        self.assertFalse(supported({1780:.6,1820:.01}))
        self.assertTrue(supported({1780:.6,1820:.65}))

    def test_conflicting_oop_subtypes_are_tentative(self):
        result=findings([(1645,.4),(910,.55),(990,.6),(967,.45)])
        alternatives=[r for r in result if "shared C=C band" in r["conclusion"]]
        self.assertGreaterEqual(len(alternatives),2)
        self.assertTrue(all(r["confidence"]=="low" for r in alternatives))

    # ---- the 58 real NIST spectra exposed three more -------------------
    def test_amide_c_n_stretch_is_not_an_ester_acyl_c_o(self):
        # formamide: C=O 1729, the C-N stretch at 1305 and a band at 1059
        def ester(bands):
            return any(r["conclusion"].startswith("Ester candidate:") for r in findings(bands))
        self.assertFalse(ester([(1729,.8),(1305,.55),(1059,.22)]))

    def test_ester_needs_a_very_strong_acyl_c_o(self):
        # formic acid: the acid C-O at 1214 is a quarter of the carbonyl
        def ester(bands):
            return any(r["conclusion"].startswith("Ester candidate:") for r in findings(bands))
        self.assertFalse(ester([(1748,1),(1214,.25),(1102,.16)]))
        self.assertTrue(ester([(1746,1),(1236,1),(1046,.41)]))

    def test_substitution_pattern_is_never_high(self):
        # one unambiguous pattern (vinyl wag + C=C) is a two-band inference
        # whose first band is shared by several patterns: never a HIGH reading
        result=findings([(1640,.5),(910,.6)])
        vinyl=[r for r in result if r["topic"]=="alkene substitution"]
        self.assertTrue(vinyl)
        self.assertTrue(all(r["confidence"]!="high" for r in vinyl))

    def test_weak_out_of_plane_band_does_not_fix_a_ring_pattern(self):
        # the ring is there, but the out-of-plane bend is at the noise
        bands=[(3025,.5),(1600,.4),(1500,.3),(745,.03),(695,.05)]
        self.assertFalse(any(r["topic"]=="aromatic substitution" for r in findings(bands)))
        # the same ring with a real out-of-plane bend is still read
        bands=[(3025,.5),(1600,.4),(1500,.3),(745,.4),(695,.3)]
        self.assertTrue(any(r["topic"]=="aromatic substitution" for r in findings(bands)))

    def test_overtone_needs_a_real_partner_band(self):
        # The knowledge base puts a floor on the PARTNER band of the overtone
        # (requires_min_relative 0.15: the vinyl wag is one of the strongest
        # bands in a spectrum). The floor has to be applied: a noise band near
        # 900 cm^-1 must not turn a carbonyl envelope into an overtone.
        weak=findings([(1739,1.0),(902,.05)])
        self.assertFalse(any(r["topic"]=="overtone check" for r in weak))
        # a real vinyl wag still gives its overtone
        real=findings([(1820,.3),(910,.8)])
        self.assertTrue(any(r["topic"]=="overtone check" for r in real))

    def test_a_band_at_the_noise_does_not_place_a_methyl(self):
        # the policy floor: a band at or under the noise cannot establish a
        # group on its own, and the methyl reading rests on one band
        # (chlorobenzene: a 1376 cm^-1 band at relative 0.045, no methyl)
        weak=findings([(1376,.045),(2960,1.0)])
        self.assertFalse(any(r["topic"]=="methyl position" for r in weak))
        # a real umbrella band still places it
        real=findings([(1378,.4),(2960,1.0)])
        self.assertTrue(any(r["topic"]=="methyl position" for r in real))

if __name__=="__main__":
    unittest.main()
