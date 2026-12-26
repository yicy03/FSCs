"""Reproducible IR comparison checks. No external spectra or browser required."""
import json
from pathlib import Path
import subprocess

import numpy as np
import pytest

from irana import peakfind, preprocess

ROOT = Path(__file__).resolve().parents[1]


def browser(code, *args):
    source = "\n".join((ROOT / "build" / file).read_text()
                       for file in ("IRANA-KB.js", "IRANA-engine.js"))
    return subprocess.check_output(["node", "-", *map(str, args)],
                                   input=source + "\n" + code, text=True)


@pytest.mark.parametrize("unit", ["%T", "transmittance_percent", "Absorbance"])
def test_declared_csv_units(tmp_path, unit):
    # The whole transmission trace is below 2 percent. Guessing a fraction
    # from the range alone would shift every absorbance by two units.
    path = tmp_path / "sample.csv"
    path.write_text(f"wavenumber_cm-1,{unit}\n1000,1\n1001,0.1\n1002,1\n")
    x, y = peakfind.load_spectrum(path)
    expected = [1, .1, 1] if unit == "Absorbance" else [2, 3, 2]
    assert np.allclose(preprocess.preprocess(x, y)["y"], expected)
    result = browser("""
const file = process.argv[2], {x,y} = parseSpectrum(require("fs").readFileSync(file,"utf8"), file);
console.log(JSON.stringify(preprocessSpectrum(x,y).y));
""", path)
    assert np.allclose(json.loads(result), expected)


HELPERS = """
const assert = require('node:assert/strict');
const {trace, sample, compare} = IRCompare;
function spectrum(x,y,bands=[],resolution=0) {
  const peaks = bands.map(w => ({wavenumber:w, index:x.indexOf(w)}));
  return trace({spectrumX:x, spectrumY:y, orientation:"absorbance",
    findings:[], assignments:[], peaks}, {resolution}, false);
}
const grid = Array.from({length:3601},(_,i)=>4000-i);
const test = (bands,res=0) => spectrum(grid,grid,bands,res);
"""


def test_shared_grid_and_sign():
    browser(HELPERS + """
const a = spectrum([6,4,2,0],[6,4,2,0]), b = spectrum([5,3,1,-1],[10,6,2,-2]);
assert.deepEqual(compare(a,b).diff.x,[5,4,3,2,1,0]);
assert.deepEqual(compare(a,b).diff.y,[5,4,3,2,1,0]);
assert.deepEqual(compare(b,a).diff.y,[-5,-4,-3,-2,-1,0]);
const c = spectrum([20,19,18,3,2,1],[20,19,18,3,2,1]);
assert.equal(sample(c,10),null);
assert.deepEqual([...compare(c,c).diff.gaps],[2]);
assert.throws(()=>compare(c,test([])),/shared/);
assert.throws(()=>spectrum([3,3,2],[0,1,2]),/distinct/);
assert.throws(()=>trace({orientation:"transmittance"},{}),/Auto/);
assert.throws(()=>trace({orientation:"absorbance"},{reflectance:true}),/Reflectance/);
""")


def test_unique_pairs_ambiguity_and_threshold():
    browser(HELPERS + """
const a = test([3400,1726,1500,810]), b = test([3364,1712,1502,625]);
const {rows,moved,offset} = compare(a,b);
assert.equal(moved,2);
assert.equal(offset,null);
assert.deepEqual(rows.map(r=>r.status),["red","red","within limit","ref only","target only"]);
assert.deepEqual(rows.slice(0,3).map(r=>r.delta),[-36,-14,2]);
assert.match(rows[1].note,/parallel X–H/);
assert.equal(compare(b,a).rows[0].delta,36);
assert.equal(compare(test([1650]),test([1656],8)).moved,0);
const ambiguous = compare(test([1710,1690]),test([1700]));
assert.equal(ambiguous.paired,1);
assert.ok(ambiguous.rows.some(r=>r.status==="ambiguous"));
assert.equal(ambiguous.moved,0);
const doublet = test([1778,1735]);
doublet.peaks[1].coupled = "Possible Fermi doublet";
const overlap = compare(test([1724]),doublet);
assert.equal(overlap.moved,0);
assert.match(overlap.rows.find(r=>r.ref && r.target).note,/Fermi/);
const drift = compare(test([3000,1720,1200]),test([3006,1726,1206]));
assert.equal(drift.offset,6);
assert.ok(drift.rows.every(r=>r.note.includes("calibration")));
""")


def test_real_analysis_to_comparison():
    browser(HELPERS + """
function run(shift) {
  const x=grid, y=x.map(v=>Math.exp(-.5*((v-1726+shift)/10)**2) +
    .7*Math.exp(-.5*((v-3400+shift*2)/(40+shift))**2));
  y.declaredOrientation="absorbance";
  return trace(analyzeSpectrum(x,y,"ir"),y);
}
const result = compare(run(0),run(14));
assert.deepEqual(result.rows.map(r=>r.delta),[-28,-14]);
assert.match(result.rows[0].note,/wider envelope/);
assert.equal(compare(run(0),run(0)).diff.y.every(v=>v===0),true);
""")



# Gaussian bands exercise the patterns without hard-coding file names or
# depending on the optional reference collection. Drop one witness in turn.
@pytest.mark.parametrize("phrase,confidence,missing,bands", [
    ("Aromatic ester candidate", "medium", 1495,
     [(1725, 1), (1600, .4), (1495, .3), (1275, .85), (1110, .65)]),
    ("Unsaturated ester candidate", "medium", 1640,
     [(1725, 1), (1640, .4), (1280, .7), (1165, .75), (942, .35)]),
    ("Primary amide candidate", "medium", 3200,
     [(3370, .8, 35), (3200, .7, 32), (1660, 1, 30), (1420, .6), (1250, .55)]),
    ("Aromatic acyl chloride is plausible", "low", 870,
     [(3070, .08), (1778, 1), (1734, .65), (1600, .42), (1210, .8),
      (1170, .5), (870, .7), (750, .7), (690, .9)]),
])
def test_carbonyl_patterns(phrase, confidence, missing, bands):
    from irana import interpret

    x = np.arange(4000, 399, -1)
    for drop in (None, missing):
        y = sum(height * np.exp(-.5 * ((x - center) / (width[0] if width else 5)) ** 2)
                for center, height, *width in bands if center != drop)
        reference = interpret.analyze(x, y)["findings"]
        standalone = json.loads(browser("""
const [x,y] = """ + json.dumps([x.tolist(), y.tolist()]) + """;
console.log(JSON.stringify(analyzeSpectrum(x,y,"ir").findings));
"""))
        for findings in (reference, standalone):
            matches = [f["confidence"] for f in findings if f["conclusion"].startswith(phrase)]
            assert matches == ([confidence] if drop is None else [])
            if drop is None:
                assert not any("Possible aldehyde" in f["conclusion"] for f in findings)
                if confidence == "low":
                    assert any("acid_halide" in f["classes"] for f in findings)
                    assert not any("ester" in f["classes"] for f in findings)
