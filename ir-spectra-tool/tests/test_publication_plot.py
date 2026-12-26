"""Publication geometry and single-file packaging, without a browser or network."""
import json
from pathlib import Path
import subprocess
from xml.etree import ElementTree as ET

import pytest


ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "build" / "figures"
SVG = "{http://www.w3.org/2000/svg}"


def plot(**changes):
    options = dict(width=89, height=64, font=7, weight=.8, style="N1",
                   lo=700, hi=1800, xlabel="Wavenumber (cm⁻¹)", ylabel="Absorbance",
                   yTicks=True, panel="a", reverse=True, legend="top", frame=True,
                   annotate=True, trace="s0", count=3, description="x & y")
    options.update(changes)
    code = (SRC / "plot.js").read_text() + """
const config = """ + json.dumps(options) + """;
const t={id:"s0",name:"A < B & C",color:"#0072B2",dash:"solid",
         x:[1800,1799,1798,704,703,702,701,700], y:[0,.8,.1,.1,.6,.35,.1,0],
         gaps:new Set([2]), marks:[{index:1,wn:1799,label:"C=O <test>"},{index:4,wn:703,label:"703"}]};
const data=config.stacked ? [t,{...t,id:"s1",name:"B",color:"#343434",dash:"dash"}] : [t];
try {
  const out = IRFigure.render(data,config,(en,cn)=>en,(text,pt)=>text.length*pt*.52);
  console.log(JSON.stringify(out));
} catch(e) { console.log(JSON.stringify({error:e.message})); }
"""
    return json.loads(subprocess.check_output(["node", "-"], text=True, input=code))


@pytest.mark.parametrize("width", [57, 89, 121, 183, 184])
def test_figure_uses_physical_dimensions_and_editable_text(width):
    result = plot(width=width)
    root = ET.fromstring(result["svg"])
    assert root.get("width") == f"{width}mm"
    assert root.get("height") == "64mm"
    assert float(root.get("viewBox").split()[2]) == pytest.approx(width * 72 / 25.4, abs=.0001)
    assert not root.findall(".//" + SVG + "image")
    labels = [node.text for node in root.findall(SVG + "text")]
    assert {"A < B & C", "Wavenumber (cm⁻¹)", "C=O <test>", "703"} <= set(labels)
    assert result["marks"] == 2
    path, = root.findall(".//" + SVG + "path")
    assert path.get("d").count("M") == 2
    assert path.get("d").count("L") == 6
    assert path.get("stroke-width") == "0.8"


def test_stack_and_axis_direction():
    def start_x(reverse):
        root = ET.fromstring(plot(stacked=True, reverse=reverse)["svg"])
        clips = root.findall(".//" + SVG + "clipPath")
        assert len(clips) == 2
        assert len({clip[0].get("height") for clip in clips}) == 1
        first, second = root.findall(".//" + SVG + "path")
        assert second.get("stroke-dasharray")
        return float(first.get("d")[1:].split()[0])

    assert start_x(True) < start_x(False)


def test_preflight_rejects_empty_or_invalid_axes_and_reports_clipping():
    assert "error" in plot(hi=550)
    assert "error" in plot(lo=1200, hi=1300)
    assert "error" in plot(minY=2, maxY=1)
    assert any("clip" in msg for msg in plot(maxY=.3)["warnings"])


def test_shipped_editions_share_one_engine_and_export_implementation():
    folder = ROOT.parent if (ROOT.parent / "IR-Interpretation.html").exists() else ROOT
    if not (folder / "IR-Interpretation-EN.html").exists():
        pytest.skip("Source checkout without the two standalone builds")
    cn = (folder / "IR-Interpretation.html").read_text()
    en = (folder / "IR-Interpretation-EN.html").read_text()
    assert cn.replace('<html lang="zh-CN">', '<html lang="en">', 1) == en
    for name in ("studio.js", "plot.js", "export.js", "language.js", "figure.css", "OFL.txt"):
        assert (SRC / name).read_text() in cn
    assert "/*__IRANA_" not in en
    assert "<script src=" not in en
