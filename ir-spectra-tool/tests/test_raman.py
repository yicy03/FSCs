"""Node checks for the standalone Raman workflow. No downloaded spectra required."""
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"
PRELUDE = r"""
const assert=require('node:assert/strict'),L=(en,cn)=>en,tr=x=>x;
const limits=x=>[x.reduce((s,v)=>Math.min(s,v),Infinity),x.reduce((s,v)=>Math.max(s,v),-Infinity)];
const shifted=r=>["red","blue"].includes(r.status);
const opt={family:"pv",baseline:false,tol:3,resolution:0,windowSize:12,floor:1,prom:1};
const R=Raman;
function spectrum(lines,o={},start=700,step=.25,n=2600,background=()=>0) {
  const x=Array.from({length:n},(_,i)=>start-i*step);
  const y=x.map(t=>background(t)+lines.reduce((s,[c,w=2,h=1])=>s+h*Math.exp(-.5*((t-c)/w)**2),0));
  const raw={x,y,declared:true};
  return {raw,result:R.analyze(raw,{...opt,...o})};
}
const trace=item=>R.trace(item,true);
const pair=(a,b,o={})=>R.compare(trace(a),trace(b),{...opt,...o});
"""


def check(code):
    scripts = "\n".join((BUILD / p).read_text() for p in
                        ("IRANA-KB.js", "IRANA-engine.js", "figures/plot.js", "raman.js"))
    run = subprocess.run(["node", "-"], input=scripts + "\n" + PRELUDE + code,
                         text=True, capture_output=True, timeout=15)
    assert run.returncode == 0, run.stderr[:1700]


def test_raman_import_shift_conversion_and_unit_checks():
    check(r"""
const nm=shift=>1/(1/532-shift/1e7);
const content="Wavelength (nm),Counts\n"+[515,516,517,518,519,520,521].map(w=>nm(w)+",2.3").join("\n");
assert.throws(()=>R.parse(content,"r.csv"));
assert.throws(()=>R.parse(content,"r.csv","nm",0));
const raw=R.parse(content,"r.csv","nm",532);
assert.ok(Math.abs(raw.x[0]-521)<1e-7 && Math.abs(raw.x.at(-1)-515)<1e-7);
assert.throws(()=>R.parse("Wavenumber,%T\n1,2\n2,3\n3,4\n4,5\n5,6","ir.csv"));
assert.throws(()=>R.parse("0,1\n1,2\n2,4\n3,1\n3,1","duplicate.csv"));
assert.throws(()=>R.parse("0,1\n1,2\n2,3,4\n3,1\n4,1\n5,1","extra.csv"));
assert.throws(()=>R.parse("-1,2\n0,3\n1,2\n2,3\n3,4","anti.csv"));
const dx="##TITLE=R\n##XUNITS=1/CM\n##YUNITS=COUNTS\n##RESOLUTION=2\n##XYDATA=(XY..XY)\n518 0\n519 1\n520 5\n521 1\n522 0\n##END=";
assert.equal(R.analyze(R.parse(dx,"test.jdx"),opt).resolution,2);
const wavelengths=dx.replace("1/CM","NM");
assert.equal(R.analyze(R.parse(wavelengths,"test.jdx","nm",500),opt).resolution,0);
const laserHeader="# Laser excitation wavelength = 532 nm\nRaman shift (cm-1),Counts\n1,1\n2,3\n3,6\n4,2\n5,0";
assert.deepEqual(R.parse(laserHeader,"s.csv").x,[5,4,3,2,1]);
assert.throws(()=>R.parse(laserHeader+"\nNaN,12","s.csv"));
assert.throws(()=>R.parse(laserHeader.replace("cm-1","µm"),"s.csv"));
""")


def test_half_prominence_width_and_asls():
    check(r"""
const item=spectrum([[520,2]]);
assert.equal(item.result.peaks.length,1);
const p=item.result.peaks[0];
assert.ok(Math.abs(p.width-4.71)<.02);
assert.equal(p.wavenumber,520);
assert.deepEqual(p.groups,["cSi"]);
const before=spectrum([[520,2]],{baseline:true},700,.25,2600,t=>20+.03*t);
assert.ok(before.result.peaks.some(p=>p.wavenumber===520));
assert.ok(before.raw.y[0]>40);
assert.equal(spectrum([],{baseline:true},700,.25,2600,()=>3).result.peaks.length,0);
assert.equal(spectrum([[520,.01]]).result.peaks[0].spike,true);
""")


