#!/usr/bin/env python3
"""Audit suite for the web interface (web/index.html).

The web page was DEAD and no test noticed. `render()` declared `const w`
twice in the same block scope, which is a SyntaxError; a syntax error is
thrown at PARSE time, so NOT ONE statement of the page's script ran - the
drop handler, the file-input handler, the switch listeners and the reset
button were never bound. The page showed an empty form and nothing happened
on any action.

The reason no test caught it: the existing suite exercises the
/api/analyze ENDPOINT over HTTP and never loads the PAGE. So this suite:

1. parses the page's script with node --check - a parse error kills the
   whole page, so it is the first thing to check;
2. checks that every handler the page promises is actually bound;
3. checks that the options block matches the page's own theme (it was
   copied from the light single-file app and referenced --text and --thu,
   which that stylesheet does not define);
4. checks that a file name and the server's strings are escaped, so neither
   can inject markup into the page.

Usage: python3.12 tests/test_web_page.py
"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

PAGE = os.path.join(ROOT, "web", "index.html")

FAILS = []
CHECKS = 0


def check(ok, label, detail=""):
    global CHECKS
    CHECKS += 1
    if ok:
        print("  PASS  %s" % label)
    else:
        print("  FAIL  %s %s" % (label, detail))
        FAILS.append(label)


def page_source():
    with open(PAGE, encoding="utf-8") as fh:
        return fh.read()


def scripts():
    """Every inline script block of the page."""
    src = page_source()
    return re.findall(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", src, re.S)


def test_the_script_parses():
    print("\n1. THE PAGE'S SCRIPT PARSES")
    print("-" * 70)
    blocks = scripts()
    check(bool(blocks), "the page has an inline script")
    for i, block in enumerate(blocks):
        result = subprocess.run(["node", "--check"], input=block,
                                capture_output=True, text=True)
        check(result.returncode == 0,
              "script block %d parses (a parse error kills the WHOLE page)" % i,
              (result.stderr.strip()[-260:] if result.returncode else ""))


def test_no_shadowed_declarations():
    print("\n2. NO BLOCK-SCOPED NAME IS DECLARED TWICE IN ONE SCOPE")
    print("-" * 70)
    # node --check already proves there is no duplicate in any one scope, so
    # this test looks for the PATTERN that caused the outage: the same name
    # declared twice inside the SAME function, which a human can introduce
    # and node will reject. It is reported per function, so a name reused in
    # two different branches is not a false positive.
    for i, block in enumerate(scripts()):
        # split the script into top-level functions
        functions = re.split(r"\nfunction\s+\w+\s*\(", block)
        clashes = []
        for part in functions[1:]:
            names = re.findall(r"^\s+const\s+([A-Za-z_$][\w$]*)\s*=", part, re.M)
            seen = {}
            for name in names:
                seen[name] = seen.get(name, 0) + 1
            # a name declared twice in the same function is only a clash if
            # both are at the same indentation (same block)
            for name, count in seen.items():
                if count > 1:
                    indents = set(re.findall(r"^(\s+)const\s+%s\s*=" % re.escape(name),
                                             part, re.M))
                    if len(indents) == 1:
                        clashes.append(name)
        check(not clashes,
              "script block %d declares no name twice at the same level" % i,
              "(clashes: %s)" % clashes)


def test_the_handlers_exist():
    print("\n3. THE PAGE PROMISES HANDLERS, AND THE SCRIPT BINDS THEM")
    print("-" * 70)
    src = page_source()
    blocks = "\n".join(scripts())
    # every id the page wires up must exist in the markup
    for element_id in re.findall(r'getElementById\("([^"]+)"\)', blocks):
        check('id="%s"' % element_id in src,
              "the element id=%r that the script uses exists in the page" % element_id)
    # and the handlers must be attached. The page binds some of them
    # through a variable (const drop = getElementById("drop")), so both
    # spellings have to be accepted.
    for element_id, handler, varname in (("drop", "onclick", "drop"),
                                        ("file", "onchange", "fileInput"),
                                        ("reset", "onclick", None)):
        direct = r'getElementById\("%s"\)\.%s' % (element_id, handler)
        via_var = (r'\b%s\.%s\b' % (varname, handler)) if varname else None
        check(re.search(direct, blocks) is not None
              or (via_var is not None and re.search(via_var, blocks) is not None),
              "the script binds %s on #%s" % (handler, element_id))
    # the four preprocessing switches must be wired to a re-analysis
    for switch in ("optAutoAbs", "optBaseline", "optAtr", "optOrganomet"):
        check('"%s"' % switch in blocks,
              "the script wires the %s switch" % switch)
        check(re.search(r'forEach\(id =>\s*\{[^}]*"%s"' % switch, blocks, re.S) is not None
              or switch in re.findall(r'\[([^\]]*optAutoAbs[^\]]*)\]', blocks)[0]
              if re.findall(r'\[([^\]]*optAutoAbs[^\]]*)\]', blocks) else False,
              "the %s switch is in the change-listener list" % switch)


def test_the_theme_matches():
    print("\n4. THE OPTIONS BLOCK MATCHES THE PAGE'S OWN THEME")
    print("-" * 70)
    src = page_source()
    defined = set(re.findall(r"(--[a-z0-9-]+)\s*:", src))
    # every var() the options block uses must be defined in this stylesheet
    opts = re.search(r"\.opts\s*\{[^}]*\}", src, re.S)
    check(opts is not None, "the page has an .opts block")
    if opts:
        used = set(re.findall(r"var\((--[a-z0-9-]+)\)", opts.group(0)))
        missing = used - defined
        check(not missing,
              "the .opts block only uses variables this stylesheet defines",
              "(undefined: %s)" % sorted(missing))
    # the light-theme colours of the single-file app must not appear here
    check("#faf8fc" not in src,
          "the light-theme background of the single-file app is not here")
    check("--text" not in src and "--thu" not in src,
          "the single-file app's variables are not referenced here")


def test_values_are_escaped():
    print("\n5. EVERY VALUE INTERPOLATED INTO MARKUP IS ESCAPED")
    print("-" * 70)
    blocks = "\n".join(scripts())
    check("function esc(" in blocks, "the page has an escaping helper")
    # the file name
    check("esc(irFile.name)" in blocks,
          "the file name is escaped before it goes into the markup")
    check("esc(ramanFile.name)" in blocks,
          "the Raman file name is escaped too")
    # the server-provided strings
    for field in ("x.conclusion", "x.topic", "x.confidence", "c.name", "c.note",
                  "c.caution", "c.source", "n.then", "r.region", "r.name",
                  "r.content", "r.read"):
        check("esc(%s)" % field in blocks,
              "%s is escaped before it goes into the markup" % field)
    # a list of strings is escaped by mapping the helper over it
    check("(b.assignments || []).map(esc)" in blocks,
          "b.assignments is escaped before it goes into the markup")
    # and no raw interpolation of those fields may remain
    raw = re.findall(r"\$\{(?!esc\()[^}]*\.(conclusion|topic|confidence|name|note|caution|source|region|content|read)\b[^}]*\}", blocks)
    check(not raw,
          "no server value is interpolated into the markup unescaped",
          "(found: %s)" % raw[:6])


def main():
    print("IRANA audit suite: the web page")
    test_the_script_parses()
    test_no_shadowed_declarations()
    test_the_handlers_exist()
    test_the_theme_matches()
    test_values_are_escaped()
    print("\n" + "=" * 70)
    print("%d checks, %d failures" % (CHECKS, len(FAILS)))
    if FAILS:
        for f in FAILS:
            print("  FAILED: %s" % f)
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
