"""Real-spectrum HTTP regressions for optional class checks (R2 evidence records)."""
import hashlib
import json
from pathlib import Path
import re
import subprocess
from threading import Thread
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from irana import interpret
from irana.server import Handler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = ROOT / "tests/samples/nist"
BASELINE = {
    "urea": "3a1fceff876a37ac88f280adc94f600e5c446b99fde92594d43e5a3e2d56f05c",
    # The earlier snapshot included a false high-confidence sp2/sp3 C-H finding.
    "acetonitrile": "796c19de3d48f3ad4400bd6ddae26ece901387cf6afed0f7f13737ceef8a8b70",
}
AMIDE_WINDOWS = ["1135-1165", "1200-1300", "1310-1340", "1620-1650",
                 "1620-1700", "1630-1700", "3200-3300", "3310-3420"]


class ServerExpectTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(thread.join)
        cls.addClassCleanup(server.shutdown)
        cls.url = f"http://127.0.0.1:{server.server_port}"

    def upload(self, name, *expects):
        source = SAMPLES / (name + ".dx")
        parts = [f'Content-Disposition: form-data; name="spectrum"; filename="{source.name}"\r\n\r\n'.encode()
                 + source.read_bytes()]
        parts.extend(b'Content-Disposition: form-data; name="expect"\r\n\r\n' + value.encode()
                     for value in expects)
        boundary = b"--IRANA-expect-test"
        body = b"".join(boundary + b"\r\n" + part + b"\r\n" for part in parts) + boundary + b"--\r\n"
        request = Request(self.url + "/api/analyze", data=body, headers={
            "Content-Type": "multipart/form-data; boundary=IRANA-expect-test"})
        with urlopen(request, timeout=30) as response:
            return response.read()

    def test_absent_and_empty_expect_match_original_response_bytes(self):
        for name, digest in BASELINE.items():
            with self.subTest(name=name):
                raw = self.upload(name)
                if name == "acetonitrile":
                    self.assertNotIn("hybridisation", [f["topic"] for f in json.loads(raw)["findings"]])
                self.assertEqual(hashlib.sha256(raw).hexdigest(), digest)
                self.assertEqual(json.loads(raw)["expected_check"], [])
                self.assertEqual(self.upload(name, ""), raw)

    def test_catalog_and_multiple_selections(self):
        with urlopen(self.url + "/api/classes", timeout=10) as response:
            self.assertEqual(json.load(response), {key: {"label": spec["label"], "needs": spec["needs"]}
                                                  for key, spec in interpret.expected_classes().items()})
        checks = json.loads(self.upload("urea", "amide, nitrile,amide"))["expected_check"]
        self.assertEqual([check["class"] for check in checks], ["amide", "nitrile"])

    def test_invalid_selections_are_not_silently_dropped(self):
        for fields, message in [(("amide,no_such_class",), "no_such_class"),
                                (("amide,",), "unknown expect class"),
                                (("amide", "nitrile"), "repeated expect")]:
            with self.subTest(fields=fields), self.assertRaises(HTTPError) as caught:
                self.upload("urea", *fields)
            with caught.exception as response:
                self.assertEqual(response.code, 400)
                self.assertIn(message, json.load(response)["error"])

    def test_real_spectra_match_single_page(self):
        page = ROOT / "IR-Interpretation.html"
        if not page.exists():
            page = ROOT.parent / page.name
        scripts = re.findall(r"<script>(.*?)</script>", page.read_text(), re.S)
        engine = "\n".join(scripts[:-1])
        for name, expected in [("urea", "amide"), ("acetonitrile", "nitrile")]:
            with self.subTest(name=name):
                check, = json.loads(self.upload(name, expected))["expected_check"]
                script = engine + '''
const [file, key] = process.argv.slice(2);
const {x, y} = parseSpectrum(require("fs").readFileSync(file, "utf8"), file);
const result = analyzeSpectrum(x, y, "ir", 6, null, {auto_abs:true, expect:[key]});
process.stdout.write(JSON.stringify(result.expected_check[0]));'''
                single = json.loads(subprocess.check_output(
                    ["node", "-", str(SAMPLES / (name + ".dx")), expected], input=script, text=True))
                self.assertEqual(check["status"], "band" if name == "urea" else "indeterminate")
                for field in ("class", "status", "missing", "evidence"):
                    self.assertEqual(check[field], single[field], field)
                if name == "urea":
                    self.assertEqual(check["missing"], AMIDE_WINDOWS)
                    self.assertEqual([(round(band["wavenumber"]), band["name"]) for band in check["evidence"]],
                                     [(1710, "Amide I (C=O stretch of an amide)"),
                                      (1608, "NH2 scissoring (primary amine)")])
                else:
                    self.assertFalse(check["missing"])
                    self.assertEqual(len(check["evidence"]), 4)


if __name__ == "__main__":
    unittest.main()
