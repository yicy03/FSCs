"""Knowledge base for IR/Raman group frequencies.

Data distilled from:
  Mayo, D. W.; Miller, F. A.; Hannah, R. W.
  "Course Notes on the Interpretation of Infrared and Raman Spectra",
  John Wiley & Sons, 2004. ISBN 0-471-24823-1.
"""
import json
import os
import re

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                    "data", "group_frequencies.json")

with open(DATA, encoding="utf-8") as fh:
    KB = json.load(fh)

GROUPS = KB["groups"]
TABLES = KB["tables"]
DIAG = KB["structural_diagnostics"]

# Bands that the book says are NOT reliable group frequencies. A band here may
# be listed as a candidate, but it must never be the TOP candidate.
UNRELIABLE = {
    "oop_cis": "not a good group frequency (Ch. 3); weak and broad, sensitive to substituents",
    "peroxide": "very difficult to identify from IR or Raman (Ch. 8); of little use",
    "cs": "not particularly useful in the IR; use the Raman spectrum (Ch. 9)",
    "ss": "vw and not useful in IR; use the Raman spectrum (Ch. 9)",
    "cf": "wide range; confirm by elemental analysis",
    "ccl": "not a good group frequency; broad range, confusable with aromatic out-of-plane bands (Ch. 9)",
    "cbr": "not a good group frequency; broad range (Ch. 9)",
    "ci": "not a good group frequency; broad range (Ch. 9)",
    "po": "cannot be used without other indication that P is present (Ch. 9)",
    "so": "insensitive to conjugation; fingerprint region (Ch. 9)",
    "so2_asym": "fingerprint region; less useful as a group frequency (Ch. 9)",
    "so2_sym": "fingerprint region; less useful as a group frequency (Ch. 9)",
    "arom_sumtone": "use the pattern, not the exact peak positions (Ch. 5)",
    "si": "Si-O-Si is extremely intense; watch for silicone grease contamination",
    "nh2_wag": "broad; useful only as supporting evidence",
}

INTENSITY_ORDER = ["vw", "w", "m-w", "m", "m-s", "s", "vs", "vvs"]
INTENSITY_RANK = {name: i for i, name in enumerate(INTENSITY_ORDER)}


def intensity_rank(name):
    """Rough ordering of IR band strengths; None if unknown."""
    if not name:
        return None
    name = name.strip().lower()
    if name in INTENSITY_RANK:
        return INTENSITY_RANK[name]
    for key in INTENSITY_RANK:
        if name.startswith(key):
            return INTENSITY_RANK[key]
    return None


def _norm_text(s):
    return (s.replace("\x01", "-").replace("\x02", "=").replace("\x03", "~")
             .replace("\x04", "#").replace("\x05", "*")
             .replace("\u2013", "-").replace("\u2014", "-"))


def search(term):
    """Return groups whose name, note, source or category mentions the term."""
    term = term.lower().strip()
    if not term:
        return []
    hits = []
    for g in GROUPS:
        blob = " ".join([g["id"], g["name"], g.get("category", ""),
                          g.get("source", ""),
                          " ".join(r.get("note", "") for r in g["ranges"]),
                          " ".join(g.get("rules", []))]).lower()
        if term in blob:
            hits.append(g)
    return hits


def groups():
    return GROUPS


