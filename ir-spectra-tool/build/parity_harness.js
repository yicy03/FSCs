/* Parity harness: run the browser engine over the test spectra and print the
   result as JSON, so the Python side can compare it with its own output. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
/* the files are plain scripts: run them in the global scope so that the
   "const" declarations become visible to the harness */
function load(f) {
  const src = fs.readFileSync(path.join(ROOT, f), "utf8");
  vm.runInThisContext(src, { filename: f });
}
load("build/IRANA-KB.js");
load("build/IRANA-engine.js");

const CASES = __CASES__;
const out = [];
for (const [name, bands] of CASES) {
  const peaks = bands.map((b, i) => ({
    wavenumber: b, intensity: 0.5, relative: 0.5, index: i
  }));
  const res = assignBands(peaks, "ir");
  const top = {};
  for (const a of res) {
    const prim = a.candidates.filter(c => !c.broad);
    top[a.wavenumber.toFixed(1)] = prim.length ? prim[0].name : null;
  }
  const findings = inferStructure(peaks, res);
  out.push({
    name: name,
    top: top,
    topics: findings.map(f => f.topic).sort()
  });
}
process.stdout.write(JSON.stringify(out));
