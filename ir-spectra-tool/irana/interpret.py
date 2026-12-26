"""Assign functional groups to observed bands and infer structure.

Every rule here traces back to the May/Miller/Hannah course notes; the source
table or chapter is carried in each result so the reasoning stays auditable.
"""
from typing import NamedTuple

from . import minerals as mineral_mod
from . import knowledge as kb
from . import preprocess as prep
from .peakfind import NOISE_FLOOR_MULTIPLE, _estimate_noise, find_peaks, detect_orientation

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
    upper = _band_matches(peaks, 1570, 1610, tol)
    lower = _band_matches(peaks, 1490, 1510, tol)
    if any(p['relative'] >= 0.08 and p.get('above_noise', True) for p in upper + lower):
        return True
    resolved = [peak for peak in peaks if peak.get('above_noise')]
    if not _has(resolved, 3010, 3110, tol):
        return False
    modes = [_band_matches(resolved, *window, 0) for window in ((1588, 1612), (1568, 1592), (1460, 1510))]
    return any(any(abs(first['wavenumber'] - second['wavenumber']) > tol for first in band for second in other)
               for index, band in enumerate(modes) for other in modes[index + 1:])


def _olefin_witness(peak, peaks, tol):
    if peak['relative'] >= 0.25:
        return True
    return peak.get('above_noise', True) and (1630 <= peak['wavenumber'] <= 1680 or
            any(band.get('above_noise', True) for band in _band_matches(peaks, 3010, 3110, tol)))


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


def _width_shape(width):
    if not width:
        return 'unknown'
    return 'sharp' if width < 22 else 'blunt' if width < 55 else 'broad'


