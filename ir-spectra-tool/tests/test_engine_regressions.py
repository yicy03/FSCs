"""Counterexamples to scoring and structural inference, independent of JS parity."""
import json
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
        # Mayo Ch. 8 I.D.3: a tertiary amide has neither N-H nor amide
        # II, so its C=O band alone cannot be confirmed - and the band
        # alone is only a POSSIBLE reading.  The partner it DOES have is
        # the C-N stretch, so the range asks for that.
        self.assertTrue(tertiary["broad"])
        self.assertIn("needs_also", tertiary)
        self.assertEqual(tertiary["needs_also"], [[1200, 1300]])

    def test_overtone_is_local_and_needs_the_correct_fundamental(self):
        self.assertIn("needs_also", candidate([1825], "oop_overtone"))
        self.assertTrue(candidate([1780, 890], "oop_overtone")["broad"])
        self.assertFalse(candidate([(1780, .2), (890, .7)], "oop_overtone")["broad"])
        self.assertIn("vinylidene", candidate([(1780, .2), (890, .7)], "oop_overtone")["note"])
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
        self.assertFalse(any("acid halide" in s for s in topic("carbonyl type", (1825, .2), (910, .7))))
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
        # Mayo Ch. 9 III.B.5 gives the p-nitrotoluene answer: 1515 cm^-1 is
        # the antisymmetric NO2 stretch and 1300 cm^-1 the symmetric one.
        # The test used to include a 1650 cm^-1 band, which the book does
        # NOT give for that compound - and 1650 is an amide band, so it
        # blocks the nitro reading (Mayo Ch. 8 I.A).  The band's own pair is
        # what identifies the group.
        self.assertTrue(topic("nitrogen oxygen", 1515, 1300))
        before = [list(a["structure_notes"]) for a in assignments]
        interpret.infer_structure(observed, assignments)
        self.assertEqual(before, [a["structure_notes"] for a in assignments])

    def test_strict_divider_and_configurable_structural_tolerance(self):
        # 3000 cm^-1 is the dividing line between an sp/sp2 C-H stretch and
        # an sp3 one, but "below 3000" is not by itself evidence of an sp3
        # C-H. The aliphatic stretches are 2960, 2925, 2870 and 2850 and
        # they overlap into one envelope (Ch. 2 Table 2.1); the knowledge
        # base puts the sp3 C-H group at 2850-2985 and reads 2999.5 as an
        # O-H. A band just under 3000 is therefore not alkyl evidence.
        for bands in ([3000], [2999.5], [3000.5], [2998, 3000]):
            self.assertFalse(topic("hybridisation", *bands))
        self.assertFalse(topic("hybridisation", 2999.5, 3000.5))
        self.assertTrue(topic("hybridisation", 2999.5, 3000.5, 2930))
        self.assertTrue(topic("hybridisation", 3300, 2120, 2930))
        self.assertFalse(topic("hybridisation", 3300, 2930))
        # the dividing line itself: a band just under 3000 that IS inside
        # the aliphatic envelope is reported as the sp3 side
        self.assertIn("2930", topic("hybridisation", 2999.999, 3000.001, 2930)[0])
        self.assertFalse(topic("secondary amide", 3300, 1645, 1527, tol=1))
        self.assertTrue(topic("secondary amide", 3300, 1645, 1527, tol=6))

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


