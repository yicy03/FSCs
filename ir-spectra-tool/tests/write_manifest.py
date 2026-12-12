#!/usr/bin/env python3
"""Write the manifest of the downloaded NIST spectra.

The manifest says what each file IS - the compound, the CAS it came
from, the NIST index it was taken from, the phase and the number of
points - so that a reader can check the set at a glance and so that the
downloader and the samples directory can be compared.
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
NIST = os.path.join(HERE, "samples", "nist")

TITLE_RE = re.compile(r"^##TITLE=(.*)$", re.M)
CAS_RE = re.compile(r"^##CAS REGISTRY NO=(.*)$", re.M)
STATE_RE = re.compile(r"^##STATE=(.*)$", re.M)
NPTS_RE = re.compile(r"^##NPOINTS=(.*)$", re.M)
FORM_RE = re.compile(r"^##MOLFORM=(.*)$", re.M)


def main():
    rows = []
    for fn in sorted(os.listdir(NIST)):
        if not fn.endswith(".dx"):
            continue
        slug = fn[:-3]
        text = open(os.path.join(NIST, fn), encoding="utf-8",
                    errors="replace").read()
        title = TITLE_RE.search(text)
        cas = CAS_RE.search(text)
        state = STATE_RE.search(text)
        npts = NPTS_RE.search(text)
        form = FORM_RE.search(text)
        rows.append({
            "slug": slug,
            "title": (title.group(1).strip() if title else ""),
            "cas": (cas.group(1).strip() if cas else ""),
            "state": (state.group(1).strip() if state else ""),
            "npts": (npts.group(1).strip() if npts else ""),
            "formula": (form.group(1).strip() if form else ""),
        })
    path = os.path.join(NIST, "MANIFEST.tsv")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("slug\ttitle\tcas\tstate\tnpts\tformula\n")
        for r in rows:
            fh.write("%s\t%s\t%s\t%s\t%s\t%s\n"
                     % (r["slug"], r["title"], r["cas"], r["state"],
                        r["npts"], r["formula"]))
    print("wrote %s (%d spectra)" % (path, len(rows)))


if __name__ == "__main__":
    main()
