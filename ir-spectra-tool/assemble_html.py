#!/usr/bin/env python3
"""Assemble the single-file browser app.

The result is ONE html file with the knowledge base, the engine, the chart and
the UI all inlined, so it can be opened straight from disk or served as a
static page - no server, no build step, no network.
"""
import argparse
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, "build")


def read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(os.path.dirname(HERE), "IR-Interpretation.html"))
    ap.add_argument("--template", default=os.path.join(HERE, "build", "template.html"))
    args = ap.parse_args()

    kb_js = read(os.path.join(BUILD, "IRANA-KB.js"))
    engine_js = read(os.path.join(BUILD, "IRANA-engine.js"))
    template = read(args.template)
    for marker in ("/*__IRANA_KB__*/", "/*__IRANA_ENGINE__*/"):
        if template.count(marker) != 1:
            raise SystemExit("expected exactly one " + marker + " in the template")

    html = template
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

    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write(html)
    size = os.path.getsize(args.out)
    print("wrote %s (%.1f KB)" % (args.out, size / 1024.0))


if __name__ == "__main__":
    main()