def _rule_matches(rule, peaks, tol=8.0, carbonyl=(), overtones=(), widths=None, assigned=None):
    """Return distinct witnesses for each required band, plus optional support."""
    widths = widths or {}
    tol = rule.get("tolerance", tol)
    assigned = assigned or {}

    def groups_at(wn):
        groups = assigned.get(wn, ())
        return (groups,) if isinstance(groups, str) else groups

    excluded = rule.get('exclude_assigned')
    if excluded and any(group in groups_at(wn) for wn in assigned for group in excluded):
        return False, []
    if any(_band_matches(peaks, *window, tol) for window in rule.get("exclude", [])):
        return False, []
    for lo, hi, floor in rule.get("exclude_significant", []):
        if any(p["relative"] >= floor for p in _band_matches(peaks, lo, hi, tol)):
            return False, []
    if rule.get("single_amide_nh") and sum("nh_stretch" in groups_at(wn) for wn in assigned
                                           if 3150 <= wn <= 3550) != 1:
        return False, []
    if rule.get("nh_count") is not None and len({p["wavenumber"] for p in _band_matches(peaks, 3150, 3500, tol)}) != rule["nh_count"]:
        return False, []
    if rule.get("no_olefin_oop") and any(
            p["relative"] >= 0.08 and p.get("above_noise", True)
            for window in ((885, 895), (905, 915), (960, 970), (985, 995))
            for p in _band_matches(peaks, *window, tol)):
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
    primary_exclusion = rule.get("exclude_primary_signature")
    blocked_primary = set()
    for category, indices in rule.get('exclude_explained_primary', {}).items():
        for signature in kb.DIAG[category]['rules']:
            ok, _ = _rule_matches(signature, peaks, tol, widths=widths, assigned=assigned)
            if ok:
                for index in indices:
                    blocked_primary.update(p['wavenumber'] for p in _band_matches(
                        peaks, *signature['bands'][index], signature.get('tolerance', tol)))
    if primary_exclusion and _rule_matches(primary_exclusion, peaks, tol)[0]:
        blocked_primary.update(p["wavenumber"] for p in _band_matches(
            peaks, *primary_exclusion["bands"][0], primary_exclusion.get("tolerance", tol)))
    for index, alternatives in enumerate(windows + optional):
        hits = {p["wavenumber"]: p for window in alternatives for p in _band_matches(peaks, *window, tol)
                if not rule.get("require_above_noise") or p.get("above_noise")}
        if index == 0:
            hits = {wn: p for wn, p in hits.items() if wn not in blocked_primary}
            if rule.get('isolated_in'):
                neighbours = {p['wavenumber'] for p in _band_matches(peaks, *rule['isolated_in'], 0)
                              if p.get('above_noise')}
                hits = {wn: p for wn, p in hits.items() if neighbours == {wn}
                        and 0 < (widths.get(wn) or 0) < rule['max_primary_width']}
            if rule.get('competing_carbonyl'):
                rivals = [p for p in _band_matches(peaks, *rule['competing_carbonyl'], 0)
                          if p.get('above_noise') and p['wavenumber'] not in overtones]
                hits = {wn: p for wn, p in hits.items() if not any(
                    rival['relative'] >= p['relative'] and rival['wavenumber'] - wn >
                    max(tol, ((widths.get(wn) or 0) + (widths.get(rival['wavenumber']) or 0)) / 2)
                    for rival in rivals)}
        shapes = rule.get('band_shapes', {}).get(str(index))
        if shapes:
            hits = {wn: p for wn, p in hits.items() if _width_shape(widths.get(wn)) in shapes}
        group = rule.get("assigned_groups", {}).get(str(index))
        if group:
            hits = {wn: p for wn, p in hits.items() if group in groups_at(wn)}
        # A complete multi-band signature can support a structural candidate
        # without forcing its group to win the assignment of a shared band.
        supported_group = rule.get("supported_groups", {}).get(str(index))
        if supported_group:
            relatives = {p["wavenumber"]: p["relative"] for p in peaks}
            hits = {wn: p for wn, p in hits.items() if any(
                h["group"]["id"] == supported_group and h["supported"] and not h["broad"]
                for h in kb.lookup(wn, wavenumbers=list(relatives), relatives=relatives,
                                   band_width=widths.get(wn)))}
        compatible = rule.get("compatible_assignment", {}).get(str(index))
        if compatible and assigned:
            hits = {wn: p for wn, p in hits.items() if wn not in assigned or compatible in groups_at(wn)}
        if rule.get("no_carbonyl") or (index == 1 and rule.get("require_c_c")):
            hits = {wn: p for wn, p in hits.items() if wn not in carbonyl}
        if rule.get('require_c_c'):
            hits = {wn: p for wn, p in hits.items() if (p.get('above_noise', True) if index == 0
                                                        else _olefin_witness(p, peaks, tol))}
        if index == 0 and rule.get("no_overtone"):
            hits = {wn: p for wn, p in hits.items() if wn not in overtones}
        if index == 0 and (rule.get("count") is not None or rule.get("strong_fraction") is not None):
            if len(hits) < (1 if rule.get("count") is None else rule["count"]):
                return False, []
            strong = sum(p["relative"] >= rule.get("min_relative", 0.6) for p in hits.values())
            if strong < (rule.get("strong_fraction") or 0) * len(hits):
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
            if index > len(partner_floors):
                if rule.get('pattern'):
                    hits = {wn: p for wn, p in hits.items() if p.get('above_noise', True) or p['relative'] >= 0.25}
                elif group == 'nh_stretch' or index in (rule.get('broader_than_primary') or []):
                    hits = {wn: p for wn, p in hits.items() if p.get('above_noise', True)}
        ceiling = rule.get("max_relative", 1)
        if index == 0 and rule.get("intensity") == "weak":
            hits = {wn: p for wn, p in hits.items() if p["relative"] < 0.25}
        if index == 0 and rule.get("intensity") == "medium-to-strong":
            floor = max(floor, 0.25)
        hits = sorted((p for p in hits.values() if floor <= p["relative"] <= ceiling),
                      key=lambda p: -p["relative"])
        options.append({p["wavenumber"]: p for p in hits})
    # A rule's PARTNER band may be excluded by a signature: the partner
    # window of the amide rule (the NH2 scissoring, 1590-1640) also holds
    # the aromatic v8a band of a benzene ring, so a ring could otherwise
    # satisfy it and an aryl ketone's C=O be read as an amide.
    partner_ex = rule.get("exclude_signature_partner")
    if partner_ex:
        witnesses = [[p["wavenumber"] for p in _band_matches(peaks, *w, tol)]
                     for w in partner_ex.get("bands", [])]
        signature_present = bool(witnesses) and kb.distinct_matches(witnesses) is not None
        if signature_present:
            # every band that could fill the partner windows is excluded
            blocked = set()
            for w in partner_ex.get("bands", []):
                for p in _band_matches(peaks, w[0], w[1], tol):
                    blocked.add(p["wavenumber"])
            for wi in range(1, len(options)):
                options[wi] = {wn: v for wn, v in options[wi].items()
                               if wn not in blocked}
    required = options[:len(windows)]
    broader = rule.get("broader_than_primary")
    if broader:
        # Mayo Ch. 9 III.B.2: the SiMe3 pair is "broader than 1270 cm-1".
        # IV.A: the Si-O-Si stretch is “1100–1000 cm-1 (vvs, vb in IR, w in the Raman)”.
        chosen = None
        for wn in required[0]:
            width = widths.get(wn)
            if not width or (rule.get("max_primary_width") is not None and width >= rule["max_primary_width"]):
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
    if rule.get("count") is not None or rule.get("strong_fraction") is not None:
        matched[0] = list(options[0].values())
        if len(matched[0]) < (1 if rule.get("count") is None else rule["count"]):
            return False, []
    for index, opts in enumerate(options[len(windows):], len(windows)):
        extra = next((wn for wn in opts if wn not in chosen and
                      (index not in (broader or []) or (widths.get(wn) or 0) > widths[chosen[0]])), None)
        if extra is not None:
            matched.append([opts[extra]])
            chosen.append(extra)
    if rule.get("weaker_first") and matched[0][0]["relative"] >= matched[1][0]["relative"]:
        return False, []
    if rule.get("stronger_primary") and len(matched) > 1 and matched[0][0]["relative"] < matched[1][0]["relative"]:
        return False, []
    if rule.get("min_separation") and len(matched) > 1 and abs(matched[0][0]["wavenumber"] - matched[1][0]["wavenumber"]) < rule["min_separation"]:
        return False, []
    dominant_region = rule.get("dominant_in_region")
    if dominant_region:
        rlo, rhi = min(dominant_region), max(dominant_region)
        matched_vals = [p["relative"] for group in matched for p in group if rlo <= p["wavenumber"] <= rhi]
        if not matched_vals:
            return False, []
        best_matched = max(matched_vals)
        region_windows = [w for alt in windows for w in alt if not (max(w) < rlo or min(w) > rhi)]
        for p in peaks:
            wn = p["wavenumber"]
            if not (rlo <= wn <= rhi and p.get("above_noise", True)):
                continue
            if any(min(w) - tol <= wn <= max(w) + tol for w in region_windows):
                continue
            if p["relative"] >= best_matched:
                return False, []
    if rule.get("split_primary"):
        anchor = matched[0][0]["wavenumber"]
        radius = (widths.get(anchor) or 0) / 2
        region = _band_matches(peaks, *rule['bands'][0], tol) if rule.get('terminal_stretch') else peaks
        lobes = [peak for peak in region
                 if 0 < abs(peak["wavenumber"] - anchor) <= radius and peak["relative"] >= rule["min_relative"]
                 and (not rule.get('require_above_noise') or peak.get('above_noise'))]
        if not lobes:
            return False, []
        matched[0].extend(lobes)
        if rule.get('resolved_contour') and not all(any(p.get('above_noise') for p in group) for group in matched):
            return False, []
    if rule.get("exclude_carbonate") and mineral_mod.family_of_peaks(peaks) == "carbonate":
        return False, []
    # a rule may be excluded by a SIGNATURE: a set of bands that together
    # identify a different group (the ketone rule is excluded by the
    # carboxylic-acid dimer signature). The rule is excluded only when the
    # WHOLE signature is present - a missing window means the signature is
    # absent, so the rule still applies.
    signature = rule.get("exclude_signature")
    if signature:
        # Every signature window needs a single band satisfying all of
        # its strength/width limits; one strong window cannot rescue another.
        def qualifies(p):
            width = widths.get(p["wavenumber"])
            return (p.get("relative", 0) >= (signature.get("min_relative") or 0)
                    and (signature.get("min_width") is None or
                         (width is not None and width >= signature["min_width"]))
                    and (signature.get("max_width") is None or
                         (width is not None and width <= signature["max_width"])))
        witnesses = [[p["wavenumber"] for p in _band_matches(peaks, *w, tol) if qualifies(p)]
                     for w in signature.get("bands", [])]
        all_present = bool(witnesses) and kb.distinct_matches(witnesses) is not None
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
        ambiguous_marker = False
        for a in assignments or []:
            for note in a.get('structure_notes', ()):
                group = note.get('group')
                if group in spec['groups'] and not any(c['group_id'] == group for c in a['candidates']):
                    name = next(g['name'] for g in kb.GROUPS if g['id'] == group)
                    if (a['wavenumber'], name) not in seen_bands:
                        evidence.append(dict(wavenumber=a['wavenumber'], name=name, relative=a['relative'], needs_also=[]))
                        seen_bands.add((a['wavenumber'], name))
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
                corroborated = any(note.get('group') == c['group_id'] for note in a.get('structure_notes', ()))
                rivals = spec.get('ambiguous_markers', {}).get(c['group_id'], ())
                if c.get('broad') and any(other['group_id'] in rivals and not other.get('broad') for other in a['candidates']):
                    ambiguous_marker = True
                (evidence if not c.get("broad") or corroborated else overlapped).append(row)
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
        elif spec.get('unconfirmed_status'):
            status = spec['unconfirmed_status']
        elif ambiguous_marker and not evidence:
            status = 'indeterminate'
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
        window_note = next((f['conclusion'] for f in findings if f.get('window_for') == key), None)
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
            **({'conclusion': window_note} if window_note and status != 'found' else {}),
            "findings": [f["conclusion"] for f in asserted],
            "competing": competing,
        })
    return out


def _ir_demotions(peak, tol):
    """A line too weak even for an advisory must still be vetoed."""
    return {rule["demote_ir"]: rule["then"] for rule in kb.DIAG.get("strength_and_shape", {}).get("rules", [])
            if "demote_ir" in rule and _rule_matches({**rule, 'min_relative': 0}, [peak], tol)[0]}


