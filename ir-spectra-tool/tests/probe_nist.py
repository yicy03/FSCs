#!/usr/bin/env python3
"""Probe the NIST WebBook for the IR spectra of a list of CAS numbers.

THE TRICK THAT MATTERS
----------------------
The WebBook's JCAMP URL takes the CAS number with its dashes removed
and NO leading zero: CAS 79-16-3 is `C79163`, not `C079163`, and
100-25-9 is `C100259`.  Guessing the code wrongly answers "Spectrum not
found" for every compound, which looks like "NIST does not carry this
compound" - a false negative.

This probe tries the stripped form and VERIFIES the file's own
`##CAS REGISTRY NO=` header against the CAS that was asked for, so a
wrong download is a wrong download and never a silent one.

Usage:
    python3.12 tests/probe_nist.py CAS [CAS ...]
"""
import os
import re
import subprocess
import sys

BASE = "https://webbook.nist.gov/cgi/cbook.cgi"
CACHE = os.path.expanduser("~/ir-spectra-books/nist_index_cache.json")
# A file with fewer points than this is not a usable spectrum: the
# WebBook's low-resolution summary has 880 points over 3500 cm^-1 (4
# cm^-1 apart), which smears a band, and a compound with only a scanned
# IMAGE has NPOINTS=0.
MIN_POINTS = 1000


def curl(url):
    """The page or file at a URL.

    The WebBook serves some pages in a legacy encoding, so the bytes are
    read and decoded leniently: a decode error here used to crash the
    whole download run on the first compound that came back as Latin-1.
    """
    proc = subprocess.run(["curl", "-sL", "--max-time", "45", url],
                          capture_output=True)
    return proc.stdout.decode("utf-8", "replace")


def code_for(cas):
    """The WebBook's code for a CAS number: the digits, no dashes.

    The leading zero is kept - CAS 79-16-3 is `C079163` in the page's
    own links - but the code that WORKS is not always the same, so the
    links are read from the page instead of guessed.
    """
    digits = re.sub(r"\D", "", cas)
    if not digits:
        return None
    return "C" + digits


def spectrum_links(cas):
    """The (code, index) pairs the WebBook's page offers for a CAS.

    The code is taken from the link itself, because the WebBook is not
    consistent about the leading zero (CAS 79-16-3 appears as `C79163`
    in one place and `C079163` in another) and a wrong guess answers
    "Spectrum not found" for a compound that does have one.
    """
    import html
    code = code_for(cas)
    if not code:
        return []
    page = html.unescape(curl("%s?ID=%s&Mask=80" % (BASE, code)))
    pairs = re.findall(r"ID=(C\d+)&Type=IR-SPEC&Index=(\d+)", page, re.I)
    out = sorted({(c, int(i)) for c, i in pairs})
    # index 0 always exists, even when the page lists no links
    return out or [(code, 0)]


def fetch(code, index):
    """The JCAMP-DX text, or None."""
    text = curl("%s?JCAMP=%s&Index=%d&Type=IR" % (BASE, code, index))
    if "##END" not in text:
        return None
    return text


def header_cas(text):
    m = re.search(r"^##CAS REGISTRY NO=(.*)$", text, re.I | re.M)
    return m.group(1).strip() if m else None


def npoints(text):
    m = re.search(r"^##NPOINTS=(\d+)$", text, re.I | re.M)
    return int(m.group(1)) if m else 0


def title(text):
    m = re.search(r"^##TITLE=(.*)$", text, re.I | re.M)
    return m.group(1).strip() if m else None


def units(text):
    m = re.search(r"^##YUNITS=(.*)$", text, re.I | re.M)
    return m.group(1).strip() if m else None


def best_spectrum(cas):
    """The largest verified spectrum for this CAS, or None.

    The CAS in the file's own header must equal the CAS that was asked
    for: the index page sometimes links a spectrum of a different
    compound, and a silent wrong download is worse than no download.

    A file with no points is not a spectrum at all - the WebBook serves
    one for compounds where only a SCANNED IMAGE exists, with
    "##NPOINTS=0" and "##DATA PROCESSING=(NO SPECTRUM, ONLY SCANNED IMAGE
    IS AVAILABLE)".  Such a file is not a download; it is a pointer to a
    picture, and it must be refused rather than stored.
    """
    want = re.sub(r"\D", "", cas)
    best = None
    for code, index in spectrum_links(cas):
        text = fetch(code, index)
        if not text:
            continue
        got = header_cas(text)
        if not got or re.sub(r"\D", "", got) != want:
            continue
        points = npoints(text)
        if points < MIN_POINTS:
            continue
        if best is None or points > best["npoints"]:
            best = {"index": index, "npoints": points, "title": title(text),
                    "units": units(text), "cas": got, "text": text}
    return best


def main():
    cases = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not cases:
        print(__doc__)
        return 2
    found = 0
    for cas in cases:
        best = best_spectrum(cas)
        if best is None:
            print("%-14s -- no verified IR spectrum" % cas)
            continue
        found += 1
        print("%-14s OK  index=%d npoints=%-6d units=%-22s title=%s"
              % (cas, best["index"], best["npoints"],
                 str(best["units"])[:22], best["title"]))
    print()
    print("%d of %d compounds have a verified IR spectrum" % (found, len(cases)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
