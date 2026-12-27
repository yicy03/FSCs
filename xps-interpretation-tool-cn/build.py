"""Assemble one network-free desktop browser page. No third-party build dependencies."""
from pathlib import Path
import sys
from re import findall
from subprocess import run

root = Path(__file__).resolve().parent
dest = Path(sys.argv[1]) if len(sys.argv) > 1 else root.parent / "XPS-Interpretation.html"
src = root / "src"
page = (src / "template.html").read_text(encoding="utf-8")
page = page.replace('<!--DIALOGS-->', (src/'dialogs.html').read_text(encoding='utf-8'))
for tag, file in [("STYLE", "style.css"), ("LIBRARY", "library.js"), ("ENGINE", "engine.js"), ("APP", "app.js")]:
    token = "/*" + tag + "*/"
    assert page.count(token) == 1
    content = (src/file).read_text(encoding="utf-8")
    if tag == "ENGINE":
        content = (src/'physics8.js').read_text(encoding='utf-8') + "\n" + (src/'evidence81.js').read_text(encoding='utf-8') + "\n" + (src/'screen9.js').read_text(encoding='utf-8') + "\n" + (src/'series10.js').read_text(encoding='utf-8') + "\n" + content
    if tag == "APP":
        content = "\n".join((src/f).read_text(encoding='utf-8') for f in ['xlsx.js','focus.js','series.js','compare12.js','review.js','fit7.js','joint.js','advanced.js','tools8.js','report.js']) + "\n" + content
    page = page.replace(token, content)
# Inline the shared plate renderer, SVG/PDF fonts and high-resolution encoders.
from runpy import run_path
page = run_path(str(root.parent / "xps-figures" / "assemble.py"))["assemble"](page, 'zh')
page = run_path(str(root.parent / "measurement-guides" / "build.py"))["embed"](page, "XPS-Interpretation", "zh")
blocks = findall(r"<script>([\s\S]*?)</script>", page)
assert len(blocks) == 4
run(["node", "--check"], input="\n".join(blocks), text=True, check=True)
dest.write_text(page, encoding="utf-8")
print(dest, dest.stat().st_size, "bytes")
