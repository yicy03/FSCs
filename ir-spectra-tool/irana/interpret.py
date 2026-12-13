"""Assign functional groups to observed bands and infer structure.

Every rule here traces back to the May/Miller/Hannah course notes; the source
table or chapter is carried in each result so the reasoning stays auditable.
"""
from . import minerals as mineral_mod
from . import knowledge as kb
from . import preprocess as prep
from .peakfind import find_peaks, detect_orientation

import numpy as np

def _band_matches(peaks, lo, hi, tol=6.0):
    """Peaks whose wavenumber falls inside [lo-tol, hi+tol].

    The book writes several ranges high-to-low (e.g. "1755-1735 cm^-1"), so the
    bounds are normalised here rather than at every call site.
    """
    if lo > hi:
        lo, hi = hi, lo
    return [p for p in peaks if lo - tol <= p["wavenumber"] <= hi + tol]


def _has(peaks, lo, hi, tol=8.0):
    return bool(_band_matches(peaks, lo, hi, tol))


def _ring_supported(peaks, tol):
    ring_bands = _band_matches(peaks, 1570, 1610, tol) + _band_matches(peaks, 1490, 1510, tol)
    return any(p["relative"] >= 0.08 for p in ring_bands) or (bool(ring_bands) and _has(peaks, 3010, 3110, tol))


def _wn_text(wn):
    return str(int(wn)) if float(wn).is_integer() else str(wn)


def _strength_label(rel, intensity_hint):
    """Combine measured relative height with the book's stated intensity."""
    if rel >= 0.55:
        measured = "strong"
    elif rel >= 0.25:
        measured = "medium"
    else:
        measured = "weak"
    best = kb.intensity_rank(intensity_hint)
    if best is None:
        return measured
    if best >= 5 and measured == "weak":
        return "weak (expected strong)"
    if best <= 1 and measured == "strong":
        return "strong (expected weak)"
    return measured


def _rule_matches(rule, peaks, tol=8.0, carbonyl=(), overtones=(), widths=None, assigned=None):
    """Return distinct witnesses for each required band, plus optional support."""
    widths = widths or {}
    tol = rule.get("tolerance", tol)
    if set(rule.get("exclude_assigned", ())).intersection((assigned or {}).values()):
        return False, []
    if any(_band_matches(peaks, *window, tol) for window in rule.get("exclude", [])):
        return False, []
    for lo, hi, floor in rule.get("exclude_significant", []):
        if any(p["relative"] >= floor for p in _band_matches(peaks, lo, hi, tol)):
            return False, []
    if rule.get("single_amide_nh") and sum(group == "nh_stretch" for wn, group in (assigned or {}).items()
                                           if 3180 <= wn <= 3550) != 1:
        return False, []
    if "nh_count" in rule and len({p["wavenumber"] for p in _band_matches(peaks, 3200, 3500, tol)}) != rule["nh_count"]:
        return False, []
    if rule.get("no_olefin_oop") and any(_band_matches(peaks, *window, tol) for window in
            ((885, 895), (905, 915), (960, 970), (985, 995))):
        return False, []
    windows = [rule["strong_band"]] if "strong_band" in rule else [[w] for w in rule.get("bands", [])]
    if not windows:
        return False, []
    if rule.get("require_c_c"):
        windows.append([(1630, 1680)])
    optional = []
    for window in rule.get("support", []):
        (optional if rule.get("support_optional") else windows).append([window])
    options = []
    for index, alternatives in enumerate(windows + optional):
        hits = {p["wavenumber"]: p for window in alternatives for p in _band_matches(peaks, *window, tol)
                if not rule.get("require_above_noise") or p.get("above_noise")}
        group = rule.get("assigned_groups", {}).get(str(index))
        if group:
            hits = {wn: p for wn, p in hits.items() if assigned and assigned.get(wn) == group}
        compatible = rule.get("compatible_assignment", {}).get(str(index))
        if compatible and assigned:
            hits = {wn: p for wn, p in hits.items() if assigned.get(wn, compatible) == compatible}
        if rule.get("no_carbonyl") or (index == 1 and rule.get("require_c_c")):
            hits = {wn: p for wn, p in hits.items() if wn not in carbonyl}
        if index == 0 and rule.get("no_overtone"):
            hits = {wn: p for wn, p in hits.items() if wn not in overtones}
        if index == 0 and ("count" in rule or "strong_fraction" in rule):
            if len(hits) < rule.get("count", 1):
                return False, []
            strong = sum(p["relative"] >= rule.get("min_relative", 0.6) for p in hits.values())
            if strong < rule.get("strong_fraction", 0) * len(hits):
                return False, []
        # min_relative qualifies the PRIMARY band (window 0). It must not
        # floor the PARTNER windows: a partner band is evidence that the
        # group is there, not a measure of it, and several partners are
        # weak by nature (the 2600 cm-1 acid sum tones, the Amide II band).
        # A rule states a floor for each partner with partner_min_relative.
        if index == 0:
            floor = rule.get("min_relative", 0)
        else:
            partner_floors = rule.get("partner_min_relative") or []
            floor = partner_floors[index - 1] if index - 1 < len(partner_floors) else 0
        ceiling = rule.get("max_relative", 1)
        if index == 0 and rule.get("intensity") == "weak":
            hits = {wn: p for wn, p in hits.items() if p["relative"] < 0.25}
        if index == 0 and rule.get("intensity") == "medium-to-strong":
            floor = max(floor, 0.25)
        hits = sorted((p for p in hits.values() if floor <= p["relative"] <= ceiling),
                      key=lambda p: -p["relative"])
        options.append({p["wavenumber"]: p for p in hits})
    required = options[:len(windows)]
    broader = rule.get("broader_than_primary")
    if broader:
        # Mayo Ch. 9 III.B.2: the SiMe3 pair is "broader than 1270 cm-1".
        # IV.A: the Si-O-Si stretch is “1100–1000 cm-1 (vvs, vb in IR, w in the Raman)”.
        chosen = None
        for wn in required[0]:
            width = widths.get(wn)
            if not width or ("max_primary_width" in rule and width >= rule["max_primary_width"]):
                continue
            eligible = [[wn]] + [
                [w for w in hits if (widths.get(w) or 0) > width] if i in broader else hits
                for i, hits in enumerate(required[1:], 1)]
            chosen = kb.distinct_matches(eligible)
            if chosen is not None:
                break
    else:
        chosen = kb.distinct_matches(required)
    if chosen is None:
        return False, []
    matched = [[opts[wn]] for opts, wn in zip(options, chosen)]
    if "count" in rule or "strong_fraction" in rule:
        matched[0] = list(options[0].values())
        if len(matched[0]) < rule.get("count", 1):
            return False, []
    for index, opts in enumerate(options[len(windows):], len(windows)):
        extra = next((wn for wn in opts if wn not in chosen and
                      (index not in (broader or []) or (widths.get(wn) or 0) > widths[chosen[0]])), None)
        if extra is not None:
            matched.append([opts[extra]])
            chosen.append(extra)
    if rule.get("weaker_first") and matched[0][0]["relative"] >= matched[1][0]["relative"]:
        return False, []
    if rule.get("split_primary"):
        anchor = matched[0][0]["wavenumber"]
        radius = (widths.get(anchor) or 0) / 2
        lobes = [peak for peak in peaks if 0 < abs(peak["wavenumber"] - anchor) <= radius
                 and peak["relative"] >= rule["min_relative"]]
        if not lobes:
            return False, []
        matched[0].extend(lobes)
    if rule.get("exclude_carbonate") and mineral_mod.family_of_peaks(peaks) == "carbonate":
        return False, []
    # A rule's PARTNER band may be excluded by a signature: the partner
    # window of the amide rule (the NH2 scissoring, 1590-1640) also holds
    # the aromatic v8a band of a benzene ring, so a ring could otherwise
    # satisfy it and an aryl ketone's C=O be read as an amide.
    partner_ex = rule.get("exclude_signature_partner")
    if partner_ex:
        signature_present = all(
            _band_matches(peaks, w[0], w[1], tol) for w in partner_ex.get("bands", []))
        if signature_present:
            # every band that could fill the partner windows is excluded
            blocked = set()
            for w in partner_ex.get("bands", []):
                for p in _band_matches(peaks, w[0], w[1], tol):
                    blocked.add(p["wavenumber"])
            for wi in range(1, len(windows)):
                options[wi] = {wn: v for wn, v in options[wi].items()
                               if wn not in blocked}
    # a rule may be excluded by a SIGNATURE: a set of bands that together
    # identify a different group (the ketone rule is excluded by the
    # carboxylic-acid dimer signature). The rule is excluded only when the
    # WHOLE signature is present - a missing window means the signature is
    # absent, so the rule still applies.
    signature = rule.get("exclude_signature")
    if signature:
        all_present = True
        for w in signature.get("bands", []):
            if not _band_matches(peaks, w[0], w[1], tol):
                all_present = False
                break
        if all_present:
            # The signature may state how STRONG its bands must be and how
            # WIDE they must be.  Without those the signature is a window
            # alone, and a window alone is not a group: the carboxylic
            # acid's O-H envelope is 2500-3300, which also holds every
            # C-H stretch, so a spectrum with a C-H band at 2881 and an
            # amide carbonyl was being read as an acid.  Mayo Ch. 6 IV.B
            # calls the acid's O-H "VERY broad", so the signature asks
            # for a BAND, and the measured width is what tells it apart
            # from a C-H stretch.
            floor = signature.get("min_relative")
            if floor is not None:
                best = 0.0
                for w in signature.get("bands", []):
                    for p in _band_matches(peaks, w[0], w[1], tol):
                        best = max(best, p.get("relative", 0.0))
                if best < floor:
                    all_present = False
            maxw = signature.get("max_width")
            if all_present and maxw is not None:
                widest = 0.0
                for w in signature.get("bands", []):
                    for p in _band_matches(peaks, w[0], w[1], tol):
                        widest = max(widest, widths.get(p["wavenumber"]) or 0.0)
                if widest <= maxw:
                    all_present = False
            minw = signature.get("min_width")
            if all_present and minw is not None:
                widest = 0.0
                for w in signature.get("bands", []):
                    for p in _band_matches(peaks, w[0], w[1], tol):
                        widest = max(widest, widths.get(p["wavenumber"]) or 0.0)
                if widest < minw:
                    all_present = False
        if all_present:
            return False, []
    return True, matched


