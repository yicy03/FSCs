"""Build round 1 of the forward blind test: a small, fast batch.

Why small: the point of a blind round is to find problems quickly, then fix
and re-test. Twenty-five spectra in one round is a slow answer; six is a
fast one, and six can still cover the capabilities that matter.

Round 1 deliberately spans:
  - the two rules added most recently (nitrile, alkyne)
  - a class whose verdict is usually weak (amide, ketone, acid)
  - a class whose stance is deliberately conservative (ester - it must not
    over-claim) and one where it matters most
  - an aromatic, to exercise the ring evidence
"""
import csv
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(ROOT))

import fetch_nist_spectra as fetch   # noqa: E402

SAMPLES = ROOT / "tests" / "samples" / "forward"

# slug, expected classes, why this one is in round 1
ROUND1 = [
    ("fb_1_hexyne", ["alkyne"],
     "terminal alkyne: the C-H and C#C bands must both be present, and the "
     "C#C band is weak in IR (Mayo Ch. 4 I.A)"),
    ("fb_acrylonitrile_gas", ["nitrile", "alkene"],
     "nitrile next to an alkene; the two must be told apart"),
    ("fb_n_methylacetamide_gas", ["amide"],
     "secondary amide: one N-H stretch only, so the list of unresolved "
     "windows must be honest about what is missing"),
    ("fb_propionic_acid", ["carboxylic_acid"],
     "carboxylic acid; the monomer and dimer forms differ and the tool "
     "must not read the dimer as the monomer"),
    ("fb_ethyl_acetate_gas", ["ester"],
     "ester with a clear acyl C-O partner; the tool must not over-claim "
     "an ester from a carbonyl alone"),
    ("fb_ethyl_phenyl_acetate", ["ester", "aromatic"],
     "aromatic ester: ring evidence and the ester partner together"),
]


def main():
    cand = {r["slug"]: r for r in
            csv.DictReader(open(SAMPLES / "CANDIDATES.tsv", encoding="utf-8"), delimiter="\t")}
    out = SAMPLES / "round1"
    out.mkdir(parents=True, exist_ok=True)
    rows = []
    for slug, classes, why in ROUND1:
        c = cand.get(slug)
        if c is None:
            print("MISSING from CANDIDATES.tsv: %s" % slug)
            continue
        dx = SAMPLES / (slug + ".dx")
        if not dx.exists():
            print("NOT FETCHED: %s" % slug)
            continue
        rows.append({"slug": slug, "name": c["name"], "aliases": c["aliases"],
                     "classes": ",".join(classes), "why": why})
    with open(out / "CANDIDATES.tsv", "w", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["slug", "name", "aliases", "classes", "why"],
                           delimiter="\t", lineterminator="\n")
        w.writeheader()
        for r in rows:
            w.writerow(r)
    print("round 1: %d spectra" % len(rows))
    for r in rows:
        print("  %-26s %-22s %s" % (r["slug"], ",".join(r["classes"].split(",")),
                                     r["why"][:60]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
