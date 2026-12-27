#!/usr/bin/env python3
"""
build_standalone.py
Bundles both the Chinese (NMR-Interpretation.html) and English (NMR-Interpretation-EN.html)
standalone, zero-dependency, offline-runnable NMR Interpretation Workbenches.
Strict post-build verification gates (Codex F03 hardened):
  - Explicit RuntimeError checks (never bypassed under python -O)
  - Exact 14-module JS manifest & load-order verification
  - Exact 8 embedded Bruker experimental JCAMP-DX spectra check
  - Post-build re-extraction and `node --check` on EVERY <script> block in the final HTML
  - English edition contains ZERO residual Han characters outside embedded raw JCAMP-DX data
  - Zero remaining external CSS/JS references
"""
import json
import os
import re
import subprocess
import tempfile

from translate_en import translate_js_to_en, HAN_RE

ROOT = os.path.dirname(os.path.abspath(__file__))

EXPECTED_MODULES = [
    "js/nmr-data.js",
    "js/nmr-physics.js",
    "js/ning-data.js",
    "js/jcamp-parser.js",
    "js/mol-editor.js",
    "js/nmr-predictor.js",
    "js/research-analyzer.js",
    "js/nmr-compare.js",
    "js/plot-1d.js",
    "js/plot-2d.js",
    "js/app.js",
    "js/pub-fonts.js",
    "js/pub-codec.js",
    "js/pub-figure.js",
]

EXPECTED_SAMPLES = [
    "samples/2_nitrotoluene_1h.dx",
    "samples/artemisinin_1h.jdx",
    "samples/benzaldehyde_dimethyl_acetal_1h.dx",
    "samples/ethyl_acetoacetate_1h.dx",
    "samples/geraniol_1h.jdx",
    "samples/isoleucine_1h.jdx",
    "samples/menthol_1h.jdx",
    "samples/methyl_anthranilate_1h.dx",
]


def read_text(rel_path):
    with open(os.path.join(ROOT, rel_path), "r", encoding="utf-8") as f:
        return f.read()


def safe_inline_js(code):
    return code.replace("</script>", "<\\/script>").replace("</SCRIPT>", "<\\/SCRIPT>")


def check_js_syntax(code, label):
    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tf:
        tf.write(code)
        tpath = tf.name
    try:
        res = subprocess.run(["node", "--check", tpath], capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"Syntax error in {label}:\n{res.stderr}")
    finally:
        os.unlink(tpath)


def verify_final_html_scripts(html, label):
    """Re-extract EVERY <script> block from the final HTML artifact and syntax-check via node --check."""
    blocks = re.findall(r"<script(?:\s[^>]*)?>([\s\S]*?)</script>", html, flags=re.IGNORECASE)
    if len(blocks) != len(EXPECTED_MODULES) + 2:
        raise RuntimeError(f"{label}: expected {len(EXPECTED_MODULES) + 2} <script> blocks, found {len(blocks)}")
    for idx, blk in enumerate(blocks):
        check_js_syntax(blk, f"{label}:script[{idx}]")


def build_edition(template_file, out_file, english=False):
    html = read_text(template_file)

    # 1. Inline CSS
    css_code = read_text("css/style.css")
    css_tag = '<link rel="stylesheet" href="css/style.css" />'
    if css_tag not in html:
        raise RuntimeError(f"Could not locate css/style.css link tag in {template_file}")
    html = html.replace(css_tag, f"<style>\n{css_code}\n  </style>", 1)

    # 2. Embed all 8 real Bruker JCAMP-DX samples (verified against exact manifest)
    sample_dir = os.path.join(ROOT, "samples")
    embedded = {}
    for fname in sorted(os.listdir(sample_dir)):
        if fname.lower().endswith((".jdx", ".dx")):
            key = f"samples/{fname}"
            embedded[key] = read_text(key)

    if sorted(embedded.keys()) != EXPECTED_SAMPLES:
        raise RuntimeError(f"Sample manifest mismatch! Got {sorted(embedded.keys())}, expected {EXPECTED_SAMPLES}")

    embedded_json = json.dumps(embedded, ensure_ascii=False).replace("</", "<\\/")
    embedded_script = (
        "<script>\n"
        "// Embedded real Bruker experimental JCAMP-DX spectra (100% offline file:// support)\n"
        f"window.NMR_EMBEDDED_SAMPLES = {embedded_json};\n"
        "</script>"
    )

    # 3. Inline all <script src="js/..."></script> tags in exact verified manifest order
    script_re = re.compile(r'<script\s+src="(js/[^"]+)"></script>')
    inlined_order = []

    def repl_script(m):
        rel_js = m.group(1)
        fname = os.path.basename(rel_js)
        code = read_text(rel_js)
        if english and fname != "pub-fonts.js":
            code = translate_js_to_en(code, fname)
            leftovers = [(i + 1, l.strip()[:100]) for i, l in enumerate(code.splitlines()) if HAN_RE.search(l)]
            if leftovers:
                msg = "\n".join(f"  {fname}:{ln}: {txt}" for ln, txt in leftovers[:25])
                raise RuntimeError(f"Residual Han characters in English {fname} ({len(leftovers)} lines):\n{msg}")
        check_js_syntax(code, f"{'EN:' if english else 'CN:'}{rel_js}")
        code = safe_inline_js(code)
        is_first = len(inlined_order) == 0
        inlined_order.append(rel_js)
        prefix = (embedded_script + "\n  ") if is_first else ""
        return f"{prefix}<script>\n/* === {rel_js} === */\n{code}\n  </script>"

    html = script_re.sub(repl_script, html)
    if inlined_order != EXPECTED_MODULES:
        raise RuntimeError(f"Module manifest/order mismatch in {template_file}!\nGot: {inlined_order}\nExp: {EXPECTED_MODULES}")
    if 'href="css/' in html:
        raise RuntimeError("Uninlined CSS link found!")
    if 'src="js/' in html:
        raise RuntimeError("Uninlined JS script found!")

    from runpy import run_path
    embed = run_path(os.path.join(os.path.dirname(ROOT), "measurement-guides", "build.py"))["embed"]
    html = embed(html, "NMR-Interpretation", "en" if english else "zh")

    # 4. Post-build verification of EVERY <script> block in the final generated HTML
    verify_final_html_scripts(html, out_file)

    if english:
        shell_only = re.sub(r'window\.NMR_EMBEDDED_SAMPLES\s*=\s*\{[\s\S]*?\};', '', html)
        han_hits = [(i + 1, l.strip()[:100]) for i, l in enumerate(shell_only.splitlines()) if HAN_RE.search(l)]
        if han_hits:
            msg = "\n".join(f"  line {ln}: {txt}" for ln, txt in han_hits[:25])
            raise RuntimeError(f"Residual Han characters in {out_file} ({len(han_hits)} lines):\n{msg}")

    out_path = os.path.join(ROOT, out_file)
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(html)

    size_kb = os.path.getsize(out_path) / 1024.0
    print(
        f"Built {out_file}: {size_kb:.1f} KB ({size_kb/1024:.2f} MB) | "
        f"JS: {len(inlined_order)} | Spectra: {len(embedded)} | Full Post-Build Syntax OK"
        + (" | 0 Han chars" if english else "")
    )


def main():
    build_edition("index.html", "NMR-Interpretation.html", english=False)
    build_edition("index-en.html", "NMR-Interpretation-EN.html", english=True)


if __name__ == "__main__":
    main()
