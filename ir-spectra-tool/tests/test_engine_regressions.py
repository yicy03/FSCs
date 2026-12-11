"""Counterexamples to scoring and structural inference, independent of JS parity."""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from irana import interpret, knowledge, minerals, peakfind
import make_browser_build
import assemble_html


def shipped_html():
    """The single-file app, wherever it sits relative to the tool directory.

    In the repository the tool lives in ir-spectra-tool/ and the app is
    written to the repository root; when the tool is unpacked on its own
    the app sits next to it. Accept either layout.
    """
    for candidate in (ROOT / "IR-Interpretation.html", ROOT.parent / "IR-Interpretation.html"):
        if candidate.is_file():
            return candidate
    raise AssertionError("IR-Interpretation.html not found next to %s or in %s"
                         % (ROOT, ROOT.parent))


def peaks(*bands):
    return [dict(wavenumber=band[0], relative=band[1]) if isinstance(band, tuple)
            else dict(wavenumber=band, relative=0.7) for band in bands]


def candidate(bands, group, spectrum="ir"):
    assignment = interpret.assign_bands(peaks(*bands), spectrum=spectrum)[0]
    return next(c for c in assignment["candidates"] if c["group_id"] == group)


def readings(*bands, **kwargs):
    return interpret.infer_structure(peaks(*bands), **kwargs)


def topic(name, *bands, **kwargs):
    return [f["conclusion"] for f in readings(*bands, **kwargs) if f["topic"] == name]


class Scoring(unittest.TestCase):
    def test_range_order_and_effective_width(self):
        wide = dict(lo=200, hi=100, tolerance=11)
        narrow = dict(lo=200, hi=100, tolerance=10)
        for ranges in ([wide, narrow], [narrow, wide]):
            with patch.object(knowledge, "GROUPS", [dict(id="new", ranges=ranges)]):
                hit, = knowledge.lookup(150)
                self.assertIs(hit["range"], narrow)
                self.assertFalse(hit["broad"])
        with patch.object(knowledge, "GROUPS", [dict(id="new", ranges=[wide])]):
            hit, = knowledge.lookup(150)
            self.assertTrue(hit["broad"] and hit["region_only"])
        self.assertIn("CH2 symmetric", next(h["range"]["note"] for h in knowledge.lookup(2850)
                                            if h["group"]["id"] == "ch_sp3"))

    def test_partner_windows_require_distinct_other_peaks(self):
        group = dict(id="new", ranges=[dict(lo=100, hi=100, requires=[[102, 100], [102, 102]])])
        with patch.object(knowledge, "GROUPS", [group]):
            for bands in ([100], [100, 102, 102], [101, 102]):
                hit, = knowledge.lookup(100, wavenumbers=bands)
                self.assertEqual(hit["supported"], bands == [101, 102])

    def test_new_group_needs_no_registry_and_invalid_prior_is_diagnosed(self):
        group = dict(id="new", name="new mode", ranges=[dict(lo=2000, hi=2000)])
        with patch.object(knowledge, "GROUPS", [group]):
            self.assertFalse(candidate([2000], "new")["broad"])
            self.assertFalse(topic("overtone check", 910, 1820))
            group["commonness"] = 0
            with self.assertRaisesRegex(ValueError, "commonness.*new"):
                knowledge.lookup(2000)

    def test_reciprocal_carboxylate_and_nitro(self):
        for group, wn, partner in (("carboxylate", 1580, 1360), ("carboxylate_sym", 1360, 1578),
                                   ("nitro_asym", 1515, 1335), ("nitro_sym", 1335, 1515)):
            self.assertIn("needs_also", candidate([wn], group))
            self.assertNotIn("needs_also", candidate([wn, partner], group))

    def test_corroborated_groups_can_explain_multiple_bands(self):
        for bands, expected in (([1740, 1240], ["carbonyl", "ester_co"]),
                                ([1650, 1570, 3300], ["amide_I", "amide_II", "nh_stretch"]),
                                ([1670, 1625, 3400], ["amide_I", "amide_II", "nh_stretch"]),
                                ([3000, 1710, 2600], ["oh_stretch", "carbonyl"])):
            for result, group in zip(interpret.assign_bands(peaks(*bands)), expected):
                self.assertEqual([c["group_id"] for c in result["candidates"] if not c["broad"]], [group])
        self.assertIn("needs_also", candidate([3000, 1710], "oh_stretch"))
        self.assertNotIn("needs_also", candidate([3520, 1715], "oh_stretch"))
        tertiary = candidate([1630], "amide_I")
        self.assertTrue(tertiary["broad"])
        self.assertNotIn("needs_also", tertiary)

    def test_overtone_is_local_and_needs_the_correct_fundamental(self):
        self.assertIn("needs_also", candidate([1825], "oop_overtone"))
        self.assertFalse(candidate([1780, 890], "oop_overtone")["broad"])
        self.assertIn("vinylidene", candidate([1780, 890], "oop_overtone")["note"])
        def carbonyl_score(others):
            return next(h["score"] for h in knowledge.lookup(1715, wavenumbers=others) if h["group"]["id"] == "carbonyl")
        self.assertEqual(carbonyl_score([1715]), carbonyl_score([1715, 910, 1820]))

    def test_mode_specific_intensity_and_cautions(self):
        self.assertTrue(candidate([1050], "siloxane")["unreliable"])
        self.assertTrue(candidate([530], "ss")["unreliable"])
        self.assertNotIn("unreliable", candidate([530], "ss", "raman"))
        ir = candidate([2195], "cc_triple")
        raman = candidate([2195], "cc_triple", "raman")
        self.assertEqual((ir["stated_intensity"], raman["stated_intensity"]), ("vw", "vs"))
        self.assertEqual(knowledge.intensity_rank("m-s"), 4)
        self.assertEqual(interpret._strength_label(1, ""), "strong")
        self.assertFalse(candidate([667], "cc_triple_bend")["raman_strong"])


