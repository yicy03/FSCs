"""Offline report regression tests using the shipped engine and SVG writer."""
from pathlib import Path
import json
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "build"


def run_node(checks):
    # No browser or external test data required. Stub the canvas text metric.
    template = (SRC / "template.html").read_text()
    code = """
const assert=require("node:assert/strict");
const document={documentElement:{lang:"en"},createElement:()=>({
  getContext:()=>({measureText:s=>({width:s.length*55})})})};
const $=()=>({});
const shifted=r=>r.status==="red" || r.status==="blue";
const limits=x=>[Math.min(...x),Math.max(...x)];
"""
    code += template[template.index("var STATUS_TEXT"):template.index("function textHtml")]
    code += "const reportStyle=" + json.dumps((SRC / "report-print.css").read_text()) + ";\n"
    code += "\n".join((SRC / path).read_text() for path in (
        "IRANA-KB.js", "IRANA-engine.js", "figures/language.js",
        "figures/plot.js", "figures/studio.js", "report.js"))
    result = subprocess.run(["node", "-"], text=True, capture_output=True,
                            input=code + "\n" + DATA + checks)
    assert result.returncode == 0, result.stderr[:1400]


DATA = r"""
const options={auto_abs:true,expect:["ester"],prominence_percent:0};
const cfg={charts:true,scope:"single",title:"test"};
function sample(index,delta) {
  const x=Array.from({length:1751},(_,i)=>4000-i*2);
  const y=x.map(wn=>{
    const band=c=>Math.exp(-.5*((wn-c)/12)**2);
    return band(1726+delta)+.5*band(1180)+.3*band(780);
  });
  y.declaredOrientation="absorbance";
  const result=analyzeSpectrum(x,y,"ir",6,null,options);
  const item={raw:{x,y,yUnits:"Absorbance"},file:{name:"sample"+index},
    reviews:new Map(),trace:IRCompare.trace(result,y,true)};
  return {index,item,result};
}
const ref=sample(0,0),target=sample(1,-14);
const model={records:[ref],options,tolerance:6,generated:"test time"};
const report=(opt={},m={})=>analysisReport({...model,...m},{...cfg,...opt});
"""


def test_standalone_escape_including_analyst_annotations_and_unmatched_peaks():
    run_node(r"""
const payload='</title><img src=x onerror=alert(1)><script>x</script>&';
ref.item.file.name=payload;
ref.item.reviews.set(780,payload);
ref.item.reviews.set(777.75,"old note");
ref.item.demo=true;
const out=report({title:payload,notes:payload,analyst:payload,compact:true,regions:true});
assert.equal((out.match(/&lt;img /g)||[]).length,6);  // Both document title and visible heading contain the title.
assert.doesNotMatch(out,/<(img|script|iframe|link|object)\b|NaN|Infinity|undefined/i);
assert.match(out,/777\.75 cm⁻¹ · old note/);
assert.match(out,/Expected groups vs evidence/);
assert.match(out,/simulated spectra/);
assert.match(out,/Regional overview/);
assert.match(out,/@page/);
assert.match(out,/default-src 'none'/);
assert.doesNotMatch(report({charts:false}),/<svg\b/);
assert.equal(ref.item.reviews.get(780),payload);
""")


def test_pair_sign_filter_and_svg_references():
    run_node(r"""
const pair={ref,target,unit:true,caution:"check calibration",
  data:{...IRCompare.compare(ref.item.trace,target.item.trace),floor:4,windowSize:40}};
const setup={records:[ref,target],pair};
const out=report({scope:"pair",shiftsOnly:true},setup);
assert.match(out,/-14\.00/);
assert.match(out,/check calibration/);
assert.doesNotMatch(out,/within limit/);
assert.equal((out.match(/<svg /g)||[]).length,4);
const ids=Array.from(out.matchAll(/ id="([^"]+)"/g),m=>m[1]);
assert.equal(new Set(ids).size,ids.length);
for (const [,id] of out.matchAll(/url\(#([^)]*)\)/g)) assert.ok(ids.includes(id));
chinese=true;
const full=report({scope:"pair"},setup);
assert.match(full,/阈值内/);
assert.match(full,/红移/);
assert.match(full,/参照/);
assert.match(full,/lang="zh-CN"/);
assert.doesNotMatch(full,/绘图失败/);
assert.doesNotMatch(report({scope:"all"},{records:[ref,target]}),/指定谱对对比/);
""")


def test_raman_and_unavailable_comparison():
    run_node(r"""
const {x,y}=target.item.raw;
ref.result.raman=analyzeSpectrum(x,y,"raman");
ref.raman={file:{name:"paired-raman"},raw:target.item.raw};
const out=report();
assert.match(out,/paired-raman/);
assert.match(out,/Raman shift \(cm⁻¹\)/);
assert.equal((out.match(/<svg /g)||[]).length,2);
assert.doesNotMatch(out,/sample1/);
const failed=report({scope:"all"},{records:[ref,target],comparisonError:"No shared range"});
assert.match(failed,/No shared range/);
assert.doesNotMatch(failed,/flagged shifts/);
""")


def test_both_editions_embed_the_renderer_and_dialog():
    for name in ("IR-Interpretation.html", "IR-Interpretation-EN.html"):
        page = (ROOT.parent / name).read_text()
        for path in ("report.js", "report-dialog.js", "report.css"):
            assert (SRC / path).read_text() in page
        assert 'sandbox="allow-same-origin allow-modals"' in page
        assert 'id="reportBtn" disabled' in page
        assert "/*__IRANA_REPORT" not in page