def _demote_all_but_best(candidates):
    """Keep at most one reliable candidate; demote the rest.

    The candidates arrive in score order (the narrowest and most central
    match first), so the first one is the best supported reading.
    """
    reliable = [c for c in candidates if not c["broad"]]
    for i, c in enumerate(reliable):
        if i > 0:
            c["alternative"] = True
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
    resolved = {p['wavenumber'] for p in peaks if p.get('above_noise', True)}
    for p in peaks:
        hits = kb.lookup(p["wavenumber"], spectrum=spectrum,
                         wavenumbers=all_wns, opts=opts,
                         relatives=all_relatives, resolved=resolved,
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
                "paired": bool(h["supported"] and r.get("requires") and not g.get("partners_veto_only")),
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
            strong_against_noise = bool(entry.get("above_noise"))
            if strong_against_noise:
                for c in entry["candidates"]:
                    if c.get("caution") or c["broad"] or c.get("unreliable"):
                        continue
                    c["caution"] = ("this band is weak beside the strongest "
                                     "band in the spectrum, but it stands "
                                     "well above the noise")
            else:
                for c in entry["candidates"]:
                    if c.get("paired"):
                        continue
                    c["broad"] = True
                    c.setdefault("caution", ("this band is at or below the noise (relative "
                                     "height %.2f), so it cannot establish a group "
                                     "on its own" % p["relative"]))

        # mineral anion and metal-oxygen bands live in the fingerprint region.
        # In an organic spectrum they are only "possible": their narrow
        # windows would otherwise outrank the organic groups.
        _demote_all_but_best(entry["candidates"])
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


def _covers_trace(x, lo, hi):
    """Require both endpoints and samples fine enough to resolve a 22 cm-1 band."""
    if not len(x) or x[0] > lo or x[-1] < hi:
        return False
    section = x[x.searchsorted(lo, side="right") - 1:x.searchsorted(hi) + 1]
    return np.all(np.diff(section) <= 11)


def _prominence_width(x, y, centre, prominence):
    """Width between the two interpolated half-prominence crossings."""
    i = int(np.argmin(abs(x - centre)))
    level = y[i] - prominence / 2
    left = np.flatnonzero(y[:i] <= level)
    right = np.flatnonzero(y[i + 1:] <= level)
    if not len(left) or not len(right) or prominence <= 0:
        return 0

    def crossing(a, b):
        return x[a] + (x[b] - x[a]) * (level - y[a]) / (y[b] - y[a])

    a, b = left[-1], i + 1 + right[0]
    return crossing(b, b - 1) - crossing(a, a + 1)


def _amine_witnesses(trace, peaks, assigned, phase, prominence):
    """Only this diagnostic can use the local X-H contour; global peaks stay independent."""
    rule = kb.KB["trace_patterns"]["alkyl_amine"]
    ok, matched = _rule_matches(rule, peaks, assigned=assigned)
    if not ok:
        return None
    x, y = trace["x"], trace["y"]
    if not _covers_trace(x, 3200, 3500):
        return None
    region = (x >= 3200) & (x <= 3500)
    sx, sy = x[region], y[region]
    local = find_peaks(sx, sy, orientation="absorbance", prominence=prominence)
    # The high-side flank lies outside the alkyl N-H search window. A smooth
    # digitized contour can have vanishing second differences even with noise.
    noise = max(_shape_context(sx, sy, "absorbance")["noise"], _estimate_noise(sy[sx > 3400]))
    stretch = []
    for p in local:
        wn, prom = p["wavenumber"], p["prominence"]
        if prom <= 0 or prom < NOISE_FLOOR_MULTIPLE * noise:
            continue
        width = _prominence_width(sx, sy, wn, prom)
        if width >= 22 and 3250 <= wn - width / 2 and wn + width / 2 <= 3400:
            stretch.append(p)
    if len(stretch) != 1:
        return None
    witnesses = [stretch, *matched]
    low_ch = [p for p in _band_matches(peaks, 2800, 2837, 0) if p.get("above_noise")]
    if phase != "gas":
        if low_ch:
            return rule["tentative"], "low", witnesses + [[max(low_ch, key=lambda p: p["relative"])]]
        return None
    wag = [p for p in _band_matches(peaks, 665, 910, 0) if p.get("above_noise")
           and _prominence_width(x, y, p["wavenumber"], p["prominence"]) >= 55]
    if not wag:
        return None
    witnesses.append([max(wag, key=lambda p: p["prominence"])])
    scissor = [p for p in _band_matches(peaks, 1590, 1650, 0) if p.get("above_noise")
               and "nh2_scissor" in assigned.get(p["wavenumber"], ())]
    if scissor:
        return rule["primary"], "medium", witnesses + [[max(scissor, key=lambda p: p["relative"])]]
    if low_ch and 3310 <= stretch[0]["wavenumber"] <= 3350:
        return rule["secondary"], "medium", witnesses + [[max(low_ch, key=lambda p: p["relative"])]]
    return None


def infer_structure(peaks, assignments=None, tol=8.0, spectrum="ir", opts=None,
                    widths=None, acid_envelope=None, trace=None, local_prominence=None):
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
        if confidence == "high" and any(group not in assigned.get(bands[0]["wavenumber"], ())
                for group, bands in zip(rule.get("high_assigned_groups", []), matched)):
            confidence = "medium"
        add(category.replace("_", " "), conclusion, confidence)
        for assignment in assignments or []:
            if assignment["wavenumber"] in wns:
                note = {"then": conclusion, "bands": wns}
                for index, witnesses in enumerate(matched):
                    coupled = rule.get("coupled_modes", {}).get(str(index))
                    if coupled and any(p["wavenumber"] == assignment["wavenumber"] for p in witnesses):
                        note["coupled"] = coupled
                    structural = rule.get('structural_groups', {}).get(str(index))
                    if structural and any(p['wavenumber'] == assignment['wavenumber'] for p in witnesses):
                        note['group'] = structural
                    group = rule.get('assigned_groups', {}).get(str(index)) or rule.get('compatible_assignment', {}).get(str(index))
                    if any(p['wavenumber'] == assignment['wavenumber'] for p in witnesses) and any(
                            c['group_id'] == group and c.get('alternative') for c in assignment['candidates']):
                        note['group'] = group
                assignment["structure_notes"].append(note)

    readings = assignments
    if readings is None:
        readings = assign_bands(peaks, tol=tol, spectrum=spectrum, opts=opts, widths=widths)
    assigned = {a['wavenumber']: groups for a in readings if (groups := {
        c['group_id'] for c in a['candidates'] if not c['broad'] or c.get('alternative')})}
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
    resolved = {p['wavenumber'] for p in peaks if p.get('above_noise', True)}
    overtones = {}
    for wn in positions:
        for hit in kb.lookup(wn, category="overtone", wavenumbers=positions, opts=opts,
                             relatives=relatives, resolved=resolved):
            if hit["group"]["id"] == "oop_overtone" and hit["supported"]:
                overtones[wn] = hit["range"]
    carbonyl_peaks = [p for p in peaks if spectrum != "ir" or "carbonyl" not in _ir_demotions(p, tol)]
    carbonyl = set()
    contour = False
    amide_partners = set()
    amide_nh = set()
    chelated_pairs = set()
    coupled_carbonyls = set()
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
                if rule.get('chelated_oh'):
                    chelated_pairs.add((matched[2][0]['wavenumber'], matched[1][0]['wavenumber']))
                for group in matched[:rule.get("carbonyl_bands", 1)]:
                    carbonyl.update(p["wavenumber"] for p in group)
                    if rule.get("carbonyl_bands", 1) > 1:
                        coupled_carbonyls.update(p["wavenumber"] for p in group)
                contour |= rule.get("contour", False)
                if rule.get("amide_pair"):
                    amide_partners.update(p["wavenumber"] for p in matched[1])
                    for index, group in rule['assigned_groups'].items():
                        if group == 'nh_stretch':
                            amide_nh.update(p['wavenumber'] for p in matched[int(index)])
    aromatic = None
    aromatic_patterns = []
    olefin_patterns = {}
    # An out-of-plane band alone is nonspecific. A weak ring stretch can
    # corroborate it if an aromatic C-H stretch is also resolved.
    ring_supported = _ring_supported(peaks, tol)
    aromatic_nitro_context = (
        any(1585 <= p["wavenumber"] <= 1615 and p["relative"] >= 0.08 and p.get("above_noise", True) for p in peaks)
        and not any(1560 <= p["wavenumber"] <= 1585 and p["relative"] >= 0.5 for p in peaks)
        and (any(3010 <= p["wavenumber"] <= 3110 and p.get("above_noise", True) for p in peaks)
             or any(1480 <= p["wavenumber"] <= 1555 and p["relative"] >= 0.45 for p in peaks))
    )
    terminal_bands = set()
    for rule in kb.DIAG['alkyne_type']['rules']:
        if not rule.get('terminal_stretch') or rule.get('spectrum') != spectrum or rule.get('phase', opts.get('phase')) != opts.get('phase'):
            continue
        ok, matched = _rule_matches(rule, peaks, tol, widths=widths, assigned=assigned)
        if ok:
            terminal_bands.update(p['wavenumber'] for p in matched[rule.get('terminal_index', 0)])
    # Prefer corroborated environments over single-window guesses for
    # the same band. A companion near twice a ring vibration may be mixed
    # with a carbonyl by Fermi resonance (Pavia, section 2.14G).
    # A coupled anhydride doublet owns both bands, including its lower component.
    explained = coupled_carbonyls.copy()
    coupled_ring = None
    if spectrum == "ir" and trace is not None:
        def match_trace(rule):
            ok, bands = _rule_matches(rule, carbonyl_peaks, min(tol, 8), widths=widths, assigned=assigned)
            return bands if ok else None

        patterns = kb.KB["trace_patterns"]
        rule = patterns["aryl_acyl"]
        bands = match_trace(rule)
        if bands and not any(bands[i][0]["wavenumber"] in coupled_carbonyls for i in (0, 5)):
            main, _, _, _, ring, side = [group[0] for group in bands]
            spacing = main["wavenumber"] - side["wavenumber"]
            if (15 <= spacing <= 70 and side["relative"] < main["relative"]
                    and abs(2 * ring["wavenumber"] - side["wavenumber"]) <= 25):
                record("acyl environment", rule, bands)
                coupled_ring = ring["wavenumber"]
                explained.add(side["wavenumber"])
                carbonyl.add(main["wavenumber"])
        if not acid_envelope:
            for rule in patterns["conjugated_esters"]:
                bands = match_trace(rule)
                if not bands or bands[0][0]["wavenumber"] in explained:
                    continue
                if bands[1][0]["wavenumber"] - bands[2][0]["wavenumber"] < 35:
                    continue
                record("carbonyl_type", rule, bands)
                explained.add(bands[0][0]["wavenumber"])
                carbonyl.add(bands[0][0]["wavenumber"])
                if rule["structural_groups"]["3"] == "cc_stretch":
                    alkene = bands[3][0]["wavenumber"]
                    explained.add(alkene)
                    carbonyl.discard(alkene)
        rule = patterns["overlapping_amide"]
        bands = match_trace(rule)
        if bands and not amide_partners and not terminal_bands:
            record("carbonyl_type", rule, bands)
            explained.add(bands[0][0]["wavenumber"])
            carbonyl.add(bands[0][0]["wavenumber"])
            amide_nh.update(group[0]["wavenumber"] for group in bands[1:3])
    occupied_xh = terminal_bands | amide_nh
    for category, block in kb.DIAG.items():
        for rule in block["rules"]:
            if rule.get("spectrum", spectrum) != spectrum:
                continue
            if rule.get("phase") and rule["phase"] != opts.get("phase"):
                continue
            if rule.get("requires_acid_envelope") and not acid_envelope:
                continue
            available = peaks if category not in ("nitrogen_oxygen", "carboxylate_nitro", "amine_type", "alkene_substitution") else [
                p for p in peaks if p["wavenumber"] not in amide_partners]
            if category in carbonyl_categories:
                available = carbonyl_peaks
                if rule.get("fallback_carbonyl") and explained:
                    available = [p for p in available if p["wavenumber"] not in explained]
            if rule.get("demote_ir") and spectrum != "ir":
                continue
            if rule.get('check_alcohol_conflicts') and occupied_xh:
                available = [p for p in available if p['wavenumber'] not in occupied_xh]
            if category == "nitrogen_oxygen" and rule.get("nitro_class"):
                if rule["nitro_class"] == "aliphatic" and aromatic_nitro_context:
                    continue
                if rule["nitro_class"] == "aromatic" and not aromatic_nitro_context:
                    if any(_rule_matches(r, available, tol, carbonyl, overtones, widths=widths, assigned=assigned)[0]
                           for r in block["rules"] if r.get("nitro_class") == "aliphatic"):
                        continue
            ok, matched = _rule_matches(rule, available, tol, carbonyl, overtones,
                                       widths=widths, assigned=assigned)
            if not ok:
                continue
            if (rule.get('check_alcohol_conflicts') and any(p['relative'] >= 0.55 for p in _band_matches(peaks, 1650, 1855, 0))
                    and not (ring_supported and any(oh == matched[0][0]['wavenumber'] and acyl != matched[1][0]['wavenumber']
                                                    for oh, acyl in chelated_pairs))):
                add('alcohol overlap', 'O-H and C-O in the presence of a strong carbonyl do not establish a separate alcohol (Mayo Ch. 6 IV.A-B; Ch. 7 Table 7.2).', 'advisory')
                continue
            if category == "aromatic_substitution":
                if not ring_supported:
                    continue
                if coupled_ring is not None and matched[0][0]["wavenumber"] == coupled_ring:
                    add("ring mode overlap", "The ring vibration may couple to the carbonyl. Check the substitution pattern independently.", "advisory")
                    continue
                aromatic_patterns.append((rule, matched))
            elif rule.get("alkene_pattern"):
                witness = matched[1][0]["wavenumber"]
                olefin_patterns.setdefault(witness, []).append((rule, matched))
            else:
                record(category, rule, matched)
    if aromatic_patterns:
        has_ortho = any(r.get("pattern") == "ortho" for r, _ in aromatic_patterns)
        has_para = any(r.get("pattern") == "para" for r, _ in aromatic_patterns)
        aliphatic_nitro = not aromatic_nitro_context and any(
            f["topic"] == "nitrogen oxygen" and "aliphatic" in f["conclusion"].lower() for f in findings
        )
        for r, m in (() if aliphatic_nitro else aromatic_patterns):
            if r.get("pattern") in ("monosubstituted", "meta", "1,2,3-trisubstituted") and len(m) > 1:
                primary_rel = m[0][0]["relative"]
                sup_wn = m[1][0]["wavenumber"]
                sup_rel = m[1][0]["relative"]
                if has_ortho and sup_wn < 680 and sup_rel < 0.25 * primary_rel:
                    continue
                if has_para and sup_rel < 0.10 and sup_rel < 0.25 * primary_rel:
                    continue
            score = (m[0][0]["relative"], len(m))
            if aromatic is None or score > aromatic[0]:
                aromatic = (score, r, m)
    for patterns in olefin_patterns.values():
        ambiguous = len({rule["alkene_pattern"] for rule, _ in patterns}) > 1
        for rule, matched in patterns:
            shared_wag = (
                (rule['alkene_pattern'] == 'cis' and ring_supported)
                or (rule['alkene_pattern'] == 'trisubstituted'
                    and (ring_supported or (matched[1][0]['relative'] < 0.25
                                            and matched[1][0]['wavenumber'] < 1665 - tol)))
            )
            record("alkene_substitution", {**rule, 'confidence': 'low'} if shared_wag else rule, matched, ambiguous)
    if aromatic:
        _, rule, matched = aromatic
        same_band = [pattern for pattern in aromatic_patterns
                     if pattern[1][0][0]["wavenumber"] == matched[0][0]["wavenumber"]]
        # The low-frequency tolerance skirt belongs to the 690 core. Its
        # upper skirt overlaps the polar interference region and cannot
        # establish that core. Use each rule's effective matching tolerance,
        # retaining half a wavenumber for the table's integer-rounded endpoint.
        core_windows = [(min(window) - candidate.get("tolerance", tol), max(window) + 0.5)
                        for candidate in kb.DIAG["aromatic_substitution"]["rules"]
                        if candidate.get("pattern") in ("monosubstituted", "meta")
                        for window in candidate.get("support", [])]
        def in_core(wn):
            return any(lo <= wn < hi for lo, hi in core_windows)
        core_support = any(in_core(p["wavenumber"])
                           for _, bands in same_band for group in bands[1:] for p in group) or (
            any(r.get("pattern") in ("monosubstituted", "meta") for r, _ in same_band)
            and any(682 <= p["wavenumber"] <= 698 and p.get("relative", 0) >= 0.1
                    and (p.get("above_noise", True) or p.get("relative", 0) >= 0.25)
                    for p in peaks)
        )
        interfering_support = any(
            min(window) - other_rule.get("tolerance", tol) <= p["wavenumber"]
            <= max(window) + other_rule.get("tolerance", tol) and not in_core(p["wavenumber"])
            for other_rule, other_matched in same_band
            if other_rule.get("pattern") == "1,2,3-trisubstituted"
            for window, group in zip(other_rule.get("support", []), other_matched[1:]) for p in group)
        if not core_support and interfering_support:
            rule = {**rule, "confidence": "medium", "then": rule["then"] +
                    " Strongly polar substituents may introduce interfering bands at 700-725 cm^-1; ortho disubstitution cannot be excluded (Ning Ch. 5)."}
        record("aromatic substitution", rule, matched)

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
          if 3150 <= a["wavenumber"] <= 3500 and a.get("relative", 1) >= 0.15]
    scissoring = any(p['relative'] >= 0.04 and 'nh2_scissor' in assigned.get(p['wavenumber'], ())
                     for p in _band_matches(peaks, 1590, 1650, 0))
    if len(xh) == 2 and not terminal_bands and scissoring:
        add("3300 cm^-1 band shape",
            "Two bands in 3150-3500 cm^-1 (%s cm^-1) form the doublet of a "
            "primary -NH2 group: the two N-H bonds give a symmetric and an "
            "antisymmetric stretch (Ning Ch. 5.5.1.1, Ch. 5.4.1.1)."
            % ", ".join(_wn_text(a["wavenumber"]) for a in xh), "medium")
    elif len(xh) >= 2 and not amide_nh:
        add('3300 cm^-1 band shape', 'A split X-H contour alone does not establish a primary -NH2 doublet; check the NH2 scissoring band (Mayo Ch. 6 V.E).', 'advisory')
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
        elif shape in ("blunt", "broad") and wn not in terminal_bands:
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
    # "There is a band below 3000" is not the same as "there is an sp3
    # C-H". The four aliphatic stretches are 2960, 2925, 2870 and 2850 and
    # they overlap into one envelope (Ch. 2 Table 2.1), so a weak band at
    # 2869 or 2827 is not evidence of an alkyl group: on benzene those
    # positions carry aromatic overtones, and on a mulled sample they
    # carry the mulling medium. The reading of "both sp2 and sp3 are
    # present" therefore needs a band inside the aliphatic envelope that
    # is above the noise and strong enough to be a C-H stretch rather
    # than a faint overtone. The floor is the one this knowledge base
    # already uses when an sp3 C-H is asked for as corroboration
    # (partner_min_relative 0.10 in the ketone, aldehyde and ester
    # rules); the aliphatic stretches are strong bands there.
    aliphatic = [p for p in peaks
                 if 2800 <= p["wavenumber"] < 3000
                 and 2850 <= p["wavenumber"] <= 2985
                 and p.get("above_noise", True)
                 and p["relative"] >= 0.10]
    below = [p["wavenumber"] for p in aliphatic]
    cc_support = [p for p in _band_matches(peaks, 1630, 1680, tol)
                  if p['wavenumber'] in resolved and p['wavenumber'] not in carbonyl]
    confirmed_unsat = any(
        key in ("aromatic", "alkene", "alkyne")
        for f in findings if f["confidence"] in ("medium", "high") for key in f["classes"]
    )
    unsaturated = bool(terminal_bands) or confirmed_unsat or any(_olefin_witness(p, peaks, tol) for p in cc_support)
    if above and below:
        add("hybridisation",
            "Bands above 3000 (%s cm^-1) and below 3000 (%s cm^-1) are consistent with both sp2/sp and "
            "sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A)."
            % (", ".join(_wn_text(b) for b in above),
               ", ".join(_wn_text(b) for b in below)),
            "high" if unsaturated else "low")

    for wn, band in overtones.items():
        add("overtone check", ("Band" if cc_support else "Possible band assignment") +
            " at %s cm^-1: %s" % (_wn_text(wn), band["note"]), "high" if cc_support else "low")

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
    siloxane_overlap = all(any(p.get('above_noise') for p in _band_matches(peaks, *window, 0))
                           for window in ((2935, 2985), (1245, 1275), (1000, 1100), (790, 810)))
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
        if siloxane_overlap:
            text += ' The fingerprint also overlaps the methylsiloxane deformation, Si-O-Si stretch and rocking pattern; check elemental composition.'
            confidence = 'low'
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
                    if p["wavenumber"] not in carbonyl and p['wavenumber'] not in amide_partners]
    sp2_ch = any(p['wavenumber'] in resolved for p in _band_matches(peaks, 3010, 3110, tol))
    strong_olefin = [p for p in olefin_bands if p["relative"] >= 0.25]
    weak_olefin = [p for p in olefin_bands if 0.03 <= p["relative"] < 0.25]
    if olefin_bands:
        oop = [p for p in peaks if p["relative"] >= 0.08 and p.get('above_noise', True)]

        def reliable_group(bands, group):
            positions = {band['wavenumber'] for band in bands}
            return any(a['wavenumber'] in positions and any(c['group_id'] == group and not c['broad']
                       for c in a['candidates']) for a in readings)

    if strong_olefin:
        # When an aromatic ring is supported, 3010-3110 and 650-730 / 795-840
        # overlap aromatic C-H stretching and out-of-plane bends; require
        # independent vinyl/vinylidene/trans or shifted terminal =CH2 wag evidence.
        strong_wag = (
            (reliable_group(oop, 'oop_vinyl_terminal')
             and (reliable_group(strong_olefin, 'cc_stretch')
                  or (sp2_ch and not reliable_group(strong_olefin, 'nh2_scissor')
                      and not reliable_group(strong_olefin, 'amide_II'))))
            or (sp2_ch and any(
                (rule['alkene_pattern'] in ('vinyl', 'vinylidene', 'trans')
                 or (not ring_supported and rule['alkene_pattern'] == 'cis'))
                for p in strong_olefin
                for rule, _ in olefin_patterns.get(p['wavenumber'], ())))
        )
        add("alkene",
            "Possible C=C stretch; the medium-to-strong band at %s cm^-1 points to a vinyl, cis or "
            "vinylidene olefin (Ch. 3 II.A)."
            % ", ".join(str(int(b["wavenumber"])) for b in strong_olefin),
            'medium' if strong_wag else 'low')
    elif weak_olefin:
        # The KB includes substituent-shifted terminal =CH2 wags (e.g. 942
        # for methacrylate). Reuse a reliable assignment instead of requiring
        # every terminal wag to lie in the unsubstituted 910/990 windows.
        anchors = [p for p in weak_olefin if p['relative'] >= 0.04 and _olefin_witness(p, peaks, tol)]

        shifted_terminal = reliable_group(anchors, 'cc_stretch') and reliable_group(oop, 'oop_vinyl_terminal')
        paired = shifted_terminal or (sp2_ch and any(rule['alkene_pattern'] in ('vinyl', 'vinylidene', 'trans')
            for peak in anchors for rule, _ in olefin_patterns.get(peak['wavenumber'], ())))
        ambiguous = any(len({rule["alkene_pattern"] for rule, _ in olefin_patterns.get(p["wavenumber"], [])}) > 1
                        for p in weak_olefin)
        add("alkene",
            "Possible C=C stretch at %s cm^-1. A weak stretch alone does not resolve substitution (Ch. 3 II.A)."
            % ", ".join(str(int(b["wavenumber"])) for b in weak_olefin)
            + (" " + expected_classes()["alkene"]["ambiguous_wags"] if ambiguous else ""),
            "medium" if paired else "low")

    if trace is not None and spectrum == "ir":
        confirmed = {key for f in findings if f["confidence"] in ("medium", "high") for key in f["classes"]}
        if not confirmed.intersection(("amine", "amide", "aromatic", "alcohol", "alkene", "alkyne", "ether")):
            observed = _amine_witnesses(trace, peaks, assigned, opts.get("phase"), local_prominence)
            if observed:
                conclusion, confidence, witnesses = observed
                record("amine_type", {"then": conclusion, "confidence": confidence}, witnesses)
        if not acid_envelope and not confirmed.intersection((
                "ketone", "ester", "aldehyde", "amide", "anhydride", "carboxylic_acid", "aromatic")):
            rule = kb.KB["trace_patterns"]["saturated_ketone"]
            ok, matched = _rule_matches(rule, peaks, widths=widths, assigned=assigned)
            if ok and all(_covers_trace(trace["x"], lo, hi) for lo, hi in
                          ((1000, 1300), (1650, 1870), (2500, 2995), (3150, 3700))):
                record("carbonyl_type", rule, matched)

    for key in sorted({key for band in readings for key in band.get("limitations", [])}):
        add("assignment limit", expected_classes()[key]["needs"], "advisory")
    return findings