class StructuralRules(unittest.TestCase):
    def test_no_self_support_for_acid_amide_or_aromatic(self):
        self.assertFalse(topic("alcohol type", 2600, 1710))
        self.assertFalse(any("acid" in text for text in topic("carbonyl type", 2950, 1715)))
        self.assertFalse(any("primary amide" in f["conclusion"] for f in readings(1628)))
        self.assertFalse(topic("aromatic substitution", 765))
        self.assertIn("ortho", topic("aromatic substitution", 765, 1600)[0])
        self.assertIn("monosubstituted", topic("aromatic substitution", 765, 700, 1600)[0])
        self.assertNotIn("1,2,4-", topic("aromatic substitution", 805, 1600)[0])

    def test_anhydride_evidence_and_local_alkene_suppression(self):
        self.assertFalse(any("anhydride" in f["conclusion"].lower() for f in readings(1846)))
        self.assertTrue(any("Possible acid halide" in s for s in topic("carbonyl type", 1825)))
        self.assertFalse(any("acid halide" in s for s in topic("carbonyl type", 1825, 910)))
        self.assertTrue(topic("carbonyl type", 1846, 1066))
        self.assertTrue(any("doublet" in s for s in topic("carbonyl type", 1846, 1750)))
        self.assertTrue(topic("alkene", 1740, 1240, 1647, 910))
        self.assertFalse(topic("alkene", 1650, 1550, 3300))

    def test_only_participating_bands_get_accepted_notes(self):
        observed = peaks(1650, 1550, 1350, 3300, 1600, 765, 700)
        assignments = interpret.assign_bands(observed)
        findings = interpret.infer_structure(observed, assignments)
        texts = {f["conclusion"] for f in findings}
        for assignment in assignments:
            for note in assignment["structure_notes"]:
                self.assertIn(note["then"], texts)
                self.assertIn(assignment["wavenumber"], note["bands"])
        self.assertTrue(topic("nitrogen oxygen", 1650, 1550, 1515, 1300))
        before = [list(a["structure_notes"]) for a in assignments]
        interpret.infer_structure(observed, assignments)
        self.assertEqual(before, [a["structure_notes"] for a in assignments])

    def test_strict_divider_and_configurable_structural_tolerance(self):
        for bands in ([3000], [2999.5], [3000.5], [2998, 3000]):
            self.assertFalse(topic("hybridisation", *bands))
        self.assertTrue(topic("hybridisation", 2999.5, 3000.5))
        self.assertTrue(topic("hybridisation", 3300, 2120, 2930))
        self.assertFalse(topic("hybridisation", 3300, 2930))
        self.assertIn("2999.999", topic("hybridisation", 2999.999, 3000.001)[0])
        self.assertFalse(topic("secondary amide", 1645, 1527, tol=1))
        self.assertTrue(topic("secondary amide", 1645, 1527, tol=6))

    def test_strength_and_band_counts(self):
        self.assertFalse(topic("strength and shape", 1100))
        self.assertTrue(topic("strength and shape", 1100, 1250))
        self.assertFalse(topic("strength and shape", 1100, (1250, .1)))
        self.assertFalse(topic("organic vs inorganic", 2920))
        self.assertFalse(topic("strength and shape", (1630, .1), 3350))
        self.assertTrue(candidate([(1700, .1)], "carbonyl")["broad"])
        self.assertFalse(topic("carbonyl type", (1700, .1)))
        self.assertFalse(topic("amine type", 3450, 1610))
        self.assertTrue(topic("amine type", 3450, 3360, 1610))
        self.assertFalse(any(s.startswith("a tert-butyl") for s in topic("alkyl composition", 1395, 1365)))
        self.assertTrue(any(s.startswith("a tert-butyl") for s in topic("alkyl composition", (1395, .2), 1365)))

    def test_rule_witnesses_and_confidence(self):
        rule = dict(bands=[[1650, 1650]], max_relative=.2)
        ok, matched = interpret._rule_matches(rule, peaks((1651, .1), (1650, .8)))
        self.assertTrue(ok)
        self.assertEqual(matched, [peaks((1651, .1))])
        rule = dict(strong_band=[[750, 770]], support=[[690, 710]], min_relative=.5)
        self.assertFalse(interpret._rule_matches(rule, peaks(765))[0])
        self.assertFalse(interpret._rule_matches(rule, peaks((765, .1), 705))[0])
        self.assertFalse(any(f["confidence"] == "high" for f in readings(1650)))