def expected_classes():
    """The functional-group classes a user may name for a sample."""
    return {k: v for k, v in kb.KB.get("expected_classes", {}).items()
            if not k.startswith("_")}


def expected_groups(expect):
    """The knowledge-base groups whose bands belong to an expected class."""
    known = expected_classes()
    out = set()
    for key in expect or []:
        spec = known.get(key)
        if spec:
            out.update(spec["groups"])
    return out


def classes_of(finding):
    """Which expected classes a whole-spectrum finding asserts (may be several)."""
    topic = finding.get("topic", "")
    text = (finding.get("conclusion") or "").lower()
    out = []
    for key, spec in expected_classes().items():
        for want_topic, keyword in spec["asserts"]:
            if topic == want_topic and keyword.lower() in text:
                out.append(key)
                break
    return out


def check_expected(assignments, findings, expect):
    """Check each expected class against the evidence.

    The expectation never changes what the spectrum says. Every verdict is
    read off the findings and the band candidates the tool already produced,
    so a class the spectrum does not support comes back as "band" (a band is
    read as that class, but no whole-spectrum rule confirms it), "overlapped"
    (bands fall in the class's windows without a reliable assignment) or
    "missing" - never as a confirmation.
    """
    known = expected_classes()
    expect = [key for key in (expect or []) if key in known]
    out = []
    for key in expect:
        spec = known[key]
        asserted = [f for f in findings if key in classes_of(f)]
        strong = [f for f in asserted if f.get("confidence") in ("high", "medium")]
        evidence, overlapped, missing, seen_bands = [], [], [], set()
        for a in assignments or []:
            for c in a["candidates"]:
                if c["group_id"] not in spec["groups"]:
                    continue
                mark = (a["wavenumber"], c["name"])
                if mark in seen_bands:
                    continue
                seen_bands.add(mark)
                needs = c.get("needs_also") or []
                row = {"wavenumber": a["wavenumber"], "name": c["name"],
                       "relative": a.get("relative", 0.0), "needs_also": needs}
                (evidence if not c.get("broad") else overlapped).append(row)
                for window in needs:
                    missing.append("%d-%d" % (min(window), max(window)))
        # the strongest bands first, and only as many as a reader can use
        order = lambda row: -row["relative"]
        evidence.sort(key=order)
        overlapped.sort(key=order)
        if strong:
            status = "found"
        elif asserted:
            status = "possible"
        elif evidence:
            status = "band"
        elif spec.get("without_evidence"):
            status = spec["without_evidence"]
        elif overlapped:
            status = "overlapped"
        else:
            status = "missing"
        # what the spectrum supports INSTEAD, when the expected class is not found
        competing = []
        if status != "found":
            for f in findings:
                if f.get("confidence") not in ("high", "medium"):
                    continue
                classes = classes_of(f)
                if classes and key not in classes:
                    competing.append(f["conclusion"])
        out.append({
            "class": key,
            "label": spec["label"],
            "status": status,
            "evidence": evidence[:8],
            "overlapped": overlapped[:8],
            "missing": sorted(set(missing)),
            "needs": spec["needs"],
            **({"conclusion": spec["verdict_notes"][status]}
               if status in spec.get("verdict_notes", {}) else {}),
            "findings": [f["conclusion"] for f in asserted],
            "competing": competing,
        })
    return out


def _ir_demotions(peak, tol):
    return {rule["demote_ir"]: rule["then"] for rule in kb.DIAG.get("strength_and_shape", {}).get("rules", [])
            if "demote_ir" in rule and _rule_matches(rule, [peak], tol)[0]}


def _demote_all_but_best(candidates):
    """Keep at most one reliable candidate; demote the rest.

    The candidates arrive in score order (the narrowest and most central
    match first), so the first one is the best supported reading.
    """
    reliable = [c for c in candidates if not c["broad"]]
    for i, c in enumerate(reliable):
        if i > 0:
            c["broad"] = True
            c["caution"] = ("another group is a better match for this band; on "
                            "its own this band does not identify the group "
                            "(Ch. 9)")
    return candidates


