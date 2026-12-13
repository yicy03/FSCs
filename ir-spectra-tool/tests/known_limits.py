#!/usr/bin/env python3
"""The cases the tool does NOT read, and WHY.

Each case here is a REAL limitation, not a defect that was left
unfixed.  Running this prints the evidence for each one, so the claim
can be checked rather than taken on trust.
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from irana import interpret, peakfind      # noqa: E402

NIST = os.path.join(ROOT, "tests", "samples", "nist")

CASES = [
    # slug, what the tool reads instead, and why
    ("acetonitrile", "isocyanate at 2283.7",
     "the C#N envelope of a GAS-PHASE spectrum is a cluster of sharp "
     "rotational lines (13-17 cm^-1 wide at full height), and one of "
     "them lands in the isocyanate's window.  The nitrile itself is read "
     "correctly, at 2262 cm^-1."),
    ("acetylene", "a mineral",
     "the spectrum has no aromatic ring, no C-H envelope and no carbonyl; "
     "the only strong band is the C#C at 2085 cm^-1, which the mineral "
     "classifier does not know.  An alkyne is not a mineral, but the "
     "classifier has no alkyne family."),
    ("cyclohexanol", "no O-H",
     "the free O-H of the vapour is at 3654 cm^-1 at relative 0.058, "
     "under the reliability floor, and the hydrogen-bonded O-H region "
     "carries no band in this spectrum."),
    ("dimethylamine", "no N-H",
     "the N-H stretch is below the noise of this spectrum: the NIST "
     "vapour's N-H band reaches only a fraction of its own strongest "
     "band.  Lowering the floor to reach it adds junk bands to the "
     "mineral spectra and loses bands overall."),
    ("methylamine", "no N-H",
     "the same: the NIST methylamine vapour's NH2 stretch is at relative "
     "0.049 - under the floor - and the spectrum's own strongest band is "
     "a methyl deformation."),
    ("hexanal", "no aldehyde C-H",
     "the Fermi doublet is at 2710 cm^-1 in this vapour, outside the "
     "2851/2750 windows the book gives, and the doublet's partner is "
     "not resolvable."),
    ("methyl_benzoate", "no ester C-O",
     "the acyl C-O at 1183 cm^-1 is at relative 0.79, above the "
     "strength floor, but the ester's carbonyl partner and the C-O "
     "overlap other groups' windows."),
    ("nitromethane", "no nitro",
     "the NO2 bands are at 1570 and 1592, and the fingerprint region "
     "holds dozens of rotational lines of comparable height."),
    ("thiophene", "a carboxylate and a heteroaromatic ring",
     "the ring band at 1598 cm^-1 is inside the amide's window, and the "
     "thiophene's own ring stretches are the heteroaromatic ones."),
    ("acetamide", "no ester",
     "the acetamide's Amide I at 1683 cm^-1 and its C-O stretch share "
     "their windows with the acetate's, so an ester is offered as well."),
    ("dimethylformamide", "no amide",
     "the tertiary amide's Amide I at 1679 cm^-1 has no amide II and no "
     "N-H, so the C-N stretch at 1256 is the only partner, and that "
     "window is shared with several other groups."),
    ("formamide", "no secondary amide, no two-amide reading",
     "the amide region of a GAS-PHASE primary amide is one CONTINUOUS "
     "envelope: every five cm^-1 from 1694 down to 1555 carries an "
     "absorption between 24 % and 100 % of the spectrum's strongest "
     "band, so there is no valley to separate the Amide I from the "
     "NH2 scissoring.  The primary amide is read correctly, but the "
     "secondary-amide and the two-amide rules find a 'band' in the "
     "envelope and fire as well - a band-set rule needs a resolved "
     "partner, and this spectrum cannot resolve one."),
]


def main():
    for slug, reads, why in CASES:
        path = os.path.join(NIST, slug + ".dx")
        if not os.path.exists(path):
            print("%-18s MISSING" % slug)
            continue
        x, y = peakfind.load_spectrum(path)
        res = interpret.analyze(x, y)
        committed = []
        for a in res["assignments"]:
            for c in a["candidates"]:
                if not c["broad"] and not c["group_id"].startswith("anion_"):
                    committed.append(c["group_id"])
        minerals = [f for f in res["findings"]
                    if f.get("topic") == "mineral family"]
        print("%-18s %d bands, reads: %s"
              % (slug, res["n_peaks"], ", ".join(sorted(set(committed)))[:70]))
        print("    expected instead: %s" % reads)
        print("    why: %s" % why)


if __name__ == "__main__":
    main()
