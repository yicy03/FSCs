#!/usr/bin/env python3
"""Keep the JavaScript UNRELIABLE list identical to the Python one.

The two engines must demote exactly the same groups, or the browser and the
command line will disagree. The Python list lives in irana/knowledge.py; this
script reads it and regenerates the list in make_browser_build.py, so there is
one source of truth.
"""
import ast
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
KN = os.path.join(HERE, "irana", "knowledge.py")
BUILD = os.path.join(HERE, "make_browser_build.py")


def read_unreliable():
    """Extract the UNRELIABLE dict from the Python source."""
    src = open(KN, encoding="utf-8").read()
    m = re.search(r"^UNRELIABLE = (\{.*?\n\})", src, re.S | re.M)
    if not m:
        raise SystemExit("UNRELIABLE not found in " + KN)
    return ast.literal_eval(m.group(1))


def main():
    unre = read_unreliable()
    print("UNRELIABLE has %d entries:" % len(unre))
    for k in sorted(unre):
        print("   ", k)

    src = open(BUILD, encoding="utf-8").read()
    # replace the literal dict in the generator
    body = "UNRELIABLE = {\n"
    for k in sorted(unre):
        body += '    %r: %r,\n' % (k, unre[k])
    body += "}\n"
    new = re.sub(r"UNRELIABLE = \{.*?\n\}\n", body, src, count=1, flags=re.S)
    if new == src:
        raise SystemExit("could not rewrite the UNRELIABLE literal")
    open(BUILD, "w", encoding="utf-8").write(new)
    print("make_browser_build.py updated")


if __name__ == "__main__":
    main()