def _shape_context(x, y, orientation=None, baseline=None):
    """Cache ascending samples and noise; baseline uses the original y units."""
    orientation = orientation or detect_orientation(y, x)
    x, y = np.asarray(x, float), np.asarray(y, float)
    sign = -1 if orientation == "transmittance" else 1
    y = sign * y
    base = None if baseline is None else sign * np.broadcast_to(np.asarray(baseline, float), y.shape)
    if len(x) and x[0] > x[-1]:
        x, y = x[::-1], y[::-1]
        if base is not None:
            base = base[::-1]
    floor = 1e-12 * max(1.0, float(np.max(np.abs(y))) if len(y) else 0.0)
    dx = np.diff(x)
    step = float(np.median(dx[dx > 0])) if np.any(dx > 0) else 1.0
    noise = float(np.median(np.abs(np.diff(y, n=2)))) / 1.65 if len(y) > 2 else 0.0
    return {"x": x, "y": y, "base": base, "floor": floor, "step": step, "noise": noise}


def _shape_trace(ctx, centre, radius):
    """Expand local flanks until a linear or quadratic background fits.

    Independently fitted endpoint derivatives distinguish slow curvature from
    peak wings. Resolved neighbour valleys bound the local measurement.
    """
    x, y, base = (ctx[k] for k in ("x", "y", "base"))
    if base is not None:
        return x, y - base
    span = max(64.0, 4 * ctx["step"])
    max_span = max(span, min(centre - x[0], x[-1] - centre))
    previous = None
    valleys = [None, None]
    while True:
        lo = max(0, int(np.searchsorted(x, centre - span)))
        hi = min(len(x), int(np.searchsorted(x, centre + span, side="right")))
        if hi - lo < 5 or previous == (lo, hi):
            return None
        previous = (lo, hi)
        sx, sy = x[lo:hi], y[lo:hi]
        strip = max(2 * ctx["step"], 0.1 * span)
        left = np.flatnonzero(sx <= sx[0] + strip)
        right = np.flatnonzero(sx >= sx[-1] - strip)
        anchors = []
        for indices in (left, right):
            tx, ty = sx[indices], sy[indices]
            mx, my = float(np.mean(tx)), float(np.mean(ty))
            denominator = float(np.sum((tx - mx) ** 2))
            slope = float(np.sum((tx - mx) * (ty - my))) / denominator if denominator else 0.0
            # Orthogonal quadratic term estimates local background curvature
            # without conflating it with the endpoint's first derivative.
            dx = tx - mx
            variance = float(np.mean(dx ** 2))
            skew = float(np.sum(dx ** 3)) / denominator if denominator else 0.0
            q = dx ** 2 - variance - skew * dx
            qq = float(np.sum(q ** 2))
            curvature = float(np.sum(q * (ty - my))) / qq if qq > ctx["floor"] else 0.0
            anchors.append((mx, my, slope, curvature, variance, skew))
        (ax, ay, al, ak, av, askew), (bx, by, bl, bk, bv, bskew) = anchors
        if bx <= ax:
            return None
        slope = (by - ay) / (bx - ax)
        signal = sy - (ay + slope * (sx - ax))
        local = np.flatnonzero(np.abs(sx - centre) <= radius)
        height = max(0.0, float(np.max(signal[local]))) if len(local) else 0.0
        if not len(local):
            return None
        maxima = [i for i in local if 0 < i < len(sx) - 1
                  and signal[i] > signal[i - 1] and signal[i] >= signal[i + 1]
                  and signal[i] >= max(0.25 * height, 6 * ctx["noise"], ctx["floor"])]
        # Prefer the queried resolved band over a taller neighbour in radius.
        pivot = min(maxima, key=lambda i: (abs(sx[i] - centre), i)) if maxima else int(local[np.argmax(signal[local])])
        background_slope = slope
        # A resolved valley before a neighbouring band is also a background
        # anchor. Keep each side independently as the other flank expands.
        for side, direction in enumerate((-1, 1)):
            if valleys[side] is not None:
                continue
            top = low = float(signal[pivot])
            low_index = pivot
            for pos in range(pivot + direction, len(sx) if direction > 0 else -1, direction):
                value = float(signal[pos])
                if value > top:
                    top = low = value
                    low_index = pos
                elif value < low:
                    low, low_index = value, pos
                if (low <= 0.2 * height and top - low >= max(0.8 * height, 4 * ctx["noise"], ctx["floor"])
                        and value - low > max(0.05 * height, 4 * ctx["noise"], ctx["floor"])):
                    valleys[side] = (float(sx[low_index]), float(sy[low_index]))
                    break
        if valleys[0] is not None:
            ax, ay = valleys[0]
        if valleys[1] is not None:
            bx, by = valleys[1]
        if bx <= ax:
            return None
        slope = (by - ay) / (bx - ax)
        signal = sy - (ay + slope * (sx - ax))
        height = max(0.0, float(np.max(signal[local]))) if len(local) else 0.0
        distance = min(span, bx - ax)
        allowance = max(0.02 * height, 4 * ctx["noise"] * distance / strip, ctx["floor"])
        if span >= max_span:
            allowance = max(allowance, 0.1 * height)
        # A neighbour valley can sit on a broad band's tail, so retain the
        # remote-background slope check. Also allow the actual anchor line:
        # the discarded endpoint may instead sit on the neighbouring peak.
        slopes = (background_slope, slope) if any(v is not None for v in valleys) else (slope,)
        quiet = all(valleys[side] is not None or min(abs(gradient - s) for s in slopes) * distance <= allowance
                    for side, gradient in enumerate((al, bl)))
        if not quiet and all(v is None for v in valleys):
            # Fit the slow quadratic trend from the endpoint strips. Checking
            # its derivatives on BOTH sides rejects peak wings, including a
            # symmetric peak that would fool a slope-sum-only criterion.
            curvature = (ak + bk) / 2
            ay -= curvature * av
            by -= curvature * bv
            slope = (by - ay) / (bx - ax)
            curved = sy - (ay + slope * (sx - ax) + curvature * (sx - ax) * (sx - bx))
            height = max(0.0, float(np.max(curved[local])))
            allowance = max(0.02 * height, 4 * ctx["noise"] * distance / strip, ctx["floor"])
            errors = [abs(al - curvature * askew - (slope + curvature * (ax - bx))) * distance,
                      abs(bl - curvature * bskew - (slope + curvature * (bx - ax))) * distance]
            # At the observed limits, tolerate low residual Lorentzian tails,
            # but never a steep truncated flank. Half-height crossings below
            # remain mandatory; reaching an edge alone is not convergence.
            if span >= max_span:
                allowance = max(allowance, 0.1 * height)
            quiet = max(errors) <= allowance
            if quiet:
                signal = curved
        if quiet:
            inside = (sx >= ax) & (sx <= bx)
            # Explicit baselines use the entire trace; inferred baselines
            # must cross half height within their observed background anchors.
            return sx[inside], signal[inside]
        span = min(span * 2, max_span)