def assign_bands(peaks, raman_peaks=None, tol=6.0, spectrum="ir", opts=None,
                 widths=None, shapes=None):
    """Assign each observed band to candidate groups.

    `spectrum` says which spectrum is being read, "ir" or "raman". It decides
    between groups that share a region: the book's Table 12.1 says a C#N is
    strong in BOTH effects while a disubstituted C#C is very weak in the IR
    but strong in the Raman.

    `widths` maps a wavenumber to its measured full width at half maximum.
    A group may require the band to be NARROW, and the width is what
    separates an isocyanate from a nitrile (Mayo Ch. 4).

    `shapes` maps a wavenumber to its measured band shape ("sharp",
    "blunt" or "broad").  Ning Ch. 5.5.1.1 requires frequency, intensity
    AND shape to agree, so a group may require a shape: a hydrogen-bonded
    O-H is BLUNT, and the NIST diethyl ether vapour's sharp C-H stretch
    at 3212 cm^-1 was being read as one.

    `opts` may carry {"organometallic": True} to include the Nakamoto
    organometallic library; it is off by default.
    """
    opts = opts or {}
    widths = widths or {}
    shapes = shapes or {}
    assignments = []
    # the groups the user said the sample contains; a candidate carries the
    # tag so the reading can be followed, but the tag never changes the
    # scoring - the expectation is checked against the evidence, not assumed
    expected = expected_groups(opts.get("expect"))
    contextual, witnesses = set(), {}
    for block in kb.DIAG.values():
        for rule in block["rules"]:
            groups = rule.get("witness_groups")
            if not groups or rule.get("spectrum", spectrum) != spectrum:
                continue
            if not rule.get("additional_witness"):
                contextual.update(group for group in groups if group)
            ok, matched = _rule_matches(rule, peaks, tol, widths=widths)
            if ok:
                witnesses.update((peak["wavenumber"], group) for group, band in zip(groups, matched)
                                 if group for peak in band)
    unsupported_ring = (set(expected_classes()["aromatic"]["groups"])
                        if "sime_me" in witnesses.values() and not _ring_supported(peaks, tol) else set())
    all_wns = [p["wavenumber"] for p in peaks]
    # the relative height of every observed band, so a rule can insist that
    # its PARTNER band is a real absorption and not a weak band that merely
    # falls in the window (Mayo Ch. 9 III.A.1: both NO2 stretches are strong)
    all_relatives = {p["wavenumber"]: p.get("relative", 1.0) for p in peaks}
    for p in peaks:
        hits = kb.lookup(p["wavenumber"], spectrum=spectrum,
                         wavenumbers=all_wns, opts=opts,
                         relatives=all_relatives,
                         band_width=widths.get(p["wavenumber"]),
                         band_shape=(shapes.get(p["wavenumber"]) or {}).get("shape"))
        entry = {
            "wavenumber": p["wavenumber"],
            "relative": p["relative"],
            # whether the band stands far enough above the trace's own
            # noise to establish a group on its own, which is what the
            # reliability floor below takes into account.  The DECISION
            # is carried, not the ratio: the two engines compute the
            # prominence slightly differently, so a ratio that sat on a
            # bucket edge could differ while the decision agreed.
            "above_noise": bool(p.get("above_noise")),
            "candidates": [],
            "structure_notes": [],
        }
        demotions = _ir_demotions(p, tol) if spectrum == "ir" else {}
        witness = witnesses.get(p["wavenumber"])
        hits.sort(key=lambda hit: hit["group"]["id"] != witness)
        for h in hits:
            g = h["group"]
            # Mayo Ch. 9: "One usually cannot identify the presence of P from
            # the IR spectrum."  "Except for fluorine, the halogens do not
            # have good group frequencies."
            #
            # Such a group is still WORTH MENTIONING - the band is in the
            # right window and the reader may know from other means that P
            # is present - but it can never be the reliable reading of the
            # band.  So it is listed as a candidate and FORCED to be
            # unreliable, and the class it belongs to is recorded as a
            # limitation.  Dropping the candidate entirely would lose the
            # information the book keeps, and the knowledge base's own
            # test for Appendix 1 asks for exactly this: the halogen is
            # OFFERED, and it is NOT ranked as reliable.
            reference_only = g.get("reference_only")
            if reference_only:
                limits = entry.setdefault("limitations", [])
                if reference_only not in limits:
                    limits.append(reference_only)
            r = h["range"]
            stated = r.get(spectrum, r.get("intensity", ""))
            cand = {
                "group_id": g["id"],
                "name": g["name"],
                "category": g.get("category", ""),
                "vibration": g.get("vibration", ""),
                "expected": g["id"] in expected,
                "range": "%d-%d" % (r["lo"], r["hi"]),
                "tolerance": r.get("tolerance", 0),
                "stated_intensity": stated,
                "note": r.get("note", ""),
                "source": r.get("source", g.get("source", "")),
                "measured": _strength_label(p["relative"], stated),
                "specificity": h["specificity"],
                "broad": h["broad"],
            }
            if reference_only:
                # a group the book says cannot be identified from the IR
                # can never be the reliable reading of a band
                cand["broad"] = True
                cand["caution"] = (
                    "the book says this group cannot be identified from the "
                    "IR spectrum alone (Mayo Ch. 9), so it is a reference "
                    "only")
            # a group that needs a second band (or bands) cannot be
            # established on one band alone
            if not h["supported"]:
                # a range with no partner reports no partner: the key is
                # OMITTED rather than set to null, so that the browser
                # engine and this one produce the same record
                needs = r.get("requires")
                if needs:
                    cand["needs_also"] = needs
            if r.get("tentative"):
                cand["caution"] = r["tentative"]
            if g["id"] in demotions:
                cand["broad"] = True
                cand["caution"] = demotions[g["id"]]
            if h["caution"]:
                cand["caution"] = h["caution"]
                cand["unreliable"] = True
            if witness == g["id"] and g.get("pattern_note") and h["supported"]:
                cand.update(broad=False, unreliable=False, caution=g["pattern_note"], note=g["pattern_note"])
            if g["id"] in contextual and g["id"] != witness:
                cand["broad"] = True
                cand["caution"] = "The corroborating band pattern is not established."
            if g["id"] in unsupported_ring:
                cand["broad"] = True
                cand["caution"] = "The Si-methyl pattern overlaps ring modes; independent aromatic ring evidence is missing."
            if g.get("rules"):
                cand["rules"] = g["rules"]
            # Raman evidence: Table 12.1 says a group weak in the IR but
            # strong in the Raman is exactly the one you need the Raman
            # spectrum to see. Mark it so the two can be told apart.
            complement = kb.KB["ir_raman_complementarity"]
            cand["raman_strong"] = g.get("raman_mode") in complement["weak_ir_strong_raman"]
            if cand["raman_strong"] and raman_peaks:
                cand["raman_confirmed"] = any(
                    abs(w["wavenumber"] - p["wavenumber"]) <= 25
                    for w in raman_peaks)
            entry["candidates"].append(cand)

        # Only ONE group may be the reliable reading of a band. A band alone
        # cannot identify a group (Mayo Ch. 9: "finding a band at the expected
        # frequency is not adequate evidence for the presence of the group"),
        # so every other candidate becomes a possibility.
        _demote_all_but_best(entry["candidates"])

        # A band at or under the noise cannot be a RELIABLE reading of any
        # group. The knowledge base already says so for the carbonyl ("a weak
        # band near 1700 cm^-1 does not indicate a carbonyl", Ning Ch. 5.5.1.1);
        # this makes it general. Without it the 3458 cm^-1 band of acetone
        # (relative 0.03) was committed as an N-H stretch - a group acetone
        # does not contain.
        floor = kb.KB["_policy"].get("min_relative_for_reliable", 0)
        if floor and p["relative"] < floor:
            # The floor says a band at or under the noise cannot establish a
            # group ON ITS OWN.  A group whose PARTNER band has been found
            # is not on its own: the book's rule is that the O-H stretch and
            # the C-O stretch together make an alcohol, and the NIST
            # cyclohexanol vapour's free O-H at 3654 cm^-1 is at relative
            # 0.058 - under the floor - yet its C-O band at 1084 cm^-1
            # confirms it.  So the floor applies only where the group has
            # no confirmed partner.
            #
            # A band that stands clearly ABOVE THE NOISE is not noise, even
            # when it is weak beside the spectrum's strongest band: the
            # NIST acetonitrile vapour's C#N is at relative 0.036 - under
            # the floor - but it is a sharp, isolated band 28.8 cm^-1 wide
            # that rises well above the trace's own noise, and a C#N is a
            # strong band (Mayo Ch. 4 II.A.1).  So the floor is waived
            # when the band is at least this many times the noise.
            noise_multiple = entry.get("noise_multiple")
            strong_against_noise = bool(entry.get("above_noise"))
            if strong_against_noise:
                for c in entry["candidates"]:
                    c["caution"] = ("this band is weak beside the strongest "
                                     "band in the spectrum, but it stands "
                                     "well above the noise")
            else:
                for c in entry["candidates"]:
                    if c.get("needs_also"):
                        continue
                    c["broad"] = True
                    c["caution"] = ("this band is at or below the noise (relative "
                                     "height %.2f), so it cannot establish a group "
                                     "on its own" % p["relative"])

        # mineral anion and metal-oxygen bands live in the fingerprint region.
        # In an organic spectrum they are only "possible": their narrow
        # windows would otherwise outrank the organic groups.
        for m in _mineral_hits(p["wavenumber"]):
            cand = {
                "group_id": m["id"],
                "name": m["name"],
                "category": "mineral",
                "expected": False,
                "range": m["range"],
                "tolerance": 0,
                "stated_intensity": "",
                "note": m["note"],
                "source": m["source"],
                "measured": _strength_label(p["relative"], ""),
                "specificity": m["specificity"],
                "broad": True,
                "mineral": True,
                "caution": ("a mineral anion group; it competes with the organic "
                            "groups only if the sample is inorganic"),
            }
            entry["candidates"].append(cand)
        # a band in the mineral lattice region is a lattice vibration, not a
        # group frequency: label it honestly rather than leaving it blank
        lat = _lattice_note(p["wavenumber"])
        if lat and not entry["candidates"]:
            entry["candidates"].append({
                "group_id": "lattice_mode",
                "name": lat["label"],
                "category": "mineral",
                "expected": False,
                "range": "%d-%d" % (min(lat["lo"], lat["hi"]),
                                    max(lat["lo"], lat["hi"])),
                "tolerance": 0,
                "stated_intensity": "",
                "note": lat["note"],
                "source": "Chukanov et al.; Mayo Ch. 11",
                "measured": _strength_label(p["relative"], ""),
                "specificity": 0,
                "broad": True,
                "caution": "not a group frequency; cannot identify a group on its own",
            })
        assignments.append(entry)
    return assignments