def lookup(wavenumber, category=None, raman_wns=None, spectrum="ir",
           wavenumbers=None):
    """Groups whose stated range covers `wavenumber`.

    A range covers a wavenumber when:
      lo <= wn <= hi, or
      |wn - lo| <= tolerance  (a nominal value with an uncertainty)

    `spectrum` says which spectrum is being read, "ir" or "raman". It is used
    to resolve the C#C / C#N ambiguity, which the book resolves with the
    Raman effect (Table 12.1): a C#N is strong in both effects, a
    disubstituted C#C is very weak in the IR but strong in the Raman.
    """
    out = []
    for g in GROUPS:
        if category and g.get("category") != category:
            continue
        for r in g["ranges"]:
            lo, hi = r["lo"], r["hi"]
            if lo > hi:
                # The book writes several ranges high-to-low (e.g. "1755-1735").
                lo, hi = hi, lo
            tol = r.get("tolerance", 0)
            hit = False
            if lo <= hi:
                if lo - tol <= wavenumber <= hi + tol:
                    hit = True
            else:  # wrapped range
                if wavenumber >= lo - tol or wavenumber <= hi + tol:
                    hit = True
            if hit:
                out.append({
                    "group": g,
                    "range": r,
                    # distance to the NOMINAL centre of the range: the value
                    # the book quotes IS the centre of the group frequency.
                    # A range quoted as "2246 +/- 30" covers 2216-2276, so a
                    # wavenumber at 2250 is 4 cm^-1 from its centre.
                    "distance": abs(wavenumber - (lo + hi) / 2.0),
                    # How diagnostic is this range? A 60 cm^-1 range centred
                    # on the wavenumber is a genuine group frequency; a
                    # 200 cm^-1 sweep is not. The book itself warns that the
                    # broad fingerprint bands (C-F, C-Cl, P-O, S=O) are not
                    # proof of a group.
                    "specificity": (hi - lo) + 2 * tol,
                })
                break
    # Rank by how diagnostic the range is for this particular wavenumber.
    #
    # Two things matter: how wide the range is, and how squarely the
    # wavenumber falls inside it. A 60 cm^-1 band centred on the wavenumber is
    # a genuine group frequency; a 200 cm^-1 sweep that merely contains it is
    # not. The book itself warns that the broad fingerprint bands (C-F, C-Cl,
    # P-O, S=O) are not proof of a group.
    #
    # The range is EXTENDED by its tolerance first, because a range quoted as
    # "2246 +/- 30" really covers 2216-2276. The centrality is then measured
    # against the NOMINAL centre, because the book's quoted value IS the
    # centre: a range of "1100 +/- 50" is centred on 1100, so a band at 1042
    # is inside it but is not central in it - and that is the honest reading.
    for d in out:
        r = d["range"]
        lo, hi = r["lo"], r["hi"]
        if lo > hi:
            lo, hi = hi, lo
        tol = r.get("tolerance", 0)
        elo, ehi = lo - tol, hi + tol
        width = max(1.0, (ehi - elo))
        half = width / 2.0
        # How central is the wavenumber? 1.0 at the centre, 0 at the edge.
        centrality = 1.0 - min(1.0, abs(d["distance"]) / half)
        # A band whose CENTRE is on the wavenumber is far better evidence
        # than one that merely reaches it: at 1651 the C=C (1660-1630)
        # beats the amide (1690-1650), and at 2250 the nitrile (2246)
        # beats the isocyanate (2300-2250). So centrality scales the score
        # quadratically - a band at the edge of its range is strongly
        # penalised.
        centrality = centrality ** 2
        # How narrow is the range? A 60 cm^-1 band centred on the wavenumber
        # is far better evidence than a 200 cm^-1 sweep.
        narrow = 1.0 / (1.0 + (width / 60.0))
        # The score is a PENALTY: lower is better. A perfect match (narrow
        # and dead centre) scores near zero.
        d["score"] = (1.0 - 0.55 * centrality) * (1.0 / narrow) * 100.0

    # A band the book calls unreliable (S-S is "vw and not useful in the IR",
    # the cis C-H wag is "not a good group frequency", C-Cl is "not a good
    # group frequency") must never be the TOP candidate for a band.
    #
    # A NUISANCE group is one that is real but rare, and that the book warns
    # about: the siloxane, whose "extremely intense" band can "dominate the
    # spectrum" (Ch. 9 IV). It is offered, but it must not displace the
    # ordinary C-O band of an ether or an alcohol.
    nuisance = set(KB.get("_nuisance_groups", []))
    for d in out:
        if d["group"]["id"] in UNRELIABLE:
            d["score"] = d["score"] * 100.0
        elif d["group"]["id"] in nuisance:
            d["score"] = d["score"] * 10.0
        else:
            # how common the group is: a routine group the books list with
            # its frequency should win a band over one they warn about
            common = d["group"].get("commonness", 0.5)
            d["score"] = d["score"] / common

    # When a band is the harmonic of a strong olefin out-of-plane bend, the
    # OVERTONE is the better reading and the carbonyl must not win on score
    # alone (Ch. 3 III.B.5: 2 x 910 = 1820, 2 x 890 = 1780).
    overtone_present = False
    if wavenumbers:
        for base in (910, 890):
            if any(abs(w - base) <= 12 for w in wavenumbers):
                if any(abs(w - 2 * base) <= 45 for w in wavenumbers):
                    overtone_present = True
    if overtone_present:
        for d in out:
            if d["group"]["id"] == "carbonyl":
                d["score"] = d["score"] * 20.0

    # A RANGE rather than a band - a 200 cm^-1 sweep or more - is a REGION of
    # the spectrum, not a group frequency. The book lists such ranges (the
    # P-H at 2505-2222, the Si-H at 2280-2050, the isothiocyanate at
    # 2300-2000) to say where to LOOK, not to identify a group. So a region
    # can be listed as a candidate but never as the top one.
    for d in out:
        r = d["range"]
        lo, hi = r["lo"], r["hi"]
        if lo > hi:
            lo, hi = hi, lo
        if (hi - lo) > 150:
            d["score"] = d["score"] * 100.0
            d["region_only"] = True
    # The book resolves the C#C / C#N ambiguity with the Raman effect
    # (Table 12.1): a C#N is strong in BOTH effects, while a disubstituted
    # C#C is very weak in the IR but strong in the Raman.
    #
    # So in the IR the nitrile is the better reading (the acetylene's IR band
    # is "vw"), and in the Raman the acetylene is the better reading -
    # but only if the nitrile is not itself present, because the nitrile is
    # strong in the Raman too.
    nitrile_here = any(d["group"]["id"] == "nitrile" for d in out)
    for d in out:
        g = d["group"]
        if g["id"] == "cc_triple" and d["range"].get("tolerance", 0) >= 30:
            # a disubstituted acetylene: strong in the Raman, very weak in the IR
            d["raman_preferred"] = (spectrum == "raman" and not nitrile_here)
            if spectrum != "raman":
                d["score"] = d["score"] * 4.0
        elif g["id"] == "nitrile":
            # strong in BOTH effects, so it is the better reading whenever it
            # is present
            d["raman_preferred"] = True
            d["score"] = d["score"] * 0.4

    out.sort(key=lambda d: (d["score"], d["distance"],
                             -(intensity_rank(d["range"].get("intensity")) or 0)))
    return out


