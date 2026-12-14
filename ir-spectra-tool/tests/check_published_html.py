"""Check the published HTML on GitHub by using it, not by looking at it.

The artifact is a single HTML file with the engine inline. A published
file can be the right bytes and still be broken in the browser - a script
block that does not parse, a knowledge base that did not load, a worker
that never answers. This drives the published file the way a browser
would and asks it to interpret a real spectrum.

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

# A small, unambiguous spectrum: an aromatic C-H stretch, an aliphatic
# C-H stretch, a carbonyl and a strong C-O-C. A working engine reads the
# ring, the alkyl group and the carbonyl out of it.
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

    # the engine is inline in the page; the worker answers a JSON request
    script = r"""
const fs = require('fs');
const html = fs.readFileSync(process.argv[2], 'utf8');
const blocks = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
  .map(m => m[1]).filter(s => s.trim());
let api = null;
let errors = [];
// the engine block calls into the knowledge-base block, so both have to
// be evaluated, in the order they appear in the page
for (const b of blocks) {
  try { eval(b); } catch (e) { errors.push(e.message); }
}
if (typeof analyzeSpectrum === 'function') api = {analyzeSpectrum};
if (!api) {
  console.log('NO_ENGINE' + (errors.length ? ' (' + errors.join('; ') + ')' : ''));
  process.exit(3);
}
if (!api) { console.log('NO_ENGINE'); process.exit(3); }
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
        print(r.stderr[-800:])
        return 1
    findings = json.loads(r.stdout.strip().splitlines()[-1])
    print("the published engine returned %d findings" % len(findings))
    for f in findings:
        print("   [%-8s] %s" % (f["c"], f["s"]))
    topics = {f["t"] for f in findings}
    for needed in ("aromatic ring", "carbonyl"):
        if not any(needed in t for t in topics):
            print("MISSING: no %s finding" % needed)
            return 1
    print("\nthe published page reads a real spectrum")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