def _mineral_hits(wn):
    """Mineral anion / metal-oxygen groups whose range covers wn.

    These come from the Chukanov book's Table 1.3. In an ORGANIC spectrum they
    must not compete with the organic groups: the metal-oxygen windows are
    narrow enough to catch almost any fingerprint-region band. So they are
    returned as "possible" candidates, and the knowledge module demotes them
    further when the spectrum is organic.
    """
    out = []
    mg = kb.KB.get("mineral_groups")
    if not mg:
        return out
    for section, kind in (("anion_stretching", "anion"), ("metal_oxygen", "metal-oxygen")):
        for g in mg.get(section, []):
            for lo, hi in g["ranges"]:
                if lo > hi:
                    lo, hi = hi, lo
                if lo - 15 <= wn <= hi + 15:
                    out.append({
                        "id": "%s_%s" % (kind, g["bond"][:20].replace(" ", "_")),
                        "name": "%s: %s" % (kind, g["bond"]),
                        "range": "%d-%d" % (lo, hi),
                        "note": g.get("note", ""),
                        "source": "Chukanov et al., Table 1.3",
                        "specificity": hi - lo,
                        "mineral": True,
                    })
                    break
    return out


def _lattice_note(wn):
    """Is this band in the mineral lattice-vibration region?

    Below ~420 cm^-1 a mineral spectrum is dominated by metal-oxygen lattice
    vibrations and two-phonon features, not by group frequencies (Mayo Ch. 11
    calls these phonons; Chukanov et al. give two-phonon spectra explicitly).
    """
    mg = kb.KB.get("mineral_groups", {}).get("lattice_modes")
    if not mg:
        return None
    for r in mg["regions"]:
        lo, hi = r["lo"], r["hi"]
        if lo > hi:
            lo, hi = hi, lo
        if lo <= wn <= hi:
            return r
    return None


def _acid_envelope(x, y, orientation):
    # Mayo Ch. 6 IV.B: "O-H stretch, ~3000 cm-1, vb, vs." Sample both
    # shoulders outside the C-H maxima against the flanking baseline.
    x, y = np.asarray(x), np.asarray(y)
    sign = -1 if orientation == "transmittance" else 1
    levels = []
    for lo, hi in ((2300, 2450), (2700, 2800), (2900, 3000), (3100, 3200), (3500, 3650)):
        values = y[(x >= lo) & (x <= hi)]
        if not len(values):
            return False
        levels.append(sign * float(np.median(values)))
    low, left, center, right, high = levels
    baseline = max(low, high)
    height = center - baseline
    # Measure breadth at quarter height so sharp C-H lines on top of the
    # envelope do not determine its width. Apply the noise floor to the center.
    floor = kb.KB["_policy"]["min_relative_for_reliable"] * np.ptp(y)
    return (min(height, max(left, right) - baseline) > floor
            and min(left, right) > baseline + 0.25 * height)