class TextbookCounterexamples(unittest.TestCase):
    def test_aldehyde_with_masked_upper_component(self):
        # Mayo p. 62; Thompson Fig. 2.18. The weak lower C-H leg matters.
        for bands in [[(2714, .08), 1724], [(2825, .15), (2714, .08), 1724]]:
            self.assertTrue(any("Aldehyde candidate" in f["conclusion"] for f in readings(*bands)))
        for bands in [(1724,), (2825, 2714), (2825, 1724)]:
            self.assertFalse(any("Aldehyde candidate" in f["conclusion"] for f in readings(*bands)))
        self.assertTrue(candidate([2714], "aldehyde_CH")["broad"])

    def test_nakamoto_cp_carbonyls(self):
        for bands in [(1975, 1933, 1801, 1766), (1956, 1935, 1769, 1755),
                      (1998, 1954, 1810, 1777)]:
            self.assertTrue(topic("metal carbonyl", *bands))
            for i, assignment in enumerate(interpret.assign_bands(peaks(*bands))):
                primary = [c["group_id"] for c in assignment["candidates"] if not c["broad"]]
                self.assertEqual(primary, ["cp_co_terminal" if i < 2 else "cp_co_bridging"])
        for bands in [(1954,), (1810, 1777), (1825, 1750), (1954, 1954)]:
            self.assertFalse(topic("metal carbonyl", *bands))
        self.assertFalse(topic("metal carbonyl", 1954, 1781, spectrum="raman"))
        self.assertTrue(candidate([1954, 1781], "cp_co_terminal")["broad"])

    def test_overlap_and_unmeasured_windows(self):
        hits = readings(1550, 1355)
        self.assertTrue(any("Overlapping carboxylate and nitro" in f["conclusion"] for f in hits))
        self.assertFalse(any(f["confidence"] == "high" for f in hits))
        self.assertFalse(topic("strength and shape", (1630, .1), coverage=(1000, 1800)))
        walk = interpret.region_walkthrough(peaks(1640), [], coverage=(1500, 1800))
        self.assertTrue(any(r["summary"] == "outside the measured range" for r in walk))
        self.assertTrue(any("partial coverage" in r["summary"] for r in walk if r["bands"]))

    def test_width_and_assignment_on_broad_hydrogen_bonded_envelope(self):
        x = np.arange(2000, 4001, dtype=float)
        y = np.exp(-4*np.log(2)*((x-3330)/300)**2)
        res = interpret.analyze(x, y, orientation="absorbance")
        assignment, = res["assignments"]
        self.assertAlmostEqual(assignment["shape"]["width"], 300, places=1)
        self.assertTrue(next(c for c in assignment["candidates"] if c["group_id"] == "ch_sp")["broad"])

    def test_jcamp_axis_ordinate_and_scale(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "calibrated.dx"
            path.write_text("##XUNITS=MICROMETERS\n##XFACTOR=0.1\n##YFACTOR=0.5\n"
                            "##YUNITS=%TRANSMITTANCE\n##XYPOINTS=(XY..XY)\n50 180\n60 100\n70 180\n")
            x, y, peaks_, orientation = peakfind.load_and_find(path)
            np.testing.assert_allclose(x, [2000, 10000/6, 10000/7])
            self.assertEqual((orientation, y.tolist()), ("transmittance", [90, 50, 90]))
            self.assertEqual(peaks_[0]["ordinate"], 50)
            with self.assertRaisesRegex(ValueError, "Raman shift"):
                peakfind.load_spectrum(path, raman=True)
            path.write_text(path.read_text().replace("MICROMETERS", "SECONDS"))
            with self.assertRaisesRegex(ValueError, "XUNITS"):
                peakfind.load_spectrum(path)


class SignalsAndBuild(unittest.TestCase):
    def test_file_reader_keeps_calibration_and_comments(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "sample.dx"
            path.write_text("##XYDATA=(XY..XY)\n1000, 1 $$ inline\n$$ between rows\n1001, 2\n##END=\n")
            axis, values = peakfind.load_spectrum(path)
            self.assertEqual((axis.tolist(), values.tolist()), ([1001, 1000], [2, 1]))
            path.write_text("##XYDATA=(X++(Y..Y))\n1000 1 2 3\n")
            with self.assertRaisesRegex(ValueError, "packed"):
                peakfind.load_spectrum(path)

    def test_shared_region_boundary_is_walked_once(self):
        walk = interpret.region_walkthrough(peaks(2500, 1500, 910), [])
        self.assertEqual([b["wavenumber"] for r in walk for b in r["bands"]], [2500, 1500, 910])

    def test_transmittance_and_shape_use_the_target_not_its_neighbour(self):
        axis = np.arange(1500, 1601, dtype=float)
        signal = np.maximum(0, 1 - abs(axis - 1550) / 4) + 2 * np.maximum(0, 1 - abs(axis - 1561) / 5)
        shape = interpret.measure_shape(axis, signal, 1550)
        self.assertAlmostEqual(shape["width"], 4)
        self.assertEqual(shape, interpret.measure_shape(axis[::-1], 90 - signal[::-1], 1550))
        self.assertEqual(len(peakfind.find_peaks(axis, 90-signal, prominence=.1)), 2)
        self.assertEqual(peakfind.find_peaks(axis, signal, prominence=3), [])
        with patch.object(peakfind, "_scipy_find_peaks", None), self.assertRaises(ImportError):
            peakfind.find_peaks(axis, signal)

    def test_raman_cross_check_uses_lines_not_axis_coverage(self):
        self.assertEqual(interpret.raman_notes([]), [])
        self.assertFalse(interpret.raman_notes(peaks(1800)))
        self.assertIn("C=C stretch", interpret.raman_notes(peaks(1647))[0])
        self.assertTrue(any("strong in both" in note for note in interpret.raman_notes(peaks(2250))))

    def test_one_mineral_peak_is_one_reference_bin(self):
        self.assertEqual(minerals._bands_present(peaks(1415, 1414)), {1410})
        self.assertFalse(minerals.identify(peaks(1415)))
        with patch.dict(minerals.PATTERNS, {"synthetic": {"patterns": [
                {"windows": [[100, 110], [105, 115]], "margin": .9}]}}):
            self.assertEqual(minerals._match_patterns(peaks(106), "synthetic"), ([], 0))

    def test_shipped_browser_is_built_from_current_sources(self):
        build = ROOT / "build"
        with tempfile.TemporaryDirectory() as tmp, patch.object(make_browser_build, "OUT", tmp):
            make_browser_build.main()
            for filename in ("irana-kb.json", "IRANA-KB.js"):
                self.assertEqual((build / filename).read_bytes(), (Path(tmp) / filename).read_bytes())
        html = (build / "template.html").read_text().replace("/*__IRANA_KB__*/", (build / "IRANA-KB.js").read_text())
        html = html.replace("/*__IRANA_ENGINE__*/", (build / "IRANA-engine.js").read_text())
        self.assertTrue(html == shipped_html().read_text(), "standalone HTML is stale")

    def test_default_assembly_targets_the_shipped_app(self):
        with tempfile.TemporaryDirectory() as tmp:
            staging = Path(tmp)
            with patch.object(assemble_html, "HERE", str(staging / "tool")), patch.object(
                    sys, "argv", ["assemble_html.py", "--template", str(ROOT / "build/template.html")]):
                assemble_html.main()
                self.assertTrue((staging / "IR-Interpretation.html").is_file())
            template = staging / "missing-marker.html"
            template.write_text("<html></html>")
            with patch.object(sys, "argv", ["assemble_html.py", "--template", str(template)]), self.assertRaises(SystemExit):
                assemble_html.main()


if __name__ == "__main__":
    unittest.main()