def measure_shape(x, y, wavenumber, window=12.0, orientation=None, baseline=None,
                  context=None):
    """Measure interpolated FWHM above a local flank baseline.

    Apex recovery is limited to 25 cm^-1 and rejects insignificant shoulder
    maxima. Equal plateaus use their physical midpoint. An external baseline
    is in the original intensity coordinate system, including transmittance.
    """
    unknown = {"width": None, "asymmetry": None, "shape": "unknown"}
    if len(x) < 10:
        return unknown
    ctx = context if context is not None else _shape_context(x, y, orientation, baseline)
    radius = min(max(float(window), 2 * ctx["step"]), 25.0)
    trace = _shape_trace(ctx, wavenumber, radius)
    if trace is None:
        return unknown
    x, signal = trace
    offset = int(np.searchsorted(ctx["x"], x[0]))
    raw = ctx["y"][offset:offset + len(x)]
    local = np.flatnonzero(np.abs(x - wavenumber) <= radius)
    if not len(local):
        return unknown
    maximum = float(np.max(signal[local]))
    floor = ctx["floor"]
    threshold = max(6 * ctx["noise"], floor)
    candidates = []
    i = 1
    while i < len(x) - 1:
        end = i
        # Detector saturation is flat in the raw trace even when subtracting
        # a sloped baseline tilts it; use its geometric midpoint in that case.
        while end + 1 < len(x) and (abs(signal[end + 1] - signal[i]) <= floor
                                   or abs(raw[end + 1] - raw[i]) <= floor):
            end += 1
        apex = float((x[i] + x[end]) / 2)
        # A raw flat top can tilt after background subtraction. Test its
        # maximum and prominence in the same raw coordinates that defined
        # the plateau; keep the corrected signal for the half-height width.
        raw_plateau = end > i and np.all(np.abs(raw[i:end + 1] - raw[i]) <= floor)
        contour = raw if raw_plateau else signal
        if (end < len(x) - 1 and abs(apex - wavenumber) <= radius
                and contour[i] > contour[i - 1] + floor and contour[end] > contour[end + 1] + floor
                and signal[i] >= max(0.25 * maximum, threshold)):
            peak_height = max(contour[i], contour[end])
            minima = []
            for start, direction in ((i, -1), (end, 1)):
                low = contour[start]
                pos = start + direction
                while 0 <= pos < len(x) and contour[pos] <= peak_height + floor:
                    low = min(low, contour[pos])
                    pos += direction
                minima.append(low)
            if peak_height - max(minima) >= threshold:
                candidates.append((abs(apex - wavenumber), i, end, apex))
        i = end + 1
    if not candidates:
        return unknown
    _, idx, end, apex = min(candidates)
    # Endpoint mean evaluates a tilted saturation plateau at its midpoint.
    half = (signal[idx] + signal[end]) / 4
    edges = []
    for pos, direction in ((idx, -1), (end, 1)):
        while 0 <= pos + direction < len(x) and signal[pos + direction] >= half:
            pos += direction
        other = pos + direction
        if not 0 <= other < len(x):
            return unknown
        edges.append(float(x[pos] + (x[other] - x[pos])
                           * (half - signal[pos]) / (signal[other] - signal[pos])))
    left, right = edges
    # Equally high lobes in one connected half-height envelope share a
    # centre, just as a flat plateau does; choosing either lobe invents skew.
    tied = [p[3] for p in candidates if left <= p[3] <= right
            and abs(signal[p[1]] - signal[idx]) <= max(floor, 0.01 * signal[idx], 2 * ctx["noise"])]
    apex = (min(tied) + max(tied)) / 2
    width = right - left
    asym = float(((apex - left) - (right - apex)) / width) if width else 0.0
    shape = _width_shape(width)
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
    by_wavenumber = {a["wavenumber"]: a for a in assignments}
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
            a = by_wavenumber.get(p["wavenumber"])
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