def infer_structure(peaks, assignments=None, tol=8.0, spectrum="ir", opts=None,
                    widths=None, acid_envelope=None):
    """Structural conclusions following the book's diagnostic logic."""
    opts = opts or {}
    widths = widths or {}
    findings = []
    seen = set()
    # the classes the user said the sample contains (unknown keys are dropped)
    expect = [key for key in (opts.get("expect") or [])
              if key in expected_classes()]

    def add(topic, conclusion, confidence):
        key = (topic, conclusion)
        if key in seen:
            return
        seen.add(key)
        finding = {"topic": topic, "conclusion": conclusion, "confidence": confidence}
        # which functional-group class this finding asserts, and whether the
        # user said the sample contains it. An advisory finding asserts no
        # class, and with no expectation there is nothing to compare against,
        # so `expected` is null in both cases.
        classes = classes_of(finding)
        finding["classes"] = classes
        finding["expected"] = None
        if expect and classes:
            finding["expected"] = any(name in expect for name in classes)
        findings.append(finding)

    def record(category, rule, matched, ambiguous=False):
        refined = rule.get("corroborated")
        if refined and refined.get("phase", opts.get("phase")) == opts.get("phase"):
            supported, witnesses = _rule_matches(refined, peaks, tol, widths=widths, assigned=assigned)
            if supported:
                rule, matched = refined, witnesses
        wns = sorted({band["wavenumber"] for group in matched for band in group})
        conclusion = rule["then"]
        if len(wns) > 1:
            conclusion += "  (bands at %s cm^-1)" % ", ".join(_wn_text(wn) for wn in wns)
        elif not conclusion.lower().startswith(("possible", "a weak band")):
            conclusion = "Possible interpretation: " + conclusion
        if ambiguous:
            conclusion = "Alternative substitution pattern (shared C=C band): " + conclusion
        confidence = rule.get("confidence", "high") if len(wns) > 1 and not ambiguous else "low"
        if confidence == "high" and any(assigned.get(bands[0]["wavenumber"]) != group
                for group, bands in zip(rule.get("high_assigned_groups", []), matched)):
            confidence = "medium"
        add(category.replace("_", " "), conclusion, confidence)
        for assignment in assignments or []:
            if assignment["wavenumber"] in wns:
                assignment["structure_notes"].append({"then": conclusion, "bands": wns})

    readings = assignments
    if readings is None:
        readings = assign_bands(peaks, tol=tol, spectrum=spectrum, opts=opts, widths=widths)
    assigned = {a["wavenumber"]: c["group_id"] for a in readings
                for c in a["candidates"] if not c["broad"]}
    for assignment in assignments or []:
        assignment["structure_notes"] = []
    positions = [p["wavenumber"] for p in peaks]
    # The overtone lookup must see the band heights. The overtone range
    # carries a floor on its PARTNER band (requires_min_relative: the vinyl
    # wag is one of the strongest bands in a spectrum), and without the
    # heights that floor is silently ignored - which is how the carbonyl
    # envelope of a ketone came to be read as the overtone of a noise band
    # near 900 cm^-1 (the case the knowledge base itself documents).
    relatives = {p["wavenumber"]: p.get("relative", 1.0) for p in peaks}
    overtones = {}
    for wn in positions:
        for hit in kb.lookup(wn, category="overtone", wavenumbers=positions, opts=opts,
                             relatives=relatives):
            if hit["group"]["id"] == "oop_overtone" and hit["supported"]:
                overtones[wn] = hit["range"]
    carbonyl_peaks = [p for p in peaks if spectrum != "ir" or "carbonyl" not in _ir_demotions(p, tol)]
    carbonyl = set()
    contour = False
    amide_partners = set()
    if acid_envelope is None:
        # Peak lists have no continuum. Require a separate strong maximum near 3000.
        acid_envelope = any(p["relative"] >= 0.6 for p in _band_matches(peaks, 2950, 3050, tol))
    carbonyl_categories = ("carbonyl_type", "carbonyl_below_1700")
    for category in carbonyl_categories:
        for rule in kb.DIAG.get(category, {}).get("rules", []):
            if rule.get("spectrum", spectrum) != spectrum:
                continue
            if rule.get("phase") and rule["phase"] != opts.get("phase"):
                continue
            ok, matched = _rule_matches(rule, carbonyl_peaks, tol, overtones=overtones,
                                        widths=widths, assigned=assigned)
            if ok:
                for group in matched[:rule.get("carbonyl_bands", 1)]:
                    carbonyl.update(p["wavenumber"] for p in group)
                contour |= rule.get("contour", False)
                if rule.get("amide_pair"):
                    amide_partners.update(p["wavenumber"] for p in matched[1])
    aromatic = None
    olefin_patterns = {}
    # An out-of-plane band alone is nonspecific. A weak ring stretch can
    # corroborate it if an aromatic C-H stretch is also resolved.
    ring_supported = _ring_supported(peaks, tol)
    for category, block in kb.DIAG.items():
        for rule in block["rules"]:
            if rule.get("spectrum", spectrum) != spectrum:
                continue
            if rule.get("phase") and rule["phase"] != opts.get("phase"):
                continue
            if rule.get("requires_acid_envelope") and not acid_envelope:
                continue
            available = peaks if category not in ("nitrogen_oxygen", "carboxylate_nitro", "amine_type") else [
                p for p in peaks if p["wavenumber"] not in amide_partners]
            if category in carbonyl_categories:
                available = carbonyl_peaks
            if rule.get("demote_ir") and spectrum != "ir":
                continue
            ok, matched = _rule_matches(rule, available, tol, carbonyl, overtones,
                                       widths=widths, assigned=assigned)
            if not ok:
                continue
            if category == "aromatic_substitution":
                if not ring_supported:
                    continue
                score = (matched[0][0]["relative"], len(matched))
                if aromatic is None or score > aromatic[0]:
                    aromatic = (score, rule, matched)
            elif rule.get("alkene_pattern"):
                witness = matched[1][0]["wavenumber"]
                olefin_patterns.setdefault(witness, []).append((rule, matched))
            else:
                record(category, rule, matched)
    for patterns in olefin_patterns.values():
        ambiguous = len({rule["alkene_pattern"] for rule, _ in patterns}) > 1
        for rule, matched in patterns:
            record("alkene_substitution", rule, matched, ambiguous)
    if aromatic:
        record("aromatic substitution", aromatic[1], aromatic[2])

    # ---- the 3300 cm^-1 band SHAPE (Ning Ch. 5.5.1.1) -------------------
    # "an alkyne group, a hydroxyl group, or a primary amine group produces
    # an absorption band at about 3300 cm^-1. However, they can be recognized
    # from their band shapes. The alkyne group shows a sharp band, while the
    # hydroxyl group a blunt band, and the primary amine group a blunt and
    # branched band." (Ning Ch. 5.5.1.1)
    #
    # Ning Ch. 5.4.1.1: "If two blunt bands formed in a saddle shape appear at
    # about 3300 cm^-1, the conclusion that a primary amino group exist can be
    # drawn immediately."  Two bands => primary amine / primary amide.
    # One blunt band => hydroxyl or secondary amine.
    xh = [a for a in (assignments or [])
          if 3200 <= a["wavenumber"] <= 3500 and a.get("relative", 1) >= 0.15]
    if len(xh) >= 2:
        add("3300 cm^-1 band shape",
            "Two bands in 3200-3500 cm^-1 (%s cm^-1) form the doublet of a "
            "primary -NH2 group: the two N-H bonds give a symmetric and an "
            "antisymmetric stretch (Ning Ch. 5.5.1.1, Ch. 5.4.1.1)."
            % ", ".join(_wn_text(a["wavenumber"]) for a in xh), "medium")
    elif len(xh) == 1:
        band = xh[0]
        shape = (band.get("shape") or {}).get("shape")
        width = (band.get("shape") or {}).get("width")
        wn = band["wavenumber"]
        if shape == "sharp" and 3260 <= wn <= 3350:
            add("3300 cm^-1 band shape",
                "A sharp single band at %s cm^-1 (FWHM %s cm^-1) points to a "
                "terminal alkyne =C-H stretch, which is sharper than the O-H "
                "and N-H bands near here; look for the C#C partner near "
                "2100-2260 cm^-1 (Ning Ch. 5.5.1.1)." % (_wn_text(wn), width),
                "medium")
        elif shape in ("blunt", "broad"):
            add("3300 cm^-1 band shape",
                "A single %s band at %s cm^-1 (FWHM %s cm^-1) points to an "
                "associated O-H (confirm with the C-O band in 1050-1250 "
                "cm^-1) or to a secondary N-H (Ning Ch. 5.5.1.1, Ch. 5.4.1.1)."
                % (shape, _wn_text(wn), width), "medium")

    terminal_triple = any(hit["group"]["id"] == "cc_triple" and hit["range"].get("terminal")
                          for wn in positions for hit in kb.lookup(wn, category="C#C", opts=opts))
    above = [wn for wn in positions if 3000 < wn <= 3100 or (terminal_triple and wn > 3000 and
             any(hit["group"]["id"] == "ch_sp"
                 for hit in kb.lookup(wn, category="C-H stretch", opts=opts)))]
    below = [wn for wn in positions if 2800 <= wn < 3000]
    if above and below:
        add("hybridisation",
            "Bands above 3000 (%s cm^-1) and below 3000 (%s cm^-1) are consistent with both sp2/sp and "
            "sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A)."
            % (", ".join(_wn_text(b) for b in above),
               ", ".join(_wn_text(b) for b in below)),
            "high")

    for wn, band in overtones.items():
        add("overtone check", "Band at %s cm^-1: %s" % (_wn_text(wn), band["note"]), "high")

    # ---- methyl on a heteroatom (Table 2.4) ----
    # The CH3 umbrella deformation is the reference band; other C-H bends in
    # the same region must not be read as evidence of a heteroatom.
    # This reading rests on ONE band, so the policy floor applies: a band at
    # or under the noise cannot establish a group on its own.
    floor = kb.KB["_policy"].get("min_relative_for_reliable", 0)
    for p in _band_matches(peaks, 1355, 1400, tol=10):
        if floor and p.get("relative", 1.0) < floor and not p.get("above_noise"):
            continue
        hits = kb.methyl_heteroatom(p["wavenumber"], tol=10)
        if hits:
            els = ", ".join("%s (CH3-X near %d)" % (e, v) for e, v in hits)
            add("methyl position",
                "The CH3 symmetric (umbrella) deformation at %d cm^-1 is consistent with a "
                "methyl on %s (Table 2.4)." % (int(p["wavenumber"]), els),
                "medium")

    # ---- the book's signature secondary-amide contour (Ch. 8 I.D.2c) ----
    if contour:
        add("secondary amide",
            "The Amide I / Amide II contour near 1650 and 1550 cm^-1 is unique to secondary "
            "amides and should be committed to memory (Ch. 8 I.D.2c). Note that 1550 cm^-1 "
            "occurs only for trans secondary amides; lactams never show it (Ch. 8 I.D.2c).",
            "high")

    # ---- mineral family identification ----
    # (Chukanov et al.: a mineral anion is identified by a SET of characteristic
    # fingerprint-region bands, not by one band.) This is only meaningful for
    # an inorganic sample, so it is limited to spectra with no organic
    # signature. An organic compound has a CH stretch ENVELOPE (several bands
    # just below 3000 cm^-1) and usually C-H bending bands; a mineral's
    # bands in the same region are isolated and belong to OH, NH4 or lattice
    # vibrations. So the test is for the CH envelope, not for any one band.
    #
    # The envelope test must NOT require a strong band: a gas-phase organic
    # has a WEAK C-H stretch (ethanol's 2978 cm^-1 band is relative 0.89 of
    # its own strongest band but only 0.19 of the spectrum), and the old
    # `relative >= 0.35` floor let ethanol, aniline, phenol and ethyl
    # acetate straight through to the mineral classifier, which then called
    # them borate, carbonate and nitrate. The presence of C-H stretch
    # bands in the 2800-3000 cm^-1 region is the signature; their height
    # is not.
    has_ch_pair = any(1360 <= wn <= 1400 for wn in positions) and any(1435 <= wn <= 1480 for wn in positions)
    # The C-H stretch ENVELOPE: an organic compound has SEVERAL C-H bands
    # close together just below 3000 cm^-1.  A mineral's bands in the same
    # region are isolated and belong to OH, NH4 or lattice vibrations -
    # natrite's are 106 cm^-1 apart (2968 and 2862), which is no envelope.
    # The test is therefore for the CLUSTER, not for any one band.
    ch_bands = sorted(p["wavenumber"] for p in peaks
                       if 2800 <= p["wavenumber"] <= 3000)
    has_ch_stretch = False
    for i, wn in enumerate(ch_bands):
        if any(other - wn <= 40 for other in ch_bands[i + 1:]):
            has_ch_stretch = True
            break
    has_sh = any(2540 <= wn <= 2590 for wn in positions)
    # A STRONG S=O or P=O stretch is an organic signature: the mineral
    # anions of Chukanov et al. have their strongest bands in the
    # 1000-1150 cm^-1 region, but the sulphoxide, sulphone, phosphine
    # oxide and nitro groups are not mineral anions.  The band must be
    # strong, because a mineral's own anion stretch sits in the same
    # region: the NIST dimethyl sulphoxide vapour's S=O at 1102 cm^-1 is
    # at relative 1.0, while a mineral anion band there is much weaker.
    # The window reaches 1200 cm^-1 because the S=O stretches of the
    # NIST dimethyl sulphone vapour are at 1162 and 1174 cm^-1.
    #
    # The gate must not fire on a MINERAL, and the mineral anions have
    # their strongest bands in exactly this window - so the band has to
    # be identified as an organic one, not merely a strong one.  The
    # organic signature for a sulphur or phosphorus double bond is the
    # C-O or C-C that goes with it: an S=O in a sulphone or a sulphoxide
    # is bonded to carbon.  So the gate looks for a C-H stretch as well,
    # which every one of these organic compounds has and no mineral
    # anion has.
    has_ch_or_nh = any(2800 <= p["wavenumber"] <= 3100 for p in peaks)
    has_polar_double_bond = has_ch_or_nh and any(
        1000 <= p["wavenumber"] <= 1200 and p["relative"] >= 0.45
        for p in peaks)
    # An AROMATIC ring skeleton is an organic signature too: the ring
    # stretches near 1600 and 1500 cm^-1 belong to a benzene or heteroaromatic
    # ring, and no mineral anion has them. Phenol and aniline have no
    # detected C-H stretch band at all, so without this test they reached
    # the classifier and were called carbonate.
    # Mayo Ch. 5 II.B.3 gives the v19a and v19b bands as a PAIR near
    # 1500 and 1450 cm^-1, degenerate in benzene, where they "produce a
    # very strong IR band near 1485 cm^-1" - so the window reaches 1483,
    # but a lone band in the fingerprint region is not a ring: the natrite
    # and kainite spectra have bands there too.
    #
    # So the ring is recognised by its SIGNATURE - the aromatic C-H
    # stretch just above 3000 cm^-1 (Mayo Ch. 5: the ring's C-H stretch
    # is above 3000) together with a ring band in the fingerprint region.
    # The natrite and kainite spectra have no band above 3000 that belongs
    # to a ring, so they are not caught by this test.
    aromatic_ch = any(3000 <= p["wavenumber"] <= 3120 for p in peaks)
    ring_stretch = (_has(peaks, 1570, 1610, tol)
                    or _has(peaks, 1480, 1510, tol)
                    or _has(peaks, 1440, 1470, tol))
    has_aromatic_ring = aromatic_ch and ring_stretch
    # A C=O stretch is an organic signature: no mineral anion has one.
    # Mayo Ch. 7 Table 7.7 gives the carbonyl frequencies of the organic
    # classes, and the mineral anions of Chukanov et al. have none.  It must
    # be a STRONG band: natrite has a weak band at 1778 cm^-1 (the carbonate
    # combination band) at relative 0.11, while a real carbonyl is 0.63-1.0.
    # The C-O window (1000-1300) cannot be used: the sulphate, phosphate and
    # silicate anions have their strongest bands exactly there.
    has_carbonyl = any(1650 <= p["wavenumber"] <= 1800 and p["relative"] >= 0.3
                        for p in peaks)
    # A FREE O-H stretch above 3600 cm^-1 together with a C-O stretch near
    # 1080 cm^-1 is an organic signature: Mayo Ch. 6 III.A.1.b says "Any
    # fundamental IR band above 3500 cm^-1 in an unknown can be confidently
    # assigned to the OH group", Ch. 6 IV.A.3.b gives the alcohol's C-O
    # stretch, and Ch. 8 III.C/IV.A give the C-O centre at 1080 cm^-1 for an
    # aliphatic alcohol.  The mineral OH bands are at 3510-3570 (they are
    # hydrogen bonded, so they sit LOW) and their 1040-1250 cm^-1 bands are
    # anion stretches, not a C-O.  The 3600 cm^-1 cut and the narrow 1040-
    # 1100 cm^-1 C-O window keep the two apart.
    has_free_oh = any(p["wavenumber"] > 3600 for p in peaks) and \
        any(1040 <= p["wavenumber"] <= 1100 for p in peaks)
    has_silicon_methyl = any(f["topic"] == "silicon methyl" for f in findings)
    fam_hits = [] if (opts.get("phase") == "gas" or has_silicon_methyl or has_ch_pair or has_ch_stretch or has_sh or has_aromatic_ring
                      or has_carbonyl or has_free_oh or has_polar_double_bond
                      ) else mineral_mod.identify(peaks)
    for f in fam_hits[:1]:
        # A family that HAS a co-occurrence pattern must clear the pattern
        # margin. A family with NO pattern (fluoride, chloride, hydroxide)
        # can still be reported when its likelihood is strong enough, and the
        # finding says so - otherwise three of the nine families, one of them
        # 224 reference minerals, could never be reported at all.
        has_pattern = bool(f.get("patterns"))
        reportable = (f["pattern_margin"] >= mineral_mod.POLICY["report_margin"]
                      if has_pattern else
                      f["combined"] >= mineral_mod.POLICY.get("report_margin_without_pattern", 0.9))
        if f["family"] == "borate":
            stretch = mineral_mod.POLICY["borate_stretch"]
            floor = stretch["min_relative"] * max(p["relative"] for p in peaks)
            reportable = reportable and any(
                p["relative"] >= floor for p in _band_matches(peaks, *stretch["window"], tol=0))
        if not reportable:
            continue
        # The OBSERVED bands, not the family's reference bins: the reader must
        # be able to see which peaks of THEIR spectrum drove the call.
        observed = sorted({round(p["wavenumber"]) for p in peaks})
        bands = ", ".join(str(b) for b in observed[:8])
        # How far ahead of the runner-up is this family? A call that is only
        # just ahead of the second family is NOT a confident one, however
        # good the absolute score is.
        gap = None
        runner_up = None
        if len(fam_hits) > 1:
            gap = round(fam_hits[0]["combined"] - fam_hits[1]["combined"], 4)
            runner_up = fam_hits[1]["name"]
        if has_pattern:
            text = ("The observed bands at %s cm^-1 match the %s signature "
                    "(log-likelihood %+.2f, %d of the family's characteristic bands "
                    "present). An mineral anion is identified by a SET of "
                    "fingerprint-region bands, never by a single band: the carbonate "
                    "nu3 near 1410 cm^-1, for instance, occurs in 42 %% of carbonates "
                    "but 60 %% of all other minerals "
                    "(Chukanov et al., 'IR Spectra of Minerals and Related Compounds')."
                    % (bands, f["name"], f["llr"], f["n_hits"]))
        else:
            text = ("The observed bands at %s cm^-1 are most consistent with the %s "
                    "(log-likelihood %+.2f, %d of the family's characteristic bands "
                    "present). This family has no band-set pattern of its own, so the "
                    "reading rests on the likelihood of the band set alone and is "
                    "weaker than one backed by a co-occurrence pattern (Chukanov et al.)."
                    % (bands, f["name"], f["llr"], f["n_hits"]))
        if runner_up and gap is not None and gap < 0.15:
            text += (" The next family, %s, is only %+.3f behind, so this "
                     "assignment is not settled by the bands alone."
                     % (runner_up, gap))
        confidence = ("medium" if f["combined"] < 0.8 else "high") if has_pattern else "medium"
        if gap is not None and gap < 0.15:
            confidence = "low"
        add("mineral family", text, confidence)

    # ---- the 1550 cm^-1 three-way discrimination (Ch. 8 I.D.2b) ----
    # Only worth stating when the partner band is actually near 1350-1360
    # and the amide reading has not already settled the question.
    strong_partners = [p for p in peaks if p["relative"] >= 0.25]
    if _has(strong_partners, 1530, 1570) and _has(strong_partners, 1330, 1380) and not amide_partners:
        add("1550 cm^-1 discrimination",
            "A band near 1550 with a second band near 1360 is a carboxylate ion; with a "
            "second band near 1350 it is a nitro group; the secondary amide needs Amide I "
            "near 1650 (Ch. 8 I.D.2b).", "medium")

    # ---- alkene substitution class, with the book's intensity rule ----
    # A C=C conclusion requires that the 1630-1680 band is NOT better explained
    # as a carbonyl. Ning Ex. 5.1 reads a 1649 band as an amide carbonyl, and
    # Mayo Ch. 8 puts the amide C=O at 1650, so any established carbonyl in
    # this window suppresses the olefin reading.
    olefin_bands = [p for p in _band_matches(peaks, 1630, 1680, tol)
                    if p["wavenumber"] not in carbonyl]
    strong_olefin = [p for p in olefin_bands if p["relative"] >= 0.25]
    weak_olefin = [p for p in olefin_bands if p["relative"] < 0.25]
    if strong_olefin:
        add("alkene",
            "Possible C=C stretch; the medium-to-strong band at %s cm^-1 points to a vinyl, cis or "
            "vinylidene olefin (Ch. 3 II.A)."
            % ", ".join(str(int(b["wavenumber"])) for b in strong_olefin), "medium")
    elif weak_olefin:
        oop = [p for p in peaks if p["relative"] >= 0.08]
        paired = (any(p["relative"] >= 0.04 for p in weak_olefin)
                  and (_has(oop, 885, 915, tol) or _has(oop, 960, 995, tol)))
        ambiguous = any(len({rule["alkene_pattern"] for rule, _ in olefin_patterns.get(p["wavenumber"], [])}) > 1
                        for p in weak_olefin)
        add("alkene",
            "Possible C=C stretch at %s cm^-1. A weak stretch alone does not resolve substitution (Ch. 3 II.A)."
            % ", ".join(str(int(b["wavenumber"])) for b in weak_olefin)
            + (" " + expected_classes()["alkene"]["ambiguous_wags"] if ambiguous else ""),
            "medium" if paired else "low")

    for key in sorted({key for band in readings for key in band.get("limitations", [])}):
        add("assignment limit", expected_classes()[key]["needs"], "advisory")
    return findings


