#!/usr/bin/env python3
"""Resolve a compound NAME to its CAS number at the NIST WebBook.

WHY THIS EXISTS
---------------
The reviewer's third held-out set was written with CAS numbers from
memory, and most of them were wrong: CAS 78-92-3 is ISOPROPANOL, not
butanone; 78-83-1 is ISOBUTANOL, not isobutyraldehyde; 109-69-3 is
1-CHLOROBUTANE, not butanoyl chloride.  A wrong CAS does not fail the
download - the WebBook serves a perfectly good spectrum of a DIFFERENT
compound, and the corpus then contains a file whose name lies about its
contents.  That is exactly what happened in round 6, where CAS 98-10-2
turned out to be benzenesulfonamide and 115-86-6 triphenyl phosphate.

So: **never write a CAS from memory.**  Ask the WebBook for it by name,
and then confirm the answer against the spectrum's own `##TITLE=`.

Usage:
    python3.12 tests/resolve_cas.py "butanone" "methyl benzoate" ...
"""
import html
import os
import re
import subprocess
import sys

BASE = "https://webbook.nist.gov/cgi/cbook.cgi"


def curl(url):
    proc = subprocess.run(["curl", "-sL", "--max-time", "45", url],
                          capture_output=True)
    return proc.stdout.decode("utf-8", "replace")


def search(name):
    """The CAS numbers the WebBook lists for a name.

    The name goes into the query with its spaces turned into '+', which
    is what the WebBook's own form does.
    """
    query = name.strip().replace(" ", "+")
    page = html.unescape(curl("%s?Name=%s&Units=SI&Mask=200" % (BASE, query)))
    codes = []
    for code in re.findall(r"ID=(C\d+)", page):
        if code not in codes:
            codes.append(code)
    # the page also prints the registry number in full
    full = []
    for cas in re.findall(r"CAS Registry Number:?\s*([\d-]{5,})", page):
        if cas not in full:
            full.append(cas)
    return codes, full


def title_for(code):
    """The compound's own title, from its WebBook page."""
    page = html.unescape(curl("%s?ID=%s&Mask=80" % (BASE, code)))
    m = re.search(r"<h1 id=\"Top\">(.*?)</h1>", page, re.S)
    if not m:
        m = re.search(r"##TITLE", page)
    if m:
        return re.sub(r"\s+", " ", m.group(1)).strip()
    return ""


def resolve(name):
    """(CAS, title) for a compound name, or (None, reason)."""
    codes, full = search(name)
    for cas in full:
        return cas, title_for("C" + cas.replace("-", ""))
    for code in codes:
        t = title_for(code)
        if t:
            return code[1:], t
    return None, "no match"


def main():
    names = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not names:
        print(__doc__)
        return 2
    for name in names:
        cas, title = resolve(name)
        if cas is None:
            print("%-26s NOT FOUND" % name)
            continue
        print("%-26s %-12s %s" % (name, cas, title[:46]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