class _TransmissionWindow(NamedTuple):
    low: float
    high: float
    opaque: bool
    low_flux: bool


def _stretch_transmission(x, y):
    if getattr(y, 'declared_orientation', None) != 'transmittance':
        return None
    axis = np.asarray(x)
    trace = np.asarray(y)[(axis >= 1630) & (axis <= 1680)]
    if not len(trace):
        return None
    scale = 100 if getattr(y, "percent_t", False) or np.max(y) > 2 else 1
    low, high = trace.min() / scale, trace.max() / scale
    covered = axis.min() <= 1630 and axis.max() >= 1680 and len(trace) >= 3
    return _TransmissionWindow(low, high, covered and 0 <= low <= high <= prep.MIN_TRANSMITTANCE,
                               covered and 0 <= low <= high <= .01)


def _stretch_window_note(x, state, transmission, peaks, assignments, tol):
    if transmission and transmission.low_flux and not transmission.opaque:
        return (f'Raw transmission in 1630-1680 cm^-1: {100*transmission.low:.2f}%-{100*transmission.high:.2f}%. '
                'Low transmitted flux throughout this window limits sensitivity to a weak C=C band; '
                'neither detector saturation nor the absorber is established.')
    if _band_matches(peaks, 1630, 1680, tol):
        return None
    wag = next((band for band in assignments if band['relative'] >= 0.08 and
                any(c['group_id'] == 'oop_trans' and not c['broad'] for c in band['candidates'])), None)
    if wag is not None:
        prefix = f"Trans wag at {_wn_text(wag['wavenumber'])} cm^-1; "
    elif any(p.get('above_noise') for p in _band_matches(peaks, 795, 840, 0)):
        prefix = 'Band in the 795-840 cm^-1 wag region is not specific; '
    elif transmission and transmission.opaque:
        prefix = ''
    else:
        return None
    text = prefix + 'C=C stretch at 1630-1680 cm^-1 not resolved. '
    axis = np.asarray(x)
    window = (axis >= 1630) & (axis <= 1680)
    if axis.min() > 1680 or axis.max() < 1630 or not window.any():
        return text + 'Window not covered by the samples.'
    if axis.min() > 1630 or axis.max() < 1680:
        return text + 'Only part of the window is covered.'
    if transmission is None:
        return text + 'No cause established.'
    low, high, opaque, _ = transmission
    if state.upper().startswith(('SOLUTION', 'AQUEOUS SOLUTION')):
        text += f'JCAMP STATE: {state}. '
    text += f'Raw transmission in window: {100*low:.2f}%-{100*high:.2f}%. '
    if opaque:
        text += 'Sampled window is at the transmission floor.'
        if state.upper().strip() in ('AQUEOUS SOLUTION', 'SOLUTION IN WATER'):
            text += ' C=C may be masked by the overlapping water bending absorption.'
        return text
    return text + 'No cause established.'


