"""Select the final stratified blind set.

The round-4 review asked for a blind set of 12 to 18 spectra instead of
six, because six carries a binomial standard error of roughly plus or
minus 17 to 20 percent and invites fitting the round to the cases. This
picks from the pool of spectra that have never been in a blind round,
spread over the classes, over phase, and over how many groups each
compound carries.

The expected classes and the reason are written down here, before
anything is run.
"""
import csv
import os
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SAMPLES = ROOT / "tests" / "samples" / "forward"

# slug, expected classes, what it probes
# phase spread: gas, liquid, solid, solution - deliberately mixed
# multi-group compounds are included on purpose
FINAL = [
    # --- the classes the round 8 work touches: carbonyl / amide / alkene
    ("fb_caprolactam", ["amide"], "lactam; the carbonyl sits inside the olefin window and must not be read as a C=C"),
    ("fb_butanal", ["aldehyde"], "gas-phase aliphatic aldehyde; the Fermi pair with a C=O near 1730"),
    ("fb_cyclopentanone", ["ketone"], "five-ring ketone; the strained carbonyl moves up toward 1740-1750"),
    ("fb_2_butyne", ["alkyne"], "non-terminal alkyne; a C#C with no acetylenic C-H at all"),
    ("fb_1_hexene", ["alkene"], "terminal alkene; needs a matching wag and a resolvable sp2 C-H"),
    # --- multi-group compounds, where two readings compete
    ("fb_4_nitroanisole", ["nitro", "ether", "aromatic"], "nitro and aryl ether on one ring; the NO2 pair and the C-O must both be read"),
    ("fb_ethyl_butyrate", ["ester"], "aliphatic ester; the acyl C-O partner has to be found, a carbonyl alone is not an ester"),
    ("fb_benzyl_benzoate", ["ester", "aromatic"], "aromatic ester; ring evidence plus the acyl C-O"),
    ("fb_diisopropyl_ether", ["ether"], "secondary dialkyl ether; the C-O-C band alone is easy to confuse"),
    ("fb_succinic_acid", ["carboxylic_acid"], "dicarboxylic acid; the dimer band near 950 and the broad O-H"),
    # --- classes that only had a handful of samples
    ("fb_dibutyl_sulfone", ["sulfur"], "SO2 pair at 1133 and 1323, two wavenumbers outside the old window"),
    ("fb_diphenyl_sulfone", ["sulfur", "aromatic"], "aromatic sulfone; the strong SO2 pair must be read against the ring"),
    ("fb_butyric_anhydride", ["anhydride"], "acyclic anhydride; two separated carbonyls"),
    ("fb_isobutyryl_chloride", ["acid_halide"], "aliphatic acid chloride; a high C=O that is not an anhydride"),
    ("fb_decamethyltetrasiloxane", ["silicon"], "saturated siloxane; must not be reported to contain fluorine"),
    ("fb_octamethyltrisiloxane", ["silicon"], "another saturated siloxane, different chain length"),
    # --- a halogen aromatic, whose ring is real and whose C-Cl is not
    ("fb_2_chlorotoluene", ["alkyl_halide", "aromatic"], "chlorotoluene; the ring is real, the C-Cl may not be established"),
]

# every one of these must be present, downloaded, and in the pool
def main():
    pool = {r["slug"]: r for r in
            csv.DictReader(open(SAMPLES / "POOL.tsv", encoding="utf-8"), delimiter="\t")}
    used = set()
    for d in sorted(SAMPLES.glob("round*")):
        p = d / "CANDIDATES.tsv"
        if p.exists():
            for r in csv.DictReader(open(p, encoding="utf-8"), delimiter="\t"):
                used.add(r["slug"])

    missing, rows = [], []
    for slug, classes, why in FINAL:
        if slug in used:
            missing.append("%s already used in a blind round" % slug)
            continue
        if slug not in pool:
            missing.append("%s not in the pool" % slug)
            continue
        if not (SAMPLES / (slug + ".dx")).exists():
            missing.append("%s not downloaded" % slug)
            continue
        rows.append({"slug": slug, "name": pool[slug]["name"],
                     "aliases": pool[slug]["aliases"],
                     "classes": ",".join(classes), "why": why})

    if missing:
        print("cannot build the set:")
        for m in missing:
            print("  " + m)
        return 1

    out = SAMPLES / "final"
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "CANDIDATES.tsv", "w", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["slug", "name", "aliases", "classes", "why"],
                           delimiter="\t", lineterminator="\n")
        w.writeheader()
        for r in rows:
            w.writerow(r)

    # the manifest: phase and point count, taken from the files themselves
    man = []
    for r in rows:
        head = open(SAMPLES / (r["slug"] + ".dx"), encoding="utf-8", errors="replace").read(2000)
        state, npts = "", ""
        for line in head.splitlines():
            if line.startswith("##STATE=") and not state:
                state = line[8:].strip()
            if line.startswith("##NPOINTS=") and not npts:
                npts = line[10:].strip()
        man.append({"slug": r["slug"], "name": r["name"],
                    "cas": pool[r["slug"]].get("cas", ""),
                    "npoints": npts, "state": state,
                    "classes": r["classes"]})
    with open(out / "MANIFEST.tsv", "w", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["slug", "name", "cas", "npoints", "state", "classes"],
                           delimiter="\t", lineterminator="\n")
        w.writeheader()
        for m in man:
            w.writerow(m)

    print("final blind set: %d spectra" % len(rows))
    for m in man:
        print("  %-30s %-26s %s" % (m["slug"], ",".join(m["classes"].split(",")), m["state"][:34]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