def measure_shape(x, y, wavenumber, window=12.0, orientation=None):
    """Measure the shape of a band, as Ning Ch. 5.5.1.1 requires.

    Returns a dict with:
      "width"    - full width at half maximum, in cm^-1
      "asymmetry" - (left width - right width) / total width
      "shape"    - "sharp", "blunt" or "broad"

    Ning's rule: an alkyne gives a sharp band near 3300, a hydroxyl a blunt
    band, and a primary amine a blunt and branched (saddle-shaped) band.
    """
    x = np.asarray(x, float)
    orientation = orientation or detect_orientation(y)
    y = np.asarray(y, float)
    if len(x) < 10:
        return {"width": None, "asymmetry": None, "shape": "unknown"}

    if orientation == "transmittance":
        y = -y
    idx = int(np.argmin(np.abs(x - wavenumber)))
    local = np.abs(x - x[idx]) <= window * 4
    if local.sum() < 5:
        return {"width": None, "asymmetry": None, "shape": "unknown"}
    base = float(np.percentile(y[local], 10))
    if y[idx] <= base:
        return {"width": None, "asymmetry": None, "shape": "unknown"}
    half = (base + y[idx]) / 2
    edges = []
    for direction in (-1, 1):
        pos = idx
        while 0 <= pos + direction < len(x) and y[pos + direction] >= half:
            pos += direction
        other = pos + direction
        if not 0 <= other < len(x):
            return {"width": None, "asymmetry": None, "shape": "unknown"}
        edges.append(float(x[pos] + (x[other] - x[pos]) * (half - y[pos]) / (y[other] - y[pos])))
    left, right = sorted(edges)
    width = right - left
    asym = ((x[idx] - left) - (right - x[idx])) / width if width else 0.0

    if width < 22:
        shape = "sharp"
    elif width < 55:
        shape = "blunt"
    else:
        shape = "broad"
    return {"width": round(width, 1), "asymmetry": round(asym, 3), "shape": shape}


