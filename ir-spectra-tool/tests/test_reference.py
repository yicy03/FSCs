"""The quick-reference view, the vibration field and the fingerprint principle.

The teaching charts print one row per band as group / vibration / range /
intensity key. These checks make sure the tool carries all four, that the
table is the knowledge base itself (so it cannot drift from the reading), and
that the fingerprint-region principle is stated where the walkthrough is.
"""
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from irana import knowledge

VOCABULARY = {
    "stretch", "asymmetric stretch", "symmetric stretch", "bend",
    "out-of-plane bend", "wag", "rock", "torsion", "ring vibration",
    "sum tone", "overtone", "coupled stretch and bend", "artifact",
}


class VibrationTests(unittest.TestCase):
    def test_every_group_names_the_vibration_it_prints(self):
        for g in knowledge.GROUPS:
            self.assertIn(g.get("vibration"), VOCABULARY, g["id"])

    def test_the_field_does_not_contradict_the_band_name(self):
        # the books name the vibration in the band name itself
        for g in knowledge.GROUPS:
            name = g["name"].lower()
            vib = g["vibration"]
            if "ring" in name:
                # a ring mode may be named for the bond that moves most
                # (aromatic ring C-C stretch) while the group as a whole is
                # a ring vibration
                self.assertIn(vib, ("ring vibration", "bend", "out-of-plane bend",
                                    "stretch"), g["id"])
                continue
            if "stretch" in name and "bend" not in name and "wag" not in name:
                self.assertIn("stretch", vib, g["id"])
            if "wag" in name and "sum tone" not in name:
                self.assertIn(vib, ("wag", "out-of-plane bend"), g["id"])
            if "rocking" in name:
                self.assertEqual(vib, "rock", g["id"])
            if "scissoring" in name or "deformation" in name or "bend" in name:
                if "out-of-plane" not in name and "wag" not in name:
                    self.assertIn(vib, ("bend", "ring vibration"), g["id"])

    def test_the_two_bands_the_charts_add_are_not_invented(self):
        # the charts print a haloalkane C-H wag and an aliphatic amine C-N
        # stretch. Mayo Ch. 2 calls the wag a fingerprint vibration, not a
        # group frequency, and neither book prints a C-N range for amines,
        # so the knowledge base must NOT carry a made-up window for either.
        ids = {g["id"] for g in knowledge.GROUPS}
        self.assertNotIn("haloalkane_ch_wag", ids)
        self.assertNotIn("amine_cn", ids)


class ReferenceTableTests(unittest.TestCase):
    def test_one_row_per_group(self):
        rows = knowledge.reference_table("ir")
        self.assertEqual(sorted(r["id"] for r in rows),
                         sorted(g["id"] for g in knowledge.GROUPS
                                if g.get("spectrum", "ir") == "ir"))
        self.assertNotIn("arom_v12_raman", {r["id"] for r in rows})

    def test_rows_run_from_the_high_wavenumber_end_down(self):
        tops = [max(r["hi"] for r in row["ranges"])
                for row in knowledge.reference_table("ir")]
        self.assertEqual(tops, sorted(tops, reverse=True))

    def test_every_row_is_the_engine_range(self):
        by_id = {g["id"]: g for g in knowledge.GROUPS}
        for row in knowledge.reference_table("ir"):
            group = by_id[row["id"]]
            self.assertEqual(len(row["ranges"]), len(group["ranges"]), row["id"])
            for shown, real in zip(row["ranges"], group["ranges"]):
                self.assertEqual(shown["lo"], min(real["lo"], real["hi"]))
                self.assertEqual(shown["hi"], max(real["lo"], real["hi"]))
                self.assertEqual(shown["tolerance"], real.get("tolerance", 0))
                self.assertEqual(shown["source"],
                                 real.get("source") or group.get("source", ""))

    def test_the_key_is_the_intensity_word(self):
        cases = {"vvs": "S", "vs": "S", "s": "S", "m-s": "S", "s-m": "S",
                 "m": "M", "m-w": "W", "w-m": "W", "w": "W", "vw": "W",
                 "w-vw": "W", "b": "B"}
        for word, key in cases.items():
            self.assertEqual(knowledge.KEY_MAP[word], key)
        for row in knowledge.reference_table("ir"):
            for r in row["ranges"]:
                self.assertEqual(r["key"],
                                 knowledge.KEY_MAP.get(r["stated_intensity"], ""))

    def test_a_region_is_flagged(self):
        for row in knowledge.reference_table("ir"):
            for r in row["ranges"]:
                self.assertEqual(
                    r["region"], (r["hi"] - r["lo"]) > knowledge.MAX_GROUP_WIDTH)

    def test_the_range_text_is_readable(self):
        by_id = {g["id"]: g for g in knowledge.GROUPS}
        row = next(r for r in knowledge.reference_table("ir") if r["id"] == "ch_sp3")
        self.assertEqual([r["text"] for r in row["ranges"]],
                         ["2960 +/- 25", "2925 +/- 25", "2870 +/- 25", "2850 +/- 25"])
        row = next(r for r in knowledge.reference_table("ir") if r["id"] == "nh_stretch")
        wide = [r for r in row["ranges"] if r["lo"] != r["hi"]]
        self.assertTrue(wide)
        self.assertTrue(all("-" in r["text"] for r in wide))


class FingerprintPrincipleTests(unittest.TestCase):
    def test_the_regions_carry_the_principle(self):
        regions = knowledge.KB["regions"]
        self.assertIn("principle", regions)
        self.assertIn("boundary_note", regions)
        text = regions["principle"].lower()
        for word in ("fingerprint", "compare", "absence", "chance", "1500"):
            self.assertIn(word, text)
        self.assertIn("1500", regions["boundary_note"])
        self.assertIn("1300", regions["boundary_note"])

    def test_the_notes_carry_no_apostrophe(self):
        # the wording audit reads an apostrophe as the start of a quotation
        regions = knowledge.KB["regions"]
        self.assertNotIn("'", regions["principle"])
        self.assertNotIn("'", regions["boundary_note"])


class CliReferenceTests(unittest.TestCase):
    def test_the_command_prints_the_table(self):
        root = Path(__file__).resolve().parents[1]
        out = subprocess.run([sys.executable, "-m", "irana.cli", "reference"],
                             capture_output=True, text=True, cwd=str(root))
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertIn("vibration", out.stdout)
        self.assertIn("O-H stretch", out.stdout)
        self.assertIn("fingerprint", out.stdout.lower())

    def test_the_command_prints_json(self):
        root = Path(__file__).resolve().parents[1]
        out = subprocess.run([sys.executable, "-m", "irana.cli", "reference", "--json"],
                             capture_output=True, text=True, cwd=str(root))
        self.assertEqual(out.returncode, 0, out.stderr)
        import json
        rows = json.loads(out.stdout)
        self.assertEqual(rows, knowledge.reference_table("ir"))


if __name__ == "__main__":
    unittest.main()
