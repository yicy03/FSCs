"""Check the published HTML on GitHub by using it, not by looking at it.

The artifact is a single HTML file with the engine inline. A published
file can be the right bytes and still be broken in the browser - a script
block that does not parse, a knowledge base that did not load or an engine
that never answers. This drives the published file the way a browser
would and asks it to interpret a synthetic 1-hexene spectrum.

    python3.12 tests/check_published_html.py <url-or-path>
"""
import json
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_URL = "https://raw.githubusercontent.com/yicy03/FSCs/main/IR-Interpretation.html"

# The built-in 1-hexene example. Its 1825 cm^-1 feature is an overtone.
DEMO = [(3084, .45), (3000, .20), (2960, .55), (2925, .70), (2870, .45),
        (2850, .55), (1825, .10), (1647, .70), (1463, .85), (1443, .60),
        (1385, .45), (994, .75), (910, .80)]


def build_csv():
    rows = []
    for w in range(4000, 399, -1):
        v = 0.02
        for position, height in DEMO:
            d = w - position
            v += height * (36 / (d * d + 36))
        rows.append("%d,%.6f" % (w, v))
    return "\n".join(rows)


def main():
    target = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_URL
    if target.startswith("http"):
        with urllib.request.urlopen(target, timeout=60) as fh:
            data = fh.read()
        source = "github"
    else:
        data = Path(target).read_bytes()
        source = target
    print("read %d bytes from %s" % (len(data), source))

    work = Path(tempfile.mkdtemp(prefix="pubhtml-"))
    html = work / "IR-Interpretation.html"
    html.write_bytes(data)
    csv = work / "demo.csv"
    csv.write_text(build_csv(), encoding="utf-8")

    # Load the knowledge base and engine in the same browser-like scope.
    script = r"""
const fs = require('fs');
const html = fs.readFileSync(process.argv[2], 'utf8');
const blocks = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
  .map(m => m[1]).filter(s => s.trim());
const vm = require("node:vm");
const api = vm.createContext({});
// Separate eval calls lose lexical bindings such as KB. Run the first
// two classic scripts in one realm and syntax-check the DOM-only UI.
if (blocks.length !== 3) throw Error("Expected KB, engine and UI scripts");
for (const block of blocks.slice(0,2)) vm.runInContext(block,api);
new vm.Script(blocks[2]);
const text = fs.readFileSync(process.argv[3], 'utf8');
const rows = text.split('\n').map(l => l.split(',').map(Number));
const x = rows.map(r => r[0]), y = rows.map(r => r[1]);
const res = api.analyzeSpectrum(x, y, 'ir', 6);
const findings = (res.findings || []).map(f => ({c: f.confidence, t: f.topic,
                                               s: (f.conclusion||'').slice(0, 90)}));
console.log(JSON.stringify(findings));
"""
    js = work / "drive.js"
    js.write_text(script, encoding="utf-8")
    r = subprocess.run(["node", str(js), str(html), str(csv)],
                       capture_output=True, text=True, timeout=180)
    if r.returncode != 0 or r.stdout.strip() == "NO_ENGINE":
        print("the published page has no usable engine")
        print(r.stderr[:1200])
        return 1
    findings = json.loads(r.stdout.strip().splitlines()[-1])
    print("the published engine returned %d findings" % len(findings))
    for f in findings:
        print("   [%-8s] %s" % (f["c"], f["s"]))
    topics = {f["t"] for f in findings}
    for needed in ("alkene substitution", "overtone check"):
        if not any(needed in t for t in topics):
            print("MISSING: no %s finding" % needed)
            return 1
    if any("carbonyl" in t or "aromatic ring" in t for t in topics):
        print("Unexpected carbonyl or aromatic ring in 1-hexene")
        return 1
    print("\nthe published page reads the synthetic spectrum")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
