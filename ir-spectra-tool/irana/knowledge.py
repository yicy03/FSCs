"""Knowledge base for IR/Raman group frequencies.

Data distilled from:
  Mayo, D. W.; Miller, F. A.; Hannah, R. W.
  "Course Notes on the Interpretation of Infrared and Raman Spectra",
  John Wiley & Sons, 2004. ISBN 0-471-24823-1.
"""
import json
import os

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                    "data", "group_frequencies.json")

with open(DATA, encoding="utf-8") as fh:
    KB = json.load(fh)

GROUPS = KB["groups"]
TABLES = KB["tables"]
DIAG = KB["structural_diagnostics"]

MAX_GROUP_WIDTH = KB["_policy"]["max_group_width"]

INTENSITY_ORDER = KB["_policy"]["intensity_order"]
INTENSITY_RANK = {name: i for i, name in enumerate(INTENSITY_ORDER)}

# The metal-carbonyl / metal-hydride / pi-olefin / Cp / M-C / M-X library
# (Nakamoto Part B Ch. 2) is OFF by default: its windows are wide and they
# overlap the fingerprint region, so it is offered only when asked for.
ORGANOMETALLIC_POLICY = KB["_policy"].get("organometallic", {})
ORGANOMETALLIC_DEFAULT = ORGANOMETALLIC_POLICY.get("default_enabled", False)


def intensity_rank(name):
    """Rough ordering of IR band strengths; None if unknown."""
    if not name:
        return None
    name = name.strip().lower()
    if name in INTENSITY_RANK:
        return INTENSITY_RANK[name]
    return max((rank for token, rank in INTENSITY_RANK.items() if name.startswith(token)),
               default=None)


def distinct_matches(options):
    """Choose one different wavenumber per required window, in preference order."""
    def choose(index, used):
        if index == len(options):
            return []
        for wn in options[index]:
            if wn not in used:
                rest = choose(index + 1, used | {wn})
                if rest is not None:
                    return [wn, *rest]
        return None

    return choose(0, set())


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
           wavenumbers=None, opts=None):
    """Groups whose stated range covers `wavenumber`.

    A range covers a wavenumber when:
      lo <= wn <= hi, or
      |wn - lo| <= tolerance  (a nominal value with an uncertainty)

    `spectrum` says which spectrum is being read, "ir" or "raman". It is used
    to resolve the C#C / C#N ambiguity, which the book resolves with the
    Raman effect (Table 12.1): a C#N is strong in both effects, a
    disubstituted C#C is very weak in the IR but strong in the Raman.

    `opts` may carry {"organometallic": True} to include the metal-carbonyl /
    M-H / pi-olefin / Cp / M-C / M-X library (Nakamoto Part B Ch. 2). It is
    excluded unless asked for, because those windows are wide and overlap the
    fingerprint region.
    """
    out = []
    others = set(() if wavenumbers is None else wavenumbers) - {wavenumber}
    include_org_met = (opts or {}).get("organometallic", ORGANOMETALLIC_DEFAULT)
    for group in GROUPS:
        if group.get("organometallic") and not include_org_met:
            continue
        if category and group.get("category") != category:
            continue
        for band in group["ranges"]:
            low, high = sorted((band["lo"], band["hi"]))
            tolerance = band.get("tolerance", 0)
            if not low - tolerance <= wavenumber <= high + tolerance:
                continue
            distance = abs(wavenumber - (low + high) / 2)
            span = high - low + 2 * tolerance
            width = max(1, span)
            centrality = max(0, 1 - 2 * distance / width)
            score = (1 - 0.55 * centrality * centrality) * (1 + width / 60) * 100
            caution = group.get("unreliable") or (group.get("unreliable_ir") if spectrum == "ir" else None)
            commonness = group.get("commonness", 0.5)
            if commonness <= 0:
                raise ValueError("commonness must be positive for " + group["id"])
            score *= 100 if caution else 1 / commonness
            # "requires" may be ABSENT (no partner needed) or explicitly
            # null. A missing key and an explicit null must both mean
            # "this band stands alone" - otherwise a range written as
            # "requires": null crashes the lookup on the None iteration.
            windows = band.get("requires") or []
            supported = distinct_matches([[wn for wn in others if min(pair) <= wn <= max(pair)]
                                          for pair in windows]) is not None
            out.append({"group": group, "range": band, "score": score, "distance": distance,
                        "specificity": span, "region_only": span > MAX_GROUP_WIDTH,
                        "supported": supported, "caution": caution, "broad": bool(caution or
                            band.get("tentative") or span > MAX_GROUP_WIDTH or not supported)})

    overtone = any(hit["group"]["id"] == "oop_overtone" and hit["supported"] for hit in out)
    nitrile = any(hit["group"]["id"] == "nitrile" for hit in out)
    for hit in out:
        group_id = hit["group"]["id"]
        if group_id == "carbonyl" and overtone:
            hit["score"] *= 20
        elif group_id == "cc_triple" and hit["range"].get("ir") == "vw":
            hit["raman_preferred"] = spectrum == "raman" and not nitrile
            if spectrum != "raman":
                hit["score"] *= 4
        elif group_id == "nitrile":
            hit["raman_preferred"] = True
            hit["score"] *= 0.4

    # A C=O in the amide window with NO olefin out-of-plane bend is an amide
    # carbonyl, not a conjugated ketone (Mayo Ch. 8 I.C; Ning Ch. 5.2.2.1:
    # "All amides have an IR absorption frequency lower than 1690 cm^-1").
    # The olefin out-of-plane bend is what decides the two, exactly as it
    # decides a C=C against a carbonyl (Mayo Ch. 3 III.B.5): with no such
    # bend present, the 1660-1690 band cannot be an alkene, and a ketone
    # carbonyl that low is the less likely reading.
    #
    # The carbonyl is demoted only when an amide reading is on the table, so
    # a band that is simply a ketone carbonyl keeps its own reading.
    if wavenumbers and 1650 <= wavenumber < 1700:
        has_olefin_oop = any(
            min(low, high) - 12 <= w <= max(low, high) + 12
            for w in wavenumbers
            for low, high in ((885, 895), (905, 915), (960, 970), (985, 995)))
        # A group can match through SEVERAL ranges (the amide has one per
        # substitution class), so take the best amide hit, not the first:
        # the first may be the primary range, which a tertiary amide does
        # not satisfy, while the tertiary range does.
        amides = [h for h in out if h["group"]["id"] == "amide_I"]
        amide = next((h for h in amides if not h["broad"]),
                     amides[0] if amides else None)
        carbonyl = next((h for h in out if h["group"]["id"] == "carbonyl"), None)
        if (amide is not None and carbonyl is not None
                and not has_olefin_oop
                and not amide["broad"] and not carbonyl["broad"]):
            carbonyl["score"] *= 20
            # The imine C=N window (1690-1630) sits on top of the amide
            # region, but an imine is a C=N with an N-substituent and no
            # partner band to confirm it; where the amide reading is the
            # supported one, the amide is the better reading of the band.
            for hit in out:
                if hit["group"]["id"] == "imine" and not hit["broad"]:
                    hit["score"] *= 20

    def rank(hit):
        strength = intensity_rank(hit["range"].get(spectrum, hit["range"].get("intensity")))
        paired = hit["supported"] and bool(hit["range"].get("requires"))
        return hit["broad"], not paired, hit["score"], hit["distance"], -(strength if strength is not None else -1)

    best = {}
    for hit in sorted(out, key=rank):
        best.setdefault(hit["group"]["id"], hit)
    return list(best.values())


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