def diagnostic_hits(wavenumber):
    """Deprecated: rules are now structured, so use interpret._rule_matches.

    Kept for callers that want the single-band view of the rule set.
    """
    out = []
    for dname, block in DIAG.items():
        for rule in block["rules"]:
            windows = rule.get("bands", [])
            if not windows:
                continue
            lo, hi = windows[0]
            if lo > hi:
                lo, hi = hi, lo
            if lo - 12 <= wavenumber <= hi + 12:
                out.append({"category": dname, "then": rule["then"],
                            "source": block.get("source", "")})
    return out


def table(name):
    return TABLES.get(name)


def methyl_heteroatom(wn, tol=8):
    """Which heteroatom could carry a methyl group, given the CH3 umbrella bend."""
    out = []
    for el, val in KB["methyl_heteroatom"]["map"].items():
        if abs(val - wn) <= tol:
            out.append((el, val))
    return out


def summary():
    lines = ["IR/Raman group-frequency knowledge base",
             "source: %s" % KB["_meta"]["source"], ""]
    by_cat = {}
    for g in GROUPS:
        by_cat.setdefault(g.get("category", "other"), []).append(g)
    for cat in sorted(by_cat):
        lines.append("[%s]" % cat)
        for g in by_cat[cat]:
            rng = ", ".join("%s-%s" % (r["lo"], r["hi"]) for r in g["ranges"])
            lines.append("  %-42s %s" % (g["name"], rng))
        lines.append("")
    return "\n".join(lines)
