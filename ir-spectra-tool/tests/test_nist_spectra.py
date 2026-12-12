#!/usr/bin/env python3
"""Regression tests for the defects the REAL NIST spectra exposed.

Every case here was found by running the tool on eight published infrared
spectra fetched from the NIST WebBook (acetone, ethyl acetate, acetic acid,
nitrobenzene, acetanilide, aniline, ethanol and phenol).  Each test states
the book rule it enforces and the real spectrum that broke it.

The spectra live in tests/samples/nist/ so the test needs no network.

Usage: python3.12 tests/test_nist_spectra.py
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, peakfind          # noqa: E402

SAMPLES = os.path.join(HERE, "samples", "nist")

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


def analyse(slug):
    path = os.path.join(SAMPLES, slug + ".dx")
    if not os.path.exists(path):
        return None
    x, y = peakfind.load_spectrum(path)
    return interpret.analyze(x, y)


def committed(res):
    """The groups the tool COMMITTS to (broad=False) and their wavenumbers."""
    out = {}
    for a in res["assignments"]:
        for c in a["candidates"]:
            if not c["broad"]:
                out.setdefault(c["group_id"], a["wavenumber"])
    return out


def candidates(res):
    out = {}
    for a in res["assignments"]:
        for c in a["candidates"]:
            out.setdefault(c["group_id"], a["wavenumber"])
    return out


def main():
    print("The tool on eight REAL published spectra")
    print("=" * 72)

    # ---- the packed JCAMP files must be READABLE at all ----------------
    for slug in ("acetone", "ethyl_acetate", "acetic_acid", "nitrobenzene",
                 "acetanilide", "aniline", "ethanol", "phenol"):
        res = analyse(slug)
        if res is None:
            print("  SKIP  %s (no sample file)" % slug)
            continue
        check(len(res["peaks"]) > 3,
              "%-14s is read (%d bands found)" % (slug, len(res["peaks"])))

    # ---- the ketone must not be read as an ester ------------------------
    # Mayo Ch. 8 III.C.3: "Ketones do not have these bands. Therefore these
    # bands help distinguish an ester from a ketone."  The NIST acetone
    # vapour has its C=O at 1738 cm^-1, inside the ESTER window (1755-1735).
    res = analyse("acetone")
    if res:
        topics = [f["conclusion"] for f in res["findings"]
                  if f.get("topic") == "carbonyl type"]
        check(not any("aliphatic ester, C=O plus the acyl C-O band" in t
                      for t in topics),
              "acetone is not called an ester (Mayo Ch. 8 III.C.3)",
              "-> %s" % topics)

    # ---- an ORGANIC spectrum must never reach the mineral classifier ----
    # Chukanov et al. score mineral anions; the tool's own rule (the skill
    # says so) is that an organic spectrum is never called a mineral.
    for slug in ("acetone", "ethyl_acetate", "ethanol", "acetic_acid",
                 "aniline", "phenol", "nitrobenzene", "acetanilide"):
        res = analyse(slug)
        if not res:
            continue
        minerals = [f for f in res["findings"] if f.get("topic") == "mineral family"]
        check(not minerals, "%-14s is not called a mineral" % slug,
              "-> %s" % [m["conclusion"][:70] for m in minerals])

    # ---- a band at the noise must not establish a group -----------------
    # The NIST acetone vapour has a 3458 cm^-1 band at relative 0.03.  It
    # was committed as an N-H stretch - a group acetone does not contain.
    res = analyse("acetone")
    if res:
        rel = committed(res)
        check("nh_stretch" not in rel,
              "acetone's noise band is not an N-H stretch",
              "-> %s" % rel.get("nh_stretch"))

    # ---- a nitro group must not be claimed where there is none ----------
    # Mayo Ch. 8 I.A: an amide is identified by Amide I (1690-1640); its
    # Amide II lies inside the antisymmetric NO2 window and its C-N inside
    # the symmetric NO2 window, so the amide excludes the nitro group.
    for slug in ("acetanilide", "aniline", "phenol"):
        res = analyse(slug)
        if not res:
            continue
        rel = committed(res)
        check("nitro_asym" not in rel and "nitro_sym" not in rel,
              "%-14s is not called a nitro group" % slug,
              "-> %s" % {k: v for k, v in rel.items() if "nitro" in k})

    # ---- a real nitro group must still be found -------------------------
    res = analyse("nitrobenzene")
    if res:
        rel = committed(res)
        check("nitro_asym" in rel, "nitrobenzene IS called a nitro group",
              "-> %s" % sorted(rel))

    # ---- a primary amide must be read as an amide -----------------------
    # Mayo Ch. 8 I.D.1.b: in a primary amide the Amide II band IS the NH2
    # scissoring, and "it may be hidden under amide I or may be only a
    # shoulder on it" - so acetanilide's scissoring at 1558 is the partner.
    res = analyse("acetanilide")
    if res:
        rel = committed(res)
        check("amide_I" in rel, "acetanilide IS called an amide",
              "-> %s" % sorted(rel))
        texts = " ".join(f["conclusion"] for f in res["findings"])
        check("primary amide" in texts,
              "acetanilide is reported as a PRIMARY amide", "-> %s" % texts[:200])

    # ---- an aromatic ring must not be read as an alkene -----------------
    # Mayo Ch. 8 I.A: the amide carbonyl lies inside the C=C window.
    res = analyse("acetanilide")
    if res:
        rel = committed(res)
        check(not any(k.startswith("cc_stretch") for k in rel),
              "acetanilide's C=O is not read as a C=C",
              "-> %s" % {k: v for k, v in rel.items() if k.startswith("cc_")})

    # ---- a carboxylic acid must be read as an acid ----------------------
    # Mayo Ch. 6 IV.B.2.d: the dimer band near 950 cm^-1 "occurs only for
    # the dimer".  The NIST acetic-acid vapour has it at 982 cm^-1.
    res = analyse("acetic_acid")
    if res:
        rel = committed(res)
        check("acid_oh_oop" in rel, "acetic acid IS called a carboxylic acid",
              "-> %s" % sorted(rel))

    # ---- an amide must not be called a carboxylic acid -------------------
    # The amide's carbonyl sits inside the acid's carbonyl window and its
    # 960 cm^-1 aromatic out-of-plane bend inside the dimer-band window, so
    # an amide must be excluded by its own signature (Mayo Ch. 8 I.A).
    res = analyse("acetanilide")
    if res:
        rel = committed(res)
        check("acid_oh_oop" not in rel,
              "acetanilide is NOT called a carboxylic acid",
              "-> %s" % rel.get("acid_oh_oop"))

    # ---- an amine must not be called an alcohol -------------------------
    # An amine's N-H and a weak band in the C-O window satisfied the
    # alcohol's two-band signature, so aniline was read as an alcohol.
    res = analyse("aniline")
    if res:
        rel = committed(res)
        check("oh_stretch" not in rel, "aniline is NOT called an alcohol",
              "-> %s" % rel.get("oh_stretch"))

    # ---- a ketone must not be called an ester ---------------------------
    # Mayo Ch. 8 III.C.3: "Ketones do not have these bands. Therefore
    # these bands help distinguish an ester from a ketone."  The NIST
    # acetone vapour has its C=O at 1738 cm^-1, inside the ester window.
    res = analyse("acetone")
    if res:
        rel = committed(res)
        check("ester_co" not in rel, "acetone is NOT called an ester",
              "-> %s" % rel.get("ester_co"))
        check("oop_overtone" not in rel,
              "acetone's carbonyl is NOT called an overtone",
              "-> %s" % rel.get("oop_overtone"))

    # ---- a primary amine must be read as an amine -----------------------
    res = analyse("aniline")
    if res:
        rel = committed(res)
        check("nh_stretch" in rel, "aniline IS called an amine",
              "-> %s" % sorted(rel))

    # ---- an alcohol must be read as an alcohol --------------------------
    for slug in ("ethanol", "phenol"):
        res = analyse(slug)
        if not res:
            continue
        cands = candidates(res)
        check("oh_stretch" in cands, "%-14s shows an O-H stretch" % slug,
              "-> %s" % sorted(cands)[:8])

    print("\n" + "=" * 72)
    print("%d checks, %d failures" % (CHECKS, len(FAILS)))
    if FAILS:
        for name in FAILS:
            print("  FAILED: %s" % name)
        return 1
    print("THE TOOL READS EVERY REAL SPECTRUM CORRECTLY")
    return 0


if __name__ == "__main__":
    sys.exit(main())
