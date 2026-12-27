#!/usr/bin/env python3
"""Assemble the single-file browser app.

The result is ONE html file with the knowledge base, the engine, the chart and
the UI all inlined, so it can be opened straight from disk or served as a
static page - no server, no build step, no network.
"""
import argparse
import base64
import json
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, "build")


def read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


# Keep the source assets independent of the staging directory used for KB builds.
ASSETS = os.path.join(HERE, "build")
FIGURES = os.path.join(ASSETS, "figures")


def figure_assets():
    def asset(name):
        return read(os.path.join(FIGURES, name))

    fonts = []
    for weight in ("Regular", "Bold"):
        name = "LiberationSans-" + weight + ".ttf"
        with open(os.path.join(FIGURES, name), "rb") as fh:
            fonts.append(base64.b64encode(fh.read()).decode("ascii"))
    return {
        "/*__RAMAN_CSS__*/": read(os.path.join(ASSETS, "raman.css")),
        "/*__RAMAN_JS__*/": "\n".join(read(os.path.join(ASSETS, name)) for name in
                                     ("raman.js", "raman-ui.js")),
        "/*__IRANA_FIGURE_CSS__*/": asset("figure.css"),
        "/*__IRANA_REPORT_CSS__*/": read(os.path.join(ASSETS, "report.css")),
        "/*__IRANA_REPORT__*/": "\n".join((
            "const reportStyle = " + json.dumps(read(os.path.join(ASSETS, "report-print.css"))) + ";",
            read(os.path.join(ASSETS, "report.js")),
            read(os.path.join(ASSETS, "report-dialog.js")))),
        "/*__IRANA_LANGUAGE__*/": asset("language.js"),
        "/*__IRANA_FIGURE__*/": "\n".join((
            "/*\n" + asset("OFL.txt") + "*/",
            "const figureFonts = " + json.dumps(fonts) + ", formats = {};",
            asset("export.js"), asset("plot.js"), asset("studio.js"))),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", help="Write only one page to this path")
    ap.add_argument("--lang", choices=("zh-CN", "en"), help="Default interface language")
    ap.add_argument("--template", default=os.path.join(HERE, "build", "template.html"))
    args = ap.parse_args()

    kb_js = read(os.path.join(BUILD, "IRANA-KB.js"))
    engine_js = read(os.path.join(BUILD, "IRANA-engine.js"))
    template = read(args.template)
    for marker in ("/*__IRANA_KB__*/", "/*__IRANA_ENGINE__*/"):
        if template.count(marker) != 1:
            raise SystemExit("expected exactly one " + marker + " in the template")

    html = template
    for marker, content in figure_assets().items():
        if html.count(marker) != 1:
            raise SystemExit("expected exactly one " + marker + " in the template")
        html = html.replace(marker, content)
    html = html.replace("/*__IRANA_KB__*/", kb_js)
    html = html.replace("/*__IRANA_ENGINE__*/", engine_js)

    if "/*__IRANA_KB__*/" in html or "/*__IRANA_ENGINE__*/" in html:
        raise SystemExit("the template still has unfilled placeholders")

    # check that every inlined script parses, the way the browser will see it
    chunks = html.split("<script>")[1:]
    chunks = [c.split("</script>")[0] for c in chunks]
    for i, c in enumerate(chunks):
        r = subprocess.run(["node", "--check"], input=c, capture_output=True, text=True)
        if r.returncode != 0:
            raise SystemExit("script block %d does not parse:\n%s"
                             % (i, r.stderr[:1200]))
    print("all %d script blocks parse" % len(chunks))

    languages = [args.lang or "zh-CN"] if args.out or args.lang else ["zh-CN", "en"]
    for language in languages:
        name = "IR-Raman-Interpretation" + ("-EN" if language == "en" else "") + ".html"
        out = args.out or os.path.join(os.path.dirname(HERE), name)
        from runpy import run_path
        embed = run_path(os.path.join(os.path.dirname(HERE), "measurement-guides", "build.py"))["embed"]
        page = html.replace('<html lang="en">', '<html lang="' + language + '">', 1)
        page = embed(page, "IR-Raman-Interpretation", "en" if language == "en" else "zh")
        with open(out, "w", encoding="utf-8") as fh:
            fh.write(page)
        if not args.out:
            # Preserve existing links and offline downloads without a network redirect.
            legacy = os.path.join(os.path.dirname(HERE), name.replace("IR-Raman-", "IR-"))
            with open(legacy, "w", encoding="utf-8") as fh:
                fh.write(page)
        print("wrote %s (%.1f KB)" % (out, os.path.getsize(out) / 1024.0))


if __name__ == "__main__":
    main()
