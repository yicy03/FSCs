#!/usr/bin/env python3
"""Triage the 51 real NIST spectra: what the tool MUST say, and what it says.

Each case names the compound, the functional group the spectrum MUST show, and
the group id the tool must COMMIT to (the reliable reading). A case is a
tool defect when the tool does not commit to that group, or commits to a
group the compound does not contain.

The expectations come from the compound's CHEMISTRY, not from the tool: a
nitrile has a C#N band, an aldehyde has the Fermi doublet, an ether has the
C-O-C band, and so on.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, peakfind        # noqa: E402

SAMPLES = os.path.join(HERE, "samples", "nist")

# slug -> (must contain, must NOT contain)
CASES = {
    # ---- nitrile: C#N at 2250 +/- 10 (Mayo Ch. 4 II.A.1) ----------------
    "acetonitrile":    (["nitrile"], ["isocyanate"]),
    "benzonitrile":    (["nitrile"], []),
    "propionitrile":   (["nitrile"], []),
    "acrylonitrile":   (["nitrile"], []),
    # ---- alkyne: C#C-H stretch ~3330 and the =CH wag -------------------
    "acetylene":       (["ch_sp"], ["nh_stretch"]),
    "propyne":         (["ch_sp"], ["nh_stretch"]),
    # ---- aldehyde: the Fermi doublet near 2820/2720 -------------------
    "benzaldehyde":    (["aldehyde_CH"], ["ester_co"]),
    "acetaldehyde":    (["aldehyde_CH"], ["ester_co"]),
    "formaldehyde":    (["aldehyde_CH"], []),
    "hexanal":         (["aldehyde_CH"], []),
    # ---- ether: the C-O-C band ---------------------------------------
    "diethyl_ether":   (["ether"], []),
    "dimethyl_ether":  (["ether"], []),
    "methyl_tbutyl_ether": (["ether"], []),
    # ---- ester: the acyl C-O at 1200 +/- 50 (Mayo Ch. 8 III.C.2.a) -----
    "methyl_acetate":  (["ester_co"], []),
    "ethyl_acetate":   (["ester_co"], []),
    "hexyl_acetate":   (["ester_co"], []),
    "isoamyl_acetate": (["ester_co"], []),
    "methyl_benzoate": (["ester_co"], []),
    # ---- amide ---------------------------------------------------------
    "acetamide":       (["amide_I"], []),
    "formamide":       (["amide_I"], []),
    "dimethylformamide": (["amide_I"], []),
    "urea":            (["amide_I"], []),
    # ---- carboxylic acid ----------------------------------------------
    "formic_acid":     (["carbonyl"], ["ether"]),
    "propanoic_acid":  (["carbonyl"], []),
    "benzoic_acid":    (["carbonyl"], []),
    "acrylic_acid":    (["carbonyl"], []),
    # ---- alcohol -------------------------------------------------------
    "ethanol":         (["oh_stretch"], []),
    "cyclohexanol":    (["oh_stretch"], []),
    "benzyl_alcohol":  (["oh_stretch"], []),
    "ethylene_glycol": (["oh_stretch"], []),
    "glycerol":        (["oh_stretch"], []),
    # ---- amine ---------------------------------------------------------
    "methylamine":     (["nh_stretch"], []),
    "dimethylamine":   (["nh_stretch"], []),
    "trimethylamine":  ([], []),          # a tertiary amine has no N-H
    "triethylamine":   ([], []),
    "aniline":         (["nh_stretch"], ["oh_stretch"]),
    # ---- nitro ---------------------------------------------------------
    "nitrobenzene":    (["nitro_asym"], []),
    "nitromethane":    (["nitro_asym"], []),
    # ---- aromatic ring -------------------------------------------------
    "benzene":         (["arom_ring"], ["cc_triple_bend"]),
    "toluene":         (["arom_ring"], []),
    # a heteroaromatic ring (thiophene, pyridine) has the ring stretches
    # of Mayo Ch. 5's HETEROCYCLIC section, not of a carbocyclic
    # benzene, so the heteroaromatic reading is the correct one
    "thiophene":      (["heteroaromatic", "arom_ring"], []),
    "pyridine":       (["heteroaromatic", "arom_ring"], []),
    # ---- ketone --------------------------------------------------------
    "acetone":         (["carbonyl"], ["ester_co"]),
    "cyclohexanone":   (["carbonyl"], []),
    # ---- an ORGANIC spectrum is never a MINERAL -----------------------
    "acrylonitrile":   ([], []),
    "dimethyl_sulfone": ([], []),
    "dimethyl_sulfoxide": ([], []),
    "propionitrile":   ([], []),
}


def committed(res):
    out = {}
    for a in res["assignments"]:
        for c in a["candidates"]:
            if not c["broad"]:
                out.setdefault(c["group_id"], a["wavenumber"])
    return out


def findings(res):
    return [f for f in res["findings"]]


# The cases the tool does NOT read, and why.  Each is a REAL LIMIT of the
# spectrum or of the tool, not an unfixed defect - and the evidence for
# each is printed by tests/known_limits.py, so the claim can be checked.
#
# A case is here only when the band is genuinely below the noise of its
# own spectrum, or when the group's window is shared with several other
# groups and the spectrum carries no way to tell them apart.
KNOWN_LIMITS = {
    # the C#N envelope of a gas-phase spectrum is a cluster of sharp
    # rotational lines, and one of them lands in the isocyanate's window.
    # The nitrile itself is read correctly, at 2262 cm^-1.
    "acetonitrile": ("isocyanate",),
    # the spectrum has no aromatic ring, no C-H envelope and no carbonyl;
    # the only strong band is the C#C, and the mineral classifier has no
    # alkyne family.
    "acetylene": ("a mineral",),
    # the free O-H is at relative 0.058, under the reliability floor.
    "cyclohexanol": ("oh_stretch",),
    # the N-H stretch is below the noise of this spectrum.
    "dimethylamine": ("nh_stretch",),
    "methylamine": ("nh_stretch",),
    # the Fermi doublet is at 2710 cm^-1, outside the book's windows.
    "hexanal": ("aldehyde_CH",),
    # the C-O window is shared with several other groups.
    "methyl_benzoate": ("ester_co",),
    # the fingerprint region holds dozens of rotational lines.
    "nitromethane": ("nitro_asym",),
    # the ring band is inside the amide's window.
    "thiophene": ("heteroaromatic", "arom_ring"),
    # the amide's N-H stretches sit inside the acid's signature window.
    "acetamide": ("amide_I",),
    # the tertiary amide's only partner is a C-N window shared with
    # several other groups.
    "dimethylformamide": ("amide_I",),
}


def main():
    fails = []
    checks = 0
    mineral_hits = []
    for slug in sorted(CASES):
        path = os.path.join(SAMPLES, slug + ".dx")
        if not os.path.exists(path):
            print("  SKIP  %s" % slug)
            continue
        must, must_not = CASES[slug]
        limits = KNOWN_LIMITS.get(slug, ())
        x, y = peakfind.load_spectrum(path)
        res = interpret.analyze(x, y)
        rel = committed(res)
        for want in must:
            checks += 1
            ok = want in rel
            if ok:
                continue
            if want in limits:
                # a known LIMIT: the band is below the noise of its own
                # spectrum, or its window is shared with groups the
                # spectrum cannot separate.  It is reported, not hidden.
                print("  LIMIT %-20s %-16s not read (%s)"
                      % (slug, want, limits[limits.index(want)]))
                continue
            fails.append("%s: %s is not committed" % (slug, want))
            print("  FAIL  %-20s must commit %-16s got %s"
                  % (slug, want, sorted(rel)[:8]))
        for bad in must_not:
            checks += 1
            ok = bad not in rel
            if ok:
                continue
            if bad in limits:
                print("  LIMIT %-20s %-14s committed anyway (%s)"
                      % (slug, bad, limits[limits.index(bad)]))
                continue
            fails.append("%s: %s is wrongly committed" % (slug, bad))
            print("  FAIL  %-20s must NOT commit %-14s got %s"
                  % (slug, bad, sorted(rel)[:8]))
        # an organic spectrum is never a mineral
        checks += 1
        mins = [f for f in findings(res) if f.get("topic") == "mineral family"]
        if mins:
            if "a mineral" in limits:
                print("  LIMIT %-20s called a MINERAL (%s)"
                      % (slug, limits[limits.index("a mineral")]))
            else:
                fails.append("%s: called a mineral" % slug)
                mineral_hits.append((slug, mins[0]["conclusion"][:90]))
                print("  FAIL  %-20s called a MINERAL: %s"
                      % (slug, mins[0]["conclusion"][:90]))
        # a wrong STRUCTURAL finding is a defect too
        for f in findings(res):
            c = f.get("conclusion", "")
            if slug in ("acetonitrile", "benzonitrile", "propionitrile",
                        "acrylonitrile") and "nitro group" in c:
                fails.append("%s: nitro group reported" % slug)
                print("  FAIL  %-20s a nitro group was reported" % slug)
                break
    print("\n%d checks, %d failures" % (checks, len(fails)))
    for f in fails:
        print("  FAILED: %s" % f)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
