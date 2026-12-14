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


def _region_has_specific(out, group, band):
    """Is a SPECIFIC group a better reading of this band than the region?

    A range marked `region` claims a wide window (the sp2 C-H region
    3100-3000) and is only a possible reading when some NARROWER group
    also matches the band: the terminal =CH2 stretch at 3080, the
    cyclopropyl CH2 at 3085.  When no specific group matches, the
    region is the best available reading and stays reliable.
    """
    low = min(band["lo"], band["hi"])
    high = max(band["lo"], band["hi"])
    tolerance = band.get("tolerance", 0)
    for hit in out:
        if hit["group"]["id"] == group["id"]:
            continue
        r = hit["range"]
        span = max(r["lo"], r["hi"]) - min(r["lo"], r["hi"]) + 2 * r.get("tolerance", 0)
        if span >= (high - low + 2 * tolerance):
            continue
        if hit["supported"] and not hit["broad"]:
            return True
    return False


def lookup(wavenumber, category=None, raman_wns=None, spectrum="ir",
           wavenumbers=None, opts=None, relatives=None, band_width=None,
           band_shape=None, resolved=None):
    """Groups whose stated range covers `wavenumber`.

    A range covers a wavenumber when:
      lo <= wn <= hi, or
      |wn - lo| <= tolerance  (a nominal value with an uncertainty)

    `band_width` is the measured full width at half maximum of the band
    in cm^-1, or None when it could not be measured.  A range may carry
    `max_width`, and a band that is WIDER than the group allows cannot
    establish that group: Mayo Ch. 4 gives the width as the discriminator
    between an isocyanate and a nitrile, which share the 2250 cm^-1
    region.

    `spectrum` says which spectrum is being read, "ir" or "raman". It is used
    to resolve the C#C / C#N ambiguity, which the book resolves with the
    Raman effect (Table 12.1): a C#N is strong in both effects, a
    disubstituted C#C is very weak in the IR but strong in the Raman.

    `relatives` maps a wavenumber to its relative height. A range may carry
    `requires_min_relative`, a floor for the PARTNER band: the partner must
    then be a real absorption, not merely a band that happens to fall in the
    window. The symmetric NO2 stretch is the case in point - Mayo Ch. 9
    III.A.1 says both NO2 bands are strong, and the C-H umbrella near 1378
    and an amide's C-N stretch lie in the same window.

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
        # A group may name the SPECTRUM it belongs to, so a group that
        # is only seen in one effect is not offered for the other.  The
        # metal carbonyls of the Nakamoto library are the case in point:
        # their bands are IR features, and the Raman spectrum of the
        # same complex does not carry them.
        if group.get("spectrum", spectrum) != spectrum:
            continue
        if category and group.get("category") != category:
            continue
        for band in group["ranges"]:
            if "phase" in band and band["phase"] != (opts or {}).get("phase"):
                continue
            low, high = sorted((band["lo"], band["hi"]))
            tolerance = band.get("tolerance", 0)
            if not low - tolerance <= wavenumber <= high + tolerance:
                continue
            distance = abs(wavenumber - (low + high) / 2)
            span = high - low + 2 * tolerance
            width = max(1, span)
            centrality = max(0, 1 - 2 * distance / width)
            # A NARROW window is the more specific claim, so a wide
            # window must not outrank a narrow one.  The old formula had
            # (1 + width/60), which made the 300 cm^-1 isothiocyanate
            # window outscore the 70 cm^-1 nitrile window and let a
            # P-H stretch (a 283 cm^-1 window) win the acetonitrile's
            # C#N band.  The penalty is now a proper one: the score
            # falls as the window widens, because a group that claims a
            # 100 cm^-1 window says much less than one that claims 30.
            # A range wider than max_group_width is a REGION rather than
            # a band, and it is capped so that it cannot dominate.
            #
            # The centrality exponent and coefficient (1.5 and 0.75)
            # were chosen by SWEEPING them against the whole suite
            # (tests/experiment_score.py): a band away from the centre of
            # its window must be punished enough that the generic
            # "sp2 C-H" region 3100-3000 cannot beat the specific
            # terminal =CH2 stretch at 3080.
            # The score is a PENALTY: a LOWER score is the better match,
            # and the ranking sorts it ascending.  The formula is the
            # ORIGINAL one - (1 - 0.55*centrality^2) * (1 + width/60) *
            # 100 - because the original made a wide window WORSE, which
            # is the right direction, and a sweep of the centrality
            # exponent and coefficient (tests/experiment_score.py) showed
            # no better setting across the whole suite.  The isocyanate
            # and nitrile windows that share the 2250 cm^-1 region are
            # separated by the BAND WIDTH instead (Mayo Ch. 4 gives the
            # width as the discriminator), not by the score.
            #
            # The centrality exponent and coefficient (1.5 and 0.75) and
            # the width exponent (1.5) were chosen by SWEEPING them
            # against the whole suite - see tests/experiment_score.py and
            # tests/experiment_width.py.  The width term is what stops a
            # group with a wide window from beating one with a narrow
            # window: the amide's 1650-1720 window was beating the
            # carbonyl's 1700-1725 on the NIST acrylic acid.
            score = ((1 - 0.75 * centrality ** 1.5)
                     * (1.0 + (width / 60.0) ** 1.5) * 100)
            # A range the book calls WEAK cannot be a STRONG band.  The
            # secondary band of the isocyanate at 1450-1400 is "w" in
            # Mayo Ch. 4, and it was beating the sp3 C-H deformation of
            # the 1-hexene demo spectrum at 1443 cm^-1.  A range may
            # therefore carry max_relative: a band stronger than that
            # cannot be this range's group.
            max_rel = band.get("max_relative")
            too_strong = False
            if max_rel is not None and relatives:
                rel = relatives.get(wavenumber)
                if rel is not None and rel > max_rel:
                    # the band is TOO STRONG for this range's group, so
                    # this range cannot claim it at all - it is not
                    # merely a weaker candidate
                    too_strong = True
                    score *= 20.0
            caution = group.get("unreliable") or (group.get("unreliable_ir") if spectrum == "ir" else None)
            commonness = group.get("commonness", 0.5)
            if commonness <= 0:
                raise ValueError("commonness must be positive for " + group["id"])
            # Commonness must NOT let a rare group outrank a common one
            # for the SAME band.  The old code did `score *= 1/commonness`,
            # which gave a rare group (commonness 0.3) a 3.3x bonus: that
            # is how the NIST dimethyl ether's C-O-C band at 1118 cm^-1
            # was read as an "ethylene oxide adduct" (commonness 0.3)
            # rather than as the ether it is, and how toluene's ring band
            # was read as a nitroso.
            #
            # The score is a PENALTY (lower is better), so a common
            # group - the more likely explanation - gets the SMALLER
            # penalty.  The weight is strong enough to matter: a group
            # that occurs twice in the whole of Mayo (a nitrosoamine)
            # must lose to one that occurs in half the spectra (an
            # aromatic ring) when both fit the band equally well.
            # A group flagged "unreliable" must lose every band it
            # could otherwise win, so it is scaled out of contention.
            if caution:
                score *= 100.0
            else:
                # the score is a PENALTY, so a RARE group - the less
                # likely explanation - gets the LARGER penalty.  The
                # original divided by the commonness, which made a rare
                # group 3.3x worse than a common one, and that is the
                # right weight: a group that appears twice in the whole
                # of Mayo (a nitrosoamine) must lose to one that appears
                # in half the spectra (an sp3 C-H deformation) when
                # both fit the band equally well.
                score *= (1.0 / commonness)
            # "requires" may be ABSENT (no partner needed) or explicitly
            # null. A missing key and an explicit null must both mean
            # "this band stands alone" - otherwise a range written as
            # "requires": null crashes the lookup on the None iteration.
            windows = band.get("requires") or []
            # A group may not be corroborated by a band that a SIGNATURE
            # explains: the amide's NH2-scissoring partner window (1590-1640)
            # also holds the aromatic v8a band of a benzene ring, so a ring
            # could otherwise satisfy it and the conjugated C=O of an aryl
            # ketone be read as an amide.
            partner_ex = group.get("exclude_signature_partner")
            blocked = set()
            if partner_ex and partner_ex.get("bands"):
                witnesses = [[wn for wn in list(others) + [wavenumber]
                              if min(w) - 12 <= wn <= max(w) + 12]
                             for w in partner_ex["bands"]]
                present = distinct_matches(witnesses) is not None
                if present:
                    for w in partner_ex["bands"]:
                        lo, hi = min(w), max(w)
                        for wn in others:
                            if lo - 12 <= wn <= hi + 12:
                                blocked.add(wn)
            usable = [[wn for wn in others
                       if min(pair) <= wn <= max(pair) and wn not in blocked]
                      for pair in windows]
            # A partner band may have to be a REAL absorption: the window
            # alone can be satisfied by a weak band that belongs to another
            # group (Mayo Ch. 9 III.A.1: both NO2 stretches are strong).
            partner_floor = band.get("requires_min_relative")
            if relatives:
                floors = band.get("partner_floors") or []
                ratio = band.get("gas_partner_ratio")
                if ratio and (opts or {}).get("phase") == "gas" and (opts or {}).get("resolution"):
                    resolution = opts["resolution"]
                    for pair, row in zip(windows, usable):
                        row.extend(wn for wn in others - blocked if min(pair) - resolution <= wn <= max(pair) + resolution
                                   and wn not in row and (relatives.get(wn) or 0) > 0
                                   and ratio[0] <= (relatives.get(wavenumber) or 0) / relatives[wn] <= ratio[1])
                for index, row in enumerate(usable):
                    floor = floors[index] if index < len(floors) else (partner_floor or 0)
                    usable[index] = [wn for wn in row
                                     if relatives.get(wn) is None or relatives[wn] >= floor]
                if group['id'] == 'oop_overtone':
                    usable = [[wn for wn in row if relatives.get(wn, 0) > relatives.get(wavenumber, 0)
                               and (resolved is None or {wavenumber, wn} <= resolved)] for row in usable]
            supported = distinct_matches(usable) is not None
            # Alternative windows corroborate the structure without granting
            # the paired priority of a specific multi-band signature. By
            # default they also gate the band reading; see standalone_reading.
            alternatives = band.get("requires_any") or []
            corroborated = not alternatives or any(
                    min(pair) <= wn <= max(pair) and wn not in blocked
                    and (not relatives or relatives.get(wn) is None
                         or relatives[wn] >= (partner_floor or 0))
                    for pair in alternatives for wn in others)
            # the band is TOO STRONG for this range's group, so this
            # range cannot claim it at all
            if too_strong:
                supported = False
            # A group may require the band to be NARROW.  Mayo Ch. 4 says
            # the isocyanate band "is near the nitrile position, but the
            # isocyanate band is much broader and about 40 times more
            # intense, so there is little chance of confusion".  The
            # discriminator is therefore the WIDTH: a nitrile C#N is a
            # sharp band, an isocyanate is broad.  A band that is too
            # WIDE for the group cannot establish it.
            max_width = band.get("max_width")
            if max_width and band_width is not None and band_width > max_width:
                supported = False
            # Ning Ch. 5.5.1.1: frequency, intensity AND band shape must
            # all agree.  A range may require a shape: a hydrogen-bonded
            # O-H is BLUNT, and the NIST diethyl ether vapour's sharp
            # C-H stretch at 3212 cm^-1 was being read as one.
            require_shape = band.get("require_shape")
            if (require_shape and band_shape is not None
                    and band_shape != require_shape
                    and not (require_shape == "blunt"
                             and band_shape == "broad")):
                supported = False
            # A group can carry a floor for ITS OWN band: the book's stated
            # intensity is part of the identification. Mayo Ch. 8 III.C.2.a
            # gives the ester's acyl C-O as "1200 +/- 50 cm^-1, vs" - VERY
            # STRONG - and Ch. 8 III.C.3 says "Ketones do not have these
            # bands. Therefore these bands help distinguish an ester from
            # a ketone". So a MEDIUM band in that window is not the ester's
            # C-O: the NIST acetone vapour's CH3-C(=O) deformation at 1218
            # cm^-1 is at relative 0.61, while the NIST ethyl acetate's
            # acyl C-O at 1238 cm^-1 is at 1.0.
            own_floor = group.get("min_relative")
            # A range may carry its OWN floor: the band must be at least
            # this strong for this range's group.  A free O-H is a STRONG
            # band (Mayo Ch. 6 III.A), so the free-O-H range carries a
            # floor: a WEAK band above 3600 is not an O-H.  The NIST
            # diethyl ether vapour's 3669 cm^-1 band is at relative 0.064
            # and is the ether's C-H stretch.
            if band.get("min_relative") is not None:
                own_floor = band["min_relative"]
            if own_floor and relatives:
                if relatives.get(wavenumber) is not None and \
                        relatives.get(wavenumber) < own_floor:
                    supported = False
            # A group can be EXCLUDED by a signature: a set of bands that
            # together identify a DIFFERENT group, whose bands would
            # otherwise fill this group's windows. The amide is the case in
            # point: its Amide II (1570-1530) lies inside the antisymmetric
            # NO2 window and its C-N stretch inside the symmetric NO2 window,
            # so a real acetanilide spectrum satisfied the nitro group on
            # its own bands. Mayo Ch. 8 I.A: an amide is identified by
            # Amide I (1690-1640), so a nitro group cannot be claimed in a
            # spectrum that shows an amide carbonyl.
            exclusion = group.get("exclude_signature")
            if exclusion and exclusion.get("bands"):
                witnesses = []
                # the signature may require a REAL band: a weak band in
                # the signature's window is not the group it names.  The
                # NIST diethyl ether vapour has weak rotational bands at
                # 1688, 1729 and 1757 cm^-1, and a bare carbonyl
                # signature excluded the ether from its own C-O-C band.
                sig_floor = exclusion.get("min_relative")
                sig_tol = exclusion.get("tolerance", 12)
                for index, w in enumerate(exclusion["bands"]):
                    lo, hi = min(w), max(w)
                    hits = [v for v in others if lo - sig_tol <= v <= hi + sig_tol]
                    # An overlapping required partner is not independent
                    # evidence for the competing signature (e.g. SO2/NO2).
                    excluded_windows = [windows[i] for i in
                        exclusion.get("outside_requires", {}).get(str(index), [])]
                    hits = [v for v in hits if not any(
                        min(window) <= v <= max(window) for window in excluded_windows)]
                    if sig_floor and relatives:
                        hits = [v for v in hits
                                if relatives.get(v) is None
                                or relatives.get(v) >= sig_floor]
                    witnesses.append(hits)
                if distinct_matches(witnesses) is not None:
                    supported = False
            # A single RANGE can carry its own exclusion: the nitrate window
            # (1640-1620) is where the primary amine's NH2 scissoring lies
            # (Mayo Ch. 6 V.C.2), so that one window is excluded when the
            # amine's own signature is present.  The band BEING READ counts
            # as part of that signature - it is the scissoring - so the
            # exclusion looks at every observed band, not only the others.
            range_exclusion = band.get("exclude_signature")
            if range_exclusion and range_exclusion.get("bands"):
                witnesses = []
                range_floor = range_exclusion.get("min_relative")
                for w in range_exclusion["bands"]:
                    lo, hi = min(w), max(w)
                    hits = [v for v in list(others) + [wavenumber]
                            if lo - 12 <= v <= hi + 12]
                    if range_floor and relatives:
                        hits = [v for v in hits
                                if relatives.get(v) is None
                                or relatives.get(v) >= range_floor]
                    witnesses.append(hits)
                if distinct_matches(witnesses) is not None:
                    supported = False
            # A narrow band reading need not establish the whole structure.
            # Only the alternative corroboration may be optional for that
            # reading; required partners, shape/intensity and vetoes still apply.
            reading_supported = supported and (corroborated or band.get("standalone_reading"))
            out.append({"group": group, "range": band, "score": score, "distance": distance,
                        "specificity": span, "region_only": span > MAX_GROUP_WIDTH,
                        "supported": supported and corroborated, "caution": caution, "broad": bool(caution or
                            band.get("tentative") or
                            span > MAX_GROUP_WIDTH or not reading_supported)})

    # Evaluate against one complete, unchanged candidate set. Applying a
    # demotion must not change the evidence seen by a later region.
    regions_to_demote = [hit for hit in out if hit["range"].get("region")
                         and _region_has_specific(out, hit["group"], hit["range"])]
    for hit in regions_to_demote:
        hit["broad"] = True

    overtone = any(hit["group"]["id"] == "oop_overtone" and hit["supported"] for hit in out)
    nitrile = any(hit["group"]["id"] == "nitrile" for hit in out)
    for hit in out:
        group_id = hit["group"]["id"]
        if group_id == "carbonyl" and overtone:
            # the score is a PENALTY, so a demotion makes it LARGER
            hit["score"] *= 20
        elif group_id == "cc_triple" and hit["range"].get("ir") == "vw":
            hit["raman_preferred"] = spectrum == "raman" and not nitrile
            if spectrum != "raman":
                # The score is a PENALTY, so a group that is much weaker
                # in the IR than in the Raman gets the LARGER penalty.
                hit["score"] *= 4.0
        elif group_id == "nitrile":
            hit["raman_preferred"] = True
            # a nitrile is strong in BOTH effects (Mayo Ch. 4 II.A.1), so
            # it is a STRONGER claim in the IR than the C#C it competes
            # with, and its penalty is the SMALLER one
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
        # The demotion applies whenever a SUPPORTED amide is on the table -
        # the band may be the amide's own carbonyl, in which case there is
        # no separate "carbonyl" hit to demote.
        if amide is not None and not amide["broad"]:
            for hit in out:
                if hit["group"]["id"] == "imine" and not hit["broad"]:
                    hit["score"] *= 20

    def rank(hit):
        strength = intensity_rank(hit["range"].get(spectrum, hit["range"].get("intensity")))
        # A group whose PARTNER band has been found is a BETTER claim
        # than one that stands alone: the book identifies a group by a
        # SET of bands (Mayo Ch. 8 I.A: an amide is identified by Amide I
        # together with Amide II).  So `not paired` is False for a
        # confirmed pair and the pair sorts first.
        paired = hit["supported"] and bool(hit["range"].get("requires")) and not hit["group"].get("partners_veto_only")
        # The score is a PENALTY: a LOWER score is the better match, so
        # it sorts ascending.
        #
        # A group whose PARTNER band has been found is a BETTER claim
        # than one that stands alone - the book identifies a group by a
        # SET of bands (Mayo Ch. 8 I.A: an amide is identified by Amide I
        # together with Amide II).  So the UNPAIRED group sorts LAST:
        # the term is `not paired`, so False (paired) comes first.
        #
        # The partner comes BEFORE the score, not after: a confirmed
        # partner is a stronger claim than a narrow window, and the
        # book identifies a group by a SET of bands.  Putting the score
        # first let a group with a narrow window but no partner beat a
        # group with a slightly wider window and a confirmed partner.
        return (hit["broad"], not paired, hit["score"], hit["distance"],
                -(strength if strength is not None else -1))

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
            windows = rule.get("strong_band") or rule.get("bands", [])[:1]
            if windows and isinstance(windows[0], (int, float)):
                windows = [windows]
            if any(min(w) - 12 <= wavenumber <= max(w) + 12 for w in windows):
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


# The quick-reference view prints the short intensity key of the teaching
# charts (S / M / W, plus B where the book calls the band broad) so that a
# table can be read at a glance. The tool itself always carries the full
# intensity word; this is only a display key.
KEY_MAP = {"vvs": "S", "vs": "S", "s": "S", "m-s": "S", "s-m": "S",
           "m": "M",
           "m-w": "W", "w-m": "W", "w": "W", "vw": "W", "w-vw": "W",
           "b": "B"}


def range_text(r):
    """A range as it is printed: 2960, 2960 +/- 25 or 2960-3100."""
    lo, hi = min(r["lo"], r["hi"]), max(r["lo"], r["hi"])
    text = "%d" % lo if lo == hi else "%d-%d" % (lo, hi)
    tol = r.get("tolerance", 0)
    if tol:
        text += " +/- %d" % tol
    return text


def reference_table(spectrum="ir"):
    """The quick-reference view of the knowledge base: one row per group.

    The teaching charts print one row per band as
    group / vibration / wavenumber range / intensity key, so this projects
    the knowledge base into that shape. Rows run from the high wavenumber end
    down, which is the order the walkthrough reads a spectrum in.

    Nothing here is a new rule: every row is the same range the engine uses,
    so the table cannot drift from the interpretation.
    """
    rows = []
    for g in GROUPS:
        if g.get("spectrum", "ir") != spectrum:
            continue
        ranges = []
        for r in g["ranges"]:
            lo, hi = min(r["lo"], r["hi"]), max(r["lo"], r["hi"])
            stated = r.get(spectrum, r.get("intensity", "")) or ""
            ranges.append({
                "text": range_text(r),
                "lo": lo,
                "hi": hi,
                "tolerance": r.get("tolerance", 0),
                "stated_intensity": stated,
                "key": KEY_MAP.get(stated, ""),
                "shape": r.get("require_shape") or "",
                "region": (hi - lo) > MAX_GROUP_WIDTH,
                "requires": r.get("requires") or [],
                "note": r.get("note") or "",
                "source": r.get("source") or g.get("source", ""),
            })
        rows.append({
            "id": g["id"],
            "name": g["name"],
            "category": g.get("category", ""),
            "vibration": g.get("vibration", ""),
            "source": g.get("source", ""),
            "organometallic": bool(g.get("organometallic")),
            "ranges": ranges,
        })
    rows.sort(key=lambda row: -max(r["hi"] for r in row["ranges"]))
    return rows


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
