#!/usr/bin/env python3
"""
build_standalone.py
Bundles both the Chinese (NMR-Interpretation.html) and English (NMR-Interpretation-EN.html)
standalone, zero-dependency, offline-runnable NMR Interpretation Workbenches.
Verifies:
  - Every inlined JS module passes `node --check`
  - English edition contains ZERO residual Han characters (matching yicy03/FSCs quality gate)
  - Zero remaining external CSS/JS references
"""
import json
import os
import re
import subprocess
import tempfile

from translate_en import translate_js_to_en, HAN_RE

ROOT = os.path.dirname(os.path.abspath(__file__))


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


def build_edition(template_file, out_file, english=False):
    html = read_text(template_file)

    # 1. Inline CSS
    css_code = read_text("css/style.css")
    css_tag = '<link rel="stylesheet" href="css/style.css" />'
    assert css_tag in html, f"Could not locate css/style.css link tag in {template_file}"
    html = html.replace(css_tag, f"<style>\n{css_code}\n  </style>", 1)

    # 2. Embed all real Bruker JCAMP-DX samples
    sample_dir = os.path.join(ROOT, "samples")
    embedded = {}
    for fname in sorted(os.listdir(sample_dir)):
        if fname.lower().endswith((".jdx", ".dx")):
            key = f"samples/{fname}"
            embedded[key] = read_text(key)

    embedded_json = json.dumps(embedded, ensure_ascii=False).replace("</", "<\\/")
    embedded_script = (
        "<script>\n"
        "// Embedded real Bruker experimental JCAMP-DX spectra (100% offline file:// support)\n"
        f"window.NMR_EMBEDDED_SAMPLES = {embedded_json};\n"
        "</script>"
    )

    # 3. Inline all <script src="js/..."></script> tags in exact order
    script_re = re.compile(r'<script\s+src="(js/[^"]+)"></script>')
    inlined_count = 0

    def repl_script(m):
        nonlocal inlined_count
        rel_js = m.group(1)
        fname = os.path.basename(rel_js)
        code = read_text(rel_js)
        if english:
            code = translate_js_to_en(code, fname)
            leftovers = [(i + 1, l.strip()[:100]) for i, l in enumerate(code.splitlines()) if HAN_RE.search(l)]
            if leftovers:
                msg = "\n".join(f"  {fname}:{ln}: {txt}" for ln, txt in leftovers[:15])
                raise RuntimeError(f"Residual Han characters in English {fname} ({len(leftovers)} lines):\n{msg}")
        check_js_syntax(code, f"{'EN:' if english else 'CN:'}{rel_js}")
        code = safe_inline_js(code)
        inlined_count += 1
        prefix = (embedded_script + "\n  ") if inlined_count == 1 else ""
        return f"{prefix}<script>\n/* === {rel_js} === */\n{code}\n  </script>"

    html = script_re.sub(repl_script, html)
    assert inlined_count >= 10, f"Expected >=10 inlined scripts, got {inlined_count}"
    assert 'href="css/' not in html, "Uninlined CSS link found!"
    assert 'src="js/' not in html, "Uninlined JS script found!"

    if english:
        # Check the HTML shell itself (excluding embedded raw JCAMP-DX data) for residual Han characters
        shell_only = re.sub(r'window\.NMR_EMBEDDED_SAMPLES\s*=\s*\{[\s\S]*?\};', '', html)
        han_hits = [(i + 1, l.strip()[:100]) for i, l in enumerate(shell_only.splitlines()) if HAN_RE.search(l)]
        if han_hits:
            msg = "\n".join(f"  line {ln}: {txt}" for ln, txt in han_hits[:15])
            raise RuntimeError(f"Residual Han characters in {out_file} ({len(han_hits)} lines):\n{msg}")

    out_path = os.path.join(ROOT, out_file)
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(html)

    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"Built {out_file}: {size_kb:.1f} KB ({size_kb/1024:.2f} MB) | JS: {inlined_count} | Spectra: {len(embedded)} | Syntax OK" + (" | 0 Han chars" if english else ""))


def main():
    build_edition("index.html", "NMR-Interpretation.html", english=False)
    build_edition("index-en.html", "NMR-Interpretation-EN.html", english=True)


if __name__ == "__main__":
    main()