def region_walkthrough(peaks, assignments):
    """Walk the spectrum from the high wavenumber edge down, region by region.

    This follows the procedure both books prescribe (Ning Ch. 5.5.2: "It is
    recommended that the interpretation of the IR spectrum start from the high
    wavenumber edge, 4000 cm^-1 to the low wavenumber edge"; Mayo Ch. 12
    uses the same region framework).
    """
    out = []
    previous = set()
    for region in kb.KB.get("regions", {}).get("list", []):
        lo, hi = region["lo"], region["hi"]
        if lo > hi:
            lo, hi = hi, lo          # the book writes these high-to-low
        in_region = [p for p in peaks if lo <= p["wavenumber"] <= hi and p["wavenumber"] not in previous]
        previous.update(p["wavenumber"] for p in in_region)
        entry = {
            "region": "%d-%d cm^-1" % (hi, lo),
            "name": region["name"],
            "content": region["content"],
            "read": region["read"],
            "bands": [],
            "summary": "",
        }
        for p in in_region:
            a = next((x for x in assignments if x["wavenumber"] == p["wavenumber"]), None)
            names = []
            if a:
                names = [c["name"] for c in a["candidates"] if not c["broad"]]
            entry["bands"].append({
                "wavenumber": p["wavenumber"],
                "relative": p["relative"],
                "assignments": names,
                "shape": (a or {}).get("shape", {}).get("shape", ""),
            })
        if in_region:
            strong = max(in_region, key=lambda p: p["relative"])
            entry["summary"] = ("%d band(s); strongest at %.0f cm^-1 (relative %.2f)"
                                % (len(in_region), strong["wavenumber"], strong["relative"]))
        else:
            entry["summary"] = "no bands in this region"
        out.append(entry)
    return out