def test_reference_ambiguities_and_molecular_library():
    check(r"""
const te=spectrum([[123],[141],[167]],{family:"te"});
assert.deepEqual(te.result.peaks[1].groups,["teA","cdTO"]);
assert.equal(pair(te,spectrum([[143]],{family:"te"})).rows.find(r=>r.target).status,"check mode");
assert.ok(spectrum([[380],[410]]).result.insights.some(s=>s.includes("MoS₂")));
assert.ok(spectrum([[178]]).result.peaks[0].groups.includes("cigs"));
const mol=spectrum([[1647]],{family:"mol"},1800,.5,700);
assert.ok(mol.result.peaks[0].groups.includes("cc_stretch"));
assert.equal(spectrum([[520]],{family:"none"}).result.peaks[0].candidates.length,0);
""")


def test_flat_top_visible_but_excluded_from_shift_inference():
    check(r"""
const raw={x:Array.from({length:51},(_,i)=>540-i),y:Array(51).fill(0)};
raw.y.splice(18,6,1,5,10,10,5,1);
const item={raw,result:R.analyze(raw,opt)};
const p=item.result.peaks[0];
assert.ok(p.aboveNoise && p.flat && /Flat top/.test(p.quality));
const f=pair(item,spectrum([[518]]));
assert.equal(f.moved,0);
assert.equal(f.rows[0].status,"weak");
""")


def test_shift_sign_symmetry_width_and_limits():
    check(r"""
const a=spectrum([[520,2],[480,8,.25]],{family:"si"});
const b=spectrum([[518,3],[480,8,.25]],{family:"si"});
const f=pair(a,b),r=pair(b,a);
assert.equal(f.moved,1);
assert.equal(f.rows[0].status,"red");
assert.equal(f.rows[0].delta,-2);
assert.ok(f.rows[0].note.includes("heating"));
assert.equal(r.rows[0].delta,2);
assert.equal(r.rows[0].status,"blue");
assert.deepEqual(f.diff.x,r.diff.x);
assert.ok(f.diff.y.every((v,i)=>Math.abs(v+r.diff.y[i])<1e-14));
assert.equal(pair(a,b,{floor:3}).moved,0);
const limited=spectrum([[518,3]],{family:"si",resolution:3});
assert.equal(pair(a,limited).moved,0);
const shared=pair(spectrum([[100],[300],[500]],{family:"none"}),spectrum([[102],[302],[502]],{family:"none"}));
assert.equal(shared.offset,2);
assert.match(shared.rows[0].note,/calibration/);
""")


def test_gaps_constant_data_and_unmatched_lines():
    check(r"""
const raw={x:[20,19,18,17,16,5,4,3,2,1],y:[0,0,1,2,3,0,1,2,1,0]};
const item={raw,result:R.analyze(raw,opt)};
assert.deepEqual(item.result.peaks.map(p=>p.wavenumber),[3]);
assert.ok(item.result.gaps.has(4));
const f=pair(item,item);
assert.ok(f.diff.gaps.size);
assert.throws(()=>trace(spectrum([])));
const other=spectrum([[300]],{},350,.5,200);
assert.throws(()=>pair(item,other));
""")


def test_silicon_formulas_are_explicit_and_bounded():
    check(r"""
assert.equal(R.stress(-1),434);
assert.equal(R.stress(1),-434);
assert.equal(R.fraction(2,1,2),.5);
for(const args of [[0,0,1],[1,2,0],[-1,1,1],[NaN,3,1]]) assert.throws(()=>R.fraction(...args));
""")


def test_both_language_builds_keep_legacy_links():
    for suffix in (".html", "-EN.html"):
        legacy = ROOT.parent / ("IR-Interpretation" + suffix)
        current = ROOT.parent / ("IR-Raman-Interpretation" + suffix)
        if current.exists():
            assert current.read_bytes() == legacy.read_bytes()
        html = legacy.read_text()
        for path in ("raman.js", "raman-ui.js", "raman.css"):
            assert (BUILD / path).read_text() in html
        assert 'id="chooseRa"' in html and 'id="chooseIR"' in html
        assert 'id="irWorkspace" hidden' in html