def _clipped_transmittance_spans(x, y):
    if getattr(y, 'declared_orientation', None) != 'transmittance':
        return []
    ax = np.asarray(x, float)
    vals = np.asarray(y, float)
    if not len(vals):
        return []
    scale = 100.0 if getattr(y, "percent_t", False) or np.max(vals) > 2 else 1.0
    norm = vals / scale
    if np.max(norm) <= prep.MIN_TRANSMITTANCE:
        return []
    order = np.argsort(ax)
    ax, norm = ax[order], norm[order]
    spans = []
    start = end = None
    for wn, val in zip(ax, norm):
        if 0 <= val <= prep.MIN_TRANSMITTANCE:
            if start is None:
                start = float(wn)
            end = float(wn)
        elif start is not None:
            spans.append((start, end))
            start = end = None
    if start is not None:
        spans.append((start, end))
    return spans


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
    dispersion = getattr(y, "dispersion", False)
    reflectance = spectrum == 'ir' and getattr(y, 'reflectance', False)
    resolution = getattr(y, "resolution", None)
    state = getattr(y, 'state', '')
    transmission = _stretch_transmission(x, y) if spectrum == 'ir' else None
    opts = {"phase": getattr(y, "phase", None), "resolution": resolution if resolution and 0 < resolution <= tol else 0, **(opts or {})}
    clipped_spans = (_clipped_transmittance_spans(x, y)
                     if spectrum == "ir" and not dispersion and not reflectance and opts.get("auto_abs", True)
                     else [])
    if spectrum == "ir":
        processed = prep.preprocess(x, y, opts)
        x, y = processed["x"], processed["y"]
        orientation = processed["orientation"]
        prep_notes = processed["notes"]
    else:
        orientation = detect_orientation(y, x)
        prep_notes = []

    peaks = find_peaks(x, y, orientation=orientation, prominence=prominence,
                       prominence_percent=0.0 if opts.get("prominence_percent") is None else opts["prominence_percent"])
    if transmission and (transmission.opaque or (transmission.low_flux and transmission.low == transmission.high)):
        peaks = [peak for peak in peaks if not 1630 <= peak['wavenumber'] <= 1680]
    raman_peaks = None
    if raman_x is not None:
        raman_orientation = detect_orientation(raman_y, raman_x)
        raman_peaks = find_peaks(raman_x, raman_y, orientation=raman_orientation,
                                 prominence=prominence)
    # Ning Ch. 5.5.1.1: frequency, intensity AND band shape must all agree.
    # The shape is measured BEFORE the assignment, because the assignment
    # reads it: the width is what separates an isocyanate from a nitrile,
    # and the two share the 2250 cm^-1 region (Mayo Ch. 4).
    shape_context = _shape_context(x, y, orientation) if peaks else None
    shapes = {}
    widths = {}
    for p in peaks:
        shapes[p["wavenumber"]] = measure_shape(
            x, y, p["wavenumber"], orientation=orientation, context=shape_context)
        widths[p["wavenumber"]] = shapes[p["wavenumber"]]["width"]
    assignments = assign_bands(peaks, raman_peaks, tol=tol, spectrum=spectrum,
                               opts=opts, widths=widths, shapes=shapes)

    for a in assignments:
        a["shape"] = shapes.get(a["wavenumber"]) or measure_shape(
            x, y, a["wavenumber"], orientation=orientation, context=shape_context)

    local_prominence = prominence
    if len(y) and opts.get("prominence_percent"):
        local_prominence = max(prominence or 0, np.ptp(y) * opts["prominence_percent"] / 100)
    if reflectance:
        findings = [dict(topic='measurement type', conclusion=prep.REFLECTANCE_NOTE,
                         confidence='advisory', classes=[], expected=None)]
    else:
        findings = infer_structure(peaks, assignments, tol=tol, spectrum=spectrum,
                                   opts=opts, widths=widths,
                                   acid_envelope=_acid_envelope(x, y, orientation),
                                   trace=None if dispersion else shape_context,
                                   local_prominence=local_prominence)
    if spectrum == 'ir' and not reflectance:
        note = _stretch_window_note(x, state, transmission, peaks, assignments, tol)
        if note:
            findings.append(dict(topic='missing C=C stretch', confidence='advisory', conclusion=note,
                                 classes=[], expected=None, window_for='alkene'))
        if clipped_spans:
            def _clip_wn(wn):
                val = round(float(wn), 2)
                return str(int(val)) if val.is_integer() else str(val)
            shown = [_clip_wn(lo) if round(lo, 2) == round(hi, 2) else f"{_clip_wn(lo)}-{_clip_wn(hi)}"
                     for lo, hi in clipped_spans[:4]]
            extra = f" ({len(clipped_spans) - 4} more)" if len(clipped_spans) > 4 else ""
            findings.append(dict(
                topic='transmission clipping',
                confidence='advisory',
                conclusion=(
                    f"Zero-transmission clipping at {', '.join(shown)}{extra} cm^-1 was floored to 5 absorbance units; "
                    "whole-spectrum relative heights of unclipped bands are compressed."
                ),
                classes=[],
                expected=None,
            ))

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