def raman_notes(peaks):
    """Cross-check only observed Raman lines against Table 12.1 modes."""
    notes = {}
    table = kb.KB["ir_raman_complementarity"]
    for peak in peaks:
        wn = peak["wavenumber"]
        for hit in kb.lookup(wn, spectrum="raman"):
            mode = hit["group"].get("raman_mode")
            if not mode or mode in notes:
                continue
            if mode in table["weak_ir_strong_raman"]:
                contrast = "may be weak in IR"
            elif mode in table["strong_in_both"]:
                contrast = "can be strong in both IR and Raman"
            else:
                continue
            notes[mode] = "Raman line at %s cm^-1 is consistent with %s; this mode %s (Mayo Table 12.1)." % (
                _wn_text(wn), mode, contrast)
    return list(notes.values())


def analyze(x, y, raman_x=None, raman_y=None, tol=6.0, prominence=None,
            spectrum="ir", opts=None):
    """Full analysis of a spectrum (optionally with a Raman spectrum).

    `spectrum` is "ir" or "raman": it says which spectrum is being read, which
    decides the C#C / C#N reading (see assign_bands).

    `opts` carries the preprocessing switches (Wartewig Ch. 10) and the
    organometallic-library switch:
      auto_abs      %T -> absorbance (default on)
      baseline      rubberband baseline correction
      atr           ATR penetration-depth correction
      organometallic  include the Nakamoto organometallic groups
    """
    resolution = getattr(y, "resolution", None)
    opts = {"phase": getattr(y, "phase", None), "resolution": resolution if resolution and 0 < resolution <= tol else 0, **(opts or {})}
    if spectrum == "ir":
        processed = prep.preprocess(x, y, opts)
        x, y = processed["x"], processed["y"]
        orientation = processed["orientation"]
        prep_notes = processed["notes"]
    else:
        orientation = detect_orientation(y)
        prep_notes = []

    peaks = find_peaks(x, y, orientation=orientation, prominence=prominence,
                       prominence_percent=opts.get("prominence_percent", 0.0))
    raman_peaks = None
    if raman_x is not None:
        raman_orientation = detect_orientation(raman_y)
        raman_peaks = find_peaks(raman_x, raman_y, orientation=raman_orientation,
                                 prominence=prominence)
    # Ning Ch. 5.5.1.1: frequency, intensity AND band shape must all agree.
    # The shape is measured BEFORE the assignment, because the assignment
    # reads it: the width is what separates an isocyanate from a nitrile,
    # and the two share the 2250 cm^-1 region (Mayo Ch. 4).
    shapes = {}
    widths = {}
    for p in peaks:
        shapes[p["wavenumber"]] = measure_shape(
            x, y, p["wavenumber"], orientation=orientation)
        widths[p["wavenumber"]] = shapes[p["wavenumber"]]["width"]
    assignments = assign_bands(peaks, raman_peaks, tol=tol, spectrum=spectrum,
                               opts=opts, widths=widths, shapes=shapes)

    for a in assignments:
        a["shape"] = shapes.get(a["wavenumber"]) or measure_shape(
            x, y, a["wavenumber"], orientation=orientation)

    findings = infer_structure(peaks, assignments, tol=tol, spectrum=spectrum,
                                opts=opts, widths=widths,
                                acid_envelope=_acid_envelope(x, y, orientation))

    # what the user said the sample contains, checked against the evidence
    expected_check = check_expected(assignments, findings, opts.get("expect"))

    # Ning Ch. 5.5.2: walk the spectrum from the high wavenumber edge down,
    # region by region.
    walkthrough = region_walkthrough(peaks, assignments)

    return {
        "n_peaks": len(peaks),
        "peaks": peaks,
        "assignments": assignments,
        "findings": findings,
        "expected_check": expected_check,
        "walkthrough": walkthrough,
        "raman_peaks": raman_peaks,
        "raman_notes": raman_notes(raman_peaks or []),
        "orientation": orientation,
        "prep_notes": prep_notes,
        # plain lists, not numpy arrays: the result is JSON-encoded by the
        # command line tool and by the web server, and a numpy array raises
        # "Object of type ndarray is not JSON serializable"
        "spectrum_x": [float(v) for v in x],
        "spectrum_y": [float(v) for v in y],
    }
