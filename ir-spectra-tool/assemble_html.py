#!/usr/bin/env python3
"""Assemble the single-file browser app.

The result is ONE html file with the knowledge base, the engine, the chart and
the UI all inlined, so it can be opened straight from disk or served as a
static page - no server, no build step, no network.
"""
import argparse
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, "build")


def read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(HERE, "IR-Interpretation.html"))
    ap.add_argument("--template", default=os.path.join(HERE, "build", "template.html"))
    args = ap.parse_args()

    kb_js = read(os.path.join(BUILD, "IRANA-KB.js"))
    engine_js = read(os.path.join(BUILD, "IRANA-engine.js"))
    template = read(args.template)

    html = template
    html = html.replace("/*__IRANA_KB__*/", kb_js)
    html = html.replace("/*__IRANA_ENGINE__*/", engine_js)

    if "/*__IRANA_KB__*/" in html or "/*__IRANA_ENGINE__*/" in html:
        raise SystemExit("the template still has unfilled placeholders")

    # check that every inlined script parses, the way the browser will see it
    import subprocess
    chunks = html.split("<script>")[1:]
    chunks = [c.split("</script>")[0] for c in chunks]
    for i, c in enumerate(chunks):
        tmp = os.path.join(BUILD, "_syntax_check.js")
        with open(tmp, "w", encoding="utf-8") as fh:
            fh.write(c)
        r = subprocess.run(["node", "--check", tmp], capture_output=True, text=True)
        if r.returncode != 0:
            os.unlink(tmp)
            raise SystemExit("script block %d does not parse:\n%s"
                             % (i, r.stderr[:1200]))
    print("all %d script blocks parse" % len(chunks))

    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write(html)
    size = os.path.getsize(args.out)
    print("wrote %s (%.1f KB)" % (args.out, size / 1024.0))


if __name__ == "__main__":
    main()