class SignalsAndBuild(unittest.TestCase):
    def test_file_reader_keeps_calibration_and_comments(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "sample.dx"
            path.write_text("##XYDATA=(XY..XY)\n1000, 1 $$ inline\n$$ between rows\n1001, 2\n##END=\n")
            axis, values = peakfind.load_spectrum(path)
            self.assertEqual((axis.tolist(), values.tolist()), ([1001, 1000], [2, 1]))

    def test_file_reader_reads_packed_data(self):
        """PACKED JCAMP DATA MUST BE READ, not rejected.

        `##XYDATA=(X++(Y..Y))` stores one X per line followed by several Y
        values.  NIST, most instruments and every Coblentz card use it, so
        refusing it made real published spectra unreadable.  The reader now
        expands the row into one (X,Y) pair per Y value.
        """
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "packed.dx"
            path.write_text(
                "##XYDATA=(X++(Y..Y))\n"
                "1000 1 2 3\n"
                "999 4 5\n")
            axis, values = peakfind.load_spectrum(path)
            # five Y values; the X of the second row steps by ##DELTAX
            self.assertEqual(len(axis), 5)
            self.assertEqual(values.tolist(), [1, 2, 3, 4, 5])
            self.assertEqual(axis[0], 1000)

    def test_file_reader_applies_the_x_factors(self):
        """##XFACTOR scales the STORED X values, while ##FIRSTX and ##DELTAX
        are already in the final units; a MICROMETERS axis is a wavelength
        axis and must become 10000/lambda."""
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "scaled.dx"
            path.write_text(
                "##XFACTOR=0.5\n##DELTAX=2\n##FIRSTX=1000\n##LASTX=1004\n"
                "##XYDATA=(..Y)\n1\n2\n3\n")
            axis, values = peakfind.load_spectrum(path)
            # the reader sorts by DECREASING wavenumber, so the values come
            # back in the opposite order to the file
            self.assertEqual(axis.tolist(), [1004.0, 1002.0, 1000.0])
            self.assertEqual(values.tolist(), [3.0, 2.0, 1.0])

            stored = Path(tmp) / "stored.dx"
            stored.write_text(
                "##XFACTOR=0.5\n##XYDATA=(XY..XY)\n2000 1\n2002 2\n")
            axis, _ = peakfind.load_spectrum(stored)
            self.assertEqual(axis.tolist(), [1001.0, 1000.0])

            micron = Path(tmp) / "micron.dx"
            micron.write_text(
                "##XUNITS=MICROMETERS\n##XFACTOR=1\n##DELTAX=1\n##FIRSTX=2\n"
                "##LASTX=4\n##XYDATA=(..Y)\n1\n2\n3\n")
            axis, _ = peakfind.load_spectrum(micron)
            self.assertEqual(axis.tolist(), [5000.0, 3333.3333333333335, 2500.0])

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

    def test_browser_assembly_is_built_from_current_sources(self):
        # Generated, ignored files are not source inputs. Stage the real build
        # in /tmp so this contract also works on a clean checkout.
        build = ROOT / "build"
        with tempfile.TemporaryDirectory() as tmp, patch.object(make_browser_build, "OUT", tmp), patch.object(assemble_html, "BUILD", tmp):
            make_browser_build.main()
            staged = Path(tmp)
            kb_source = (staged / "IRANA-KB.js").read_text()
            self.assertTrue(kb_source.endswith(make_browser_build.render_engine()))
            # The standalone data file is a BYTE COPY of the source knowledge
            # base, so it cannot drift - but its formatting is the source
            # file's, not json.dump()'s.  Compare the CONTENT, not the bytes.
            self.assertEqual(json.loads((staged / "irana-kb.json").read_text()),
                             knowledge.KB)
            engine_source = (build / "IRANA-engine.js").read_text()
            (staged / "IRANA-engine.js").write_text(engine_source)
            output = staged / "app.html"
            with patch.object(sys, "argv", ["assemble_html.py", "--out", str(output),
                                           "--template", str(build / "template.html")]):
                assemble_html.main()  # Includes node --check of every script.
            expected = (build / "template.html").read_text().replace("/*__IRANA_KB__*/", kb_source)
            expected = expected.replace("/*__IRANA_ENGINE__*/", engine_source)
            for marker, content in assemble_html.figure_assets().items():
                self.assertEqual(expected.count(marker), 1)
                expected = expected.replace(marker, content)
            expected = expected.replace('<html lang="en">', '<html lang="zh-CN">', 1)
            self.assertEqual(output.read_text(), expected)

    def test_default_assembly_targets_the_shipped_app(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(make_browser_build, "OUT", tmp), patch.object(assemble_html, "BUILD", tmp):
            staging = Path(tmp)
            make_browser_build.main()
            (staging / "IRANA-engine.js").write_text((ROOT / "build/IRANA-engine.js").read_text())
            with patch.object(assemble_html, "HERE", str(staging / "tool")), patch.object(
                    sys, "argv", ["assemble_html.py", "--template", str(ROOT / "build/template.html")]):
                assemble_html.main()
                cn = (staging / "IR-Interpretation.html").read_text()
                en = (staging / "IR-Interpretation-EN.html").read_text()
                self.assertIn('<html lang="zh-CN">', cn)
                self.assertEqual(en, cn.replace('<html lang="zh-CN">', '<html lang="en">', 1))
            template = staging / "missing-marker.html"
            template.write_text("<html></html>")
            with patch.object(sys, "argv", ["assemble_html.py", "--template", str(template)]), self.assertRaises(SystemExit):
                assemble_html.main()


if __name__ == "__main__":
    unittest.main()
