"""Assign functional groups to observed bands and infer structure.

Every rule here traces back to the May/Miller/Hannah course notes; the source
table or chapter is carried in each result so the reasoning stays auditable.
"""
from . import knowledge as kb
from .knowledge import UNRELIABLE
from .peakfind import find_peaks

import numpy as np

# A mineral family is only reported when the spectrum matches one of the
# family's band-SET patterns (a co-occurrence of fingerprint-region bands).
# This is the discriminator between an inorganic and an organic sample: an
# organic spectrum never matches a mineral band set convincingly.
MIN_MINERAL_PATTERN = 0.25



# ------------------------------------------------------------------ helpers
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


def _strength_label(rel, intensity_hint):
    """Combine measured relative height with the book's stated intensity."""
    if rel >= 0.55:
        measured = "strong"
    elif rel >= 0.25:
        measured = "medium"
    else:
        measured = "weak"
    stated = (intensity_hint or "").strip().lower()
    order = {"vw": 0, "w": 1, "m-w": 2, "m": 3, "m-s": 4, "s": 5, "vs": 6, "vvs": 7}
    best = max((order[k] for k in order if stated.startswith(k)), default=-1)
    if best >= 5 and measured == "weak":
        return "weak (expected strong)"
    if best <= 1 and measured == "strong":
        return "strong (expected weak)"
    return measured


def _rule_matches(rule, peaks, tol=8.0):
    """Does the spectrum satisfy a structured diagnostic rule?

    Returns (matched, matched_bands); matched_bands is a list of peak lists,
    one per required window.

    Rule forms:
      "bands"    - every window must contain a peak
      "support"  - a confirming band; when "strong_band" is present, "support"
                    is optional (the book calls it a tie-breaker)
      "exclude"  - no peak may fall in these windows
      "tolerance" - per-rule override of the matching tolerance
      "count"    - at least N peaks must fall inside the single window
      "min_relative" - every required band must be at least this strong
      "max_relative" - the band must be no stronger than this
      "strong_fraction" - fraction of the window's peaks that must be strong
    """
    tol = rule.get("tolerance", tol)
    matched_bands = []

    if "strong_band" in rule:
        # the strongest band must fall in the primary window
        best = None
        for window in rule["strong_band"]:
            hits = _band_matches(peaks, window[0], window[1], tol=tol)
            if hits:
                h = max(hits, key=lambda p: p["relative"])
                if best is None or h["relative"] > best["relative"]:
                    best = h
        if best is None:
            return False, []
        matched_bands.append([best])
        for window in rule.get("support", []):
            hits = _band_matches(peaks, window[0], window[1], tol=tol)
            if hits:
                matched_bands.append(hits)
        return True, matched_bands

    if "count" in rule:
        # N distinct bands must fall inside the one window
        window = rule["bands"][0]
        lo, hi = window
        if lo > hi:
            lo, hi = hi, lo
        hits = _band_matches(peaks, lo, hi, tol=tol)
        if len(hits) < rule["count"]:
            return False, []
        matched_bands.append(hits)
    elif "strong_fraction" in rule:
        # most of the window's peaks must be strong (a whole region of strong
        # absorption, e.g. the C-F bands of Ning Ex. 5.3)
        window = rule["bands"][0]
        lo, hi = window
        if lo > hi:
            lo, hi = hi, lo
        hits = _band_matches(peaks, lo, hi, tol=tol)
        if not hits:
            return False, []
        strong = [b for b in hits if b["relative"] >= rule.get("min_relative", 0.6)]
        if len(strong) / float(len(hits)) < rule["strong_fraction"]:
            return False, []
        matched_bands.append(hits)
    elif "max_relative" in rule:
        # the band must exist AND be no stronger than the limit
        window = rule["bands"][0]
        lo, hi = window
        if lo > hi:
            lo, hi = hi, lo
        hits = [b for b in _band_matches(peaks, lo, hi, tol=tol)
                if b["relative"] <= rule["max_relative"]]
        if not hits:
            return False, []
        matched_bands.append(hits)
    else:
        for window in rule.get("bands", []):
            hits = _band_matches(peaks, window[0], window[1], tol=tol)
            if not hits:
                return False, []
            matched_bands.append(hits)

    for window in rule.get("bands", []):
        hits = _band_matches(peaks, window[0], window[1], tol=tol)
        if not hits:
            return False, []
        matched_bands.append(hits)
    # "support" is optional ONLY when the rule says so; otherwise it is the
    # deciding second band the book pairs with the primary one.
    for window in rule.get("support", []):
        hits = _band_matches(peaks, window[0], window[1], tol=tol)
        if not hits:
            if rule.get("support_optional"):
                continue
            return False, []
        matched_bands.append(hits)
    # exclusion windows: if any band falls in one, the rule does not apply
    for window in rule.get("exclude", []):
        if _band_matches(peaks, window[0], window[1], tol=tol):
            return False, []
    if rule.get("min_relative"):
        # every required band must be a real band, not a shoulder
        floor = rule["min_relative"]
        for group in matched_bands:
            if not any(b["relative"] >= floor for b in group):
                return False, []
    if rule.get("exclude_carbonate"):
        # a carbonate anion has no C=O, so a "carbonyl" band in a carbonate
        # spectrum is not a carboxylic acid
        from . import minerals as mineral_mod
        if mineral_mod.family_of_peaks(peaks) == "carbonate":
            return False, []
    if rule.get("dominant"):
        # the matched band must be the strongest band in its own window
        for group in matched_bands:
            best = max(group, key=lambda b: b["relative"])
            window = rule["bands"][matched_bands.index(group)]
            lo, hi = window
            if lo > hi:
                lo, hi = hi, lo
            in_window = _band_matches(peaks, lo, hi, tol=tol)
            if in_window and max(in_window, key=lambda b: b["relative"])["relative"] > best["relative"]:
                return False, []
    if rule.get("single_nh"):
        # exactly one N-H stretch in the 3200-3500 region
        if len(_band_matches(peaks, 3200, 3500, tol=tol)) != 1:
            return False, []
    if rule.get("require_c_c"):
        # an olefin out-of-plane band is only reported when the C=C stretch
        # itself is also present: the 880 cm^-1 carbonate nu4 band and the
        # C-Cl stretch sit in the same region as the vinylidene wag.
        if not _band_matches(peaks, 1630, 1680, tol=tol):
            return False, []
    if rule.get("no_carbonyl"):
        # the band is explained as a carbonyl, not as an alkene
        for cat, blk in kb.DIAG.items():
            if cat not in ("carbonyl_type", "carbonyl_below_1700"):
                continue
            for r2 in blk["rules"]:
                if _rule_matches(r2, peaks, tol=tol)[0]:
                    return False, []
    if rule.get("no_overtone"):
        # the band is the harmonic of a strong olefin out-of-plane bend, so it
        # is an OVERTONE and not a carbonyl (Ch. 3 III.B)
        for base in (910, 890):
            if not _has(peaks, base - 12, base + 12):
                continue
            if _has(peaks, 2 * base - 45, 2 * base + 45):
                return False, []
    if rule.get("no_olefin_oop"):
        # no olefin out-of-plane C-H bend: if one is present, the band in the
        # 1630-1680 window is the C=C stretch, not a carbonyl.
        for lo, hi in ((885, 895), (905, 915), (960, 970), (985, 995)):
            if _band_matches(peaks, lo, hi, tol=tol):
                return False, []
    return True, matched_bands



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


def _all_present(windows, wavenumbers):
    """Is every window covered by one of the observed wavenumbers?"""
    for lo, hi in windows:
        if not any(lo <= w <= hi for w in wavenumbers):
            return False
    return True


def _is_broad(hit, group):
    """Is this candidate only a POSSIBLE match?

    A group whose range is WIDE cannot be identified from one band. Mayo Ch. 9
    says it of the halogens: "finding a band at the expected frequency is not
    adequate evidence for the presence of the group". A 950 cm^-1 sweep such as
    the O-H (3450-2500) or the C-F (1400-1000) tells you where to LOOK, not
    what the group is - so it is never a reliable match, however central the
    band happens to sit.

    A narrow, well defined range (the C=C at 1660-1630, the amide I at
    1650-1640, the =CH2 wag at 911 +/- 5) IS a group frequency and can be a
    reliable match.

    A group the book calls unreliable is always only "possible".
    """
    if group["id"] in UNRELIABLE:
        return True
    r = hit["range"]
    lo, hi = r["lo"], r["hi"]
    if lo > hi:
        lo, hi = hi, lo
    tol = r.get("tolerance", 0)
    width = (hi - lo) + 2 * tol
    # a wide range is a REGION, never a reliable group frequency
    return width > 120



# -------------------------------------------------------------- assignments
def assign_bands(peaks, raman_peaks=None, tol=6.0, spectrum="ir"):
    """Assign each observed band to candidate groups.

    `spectrum` says which spectrum is being read, "ir" or "raman". It decides
    between groups that share a region: the book's Table 12.1 says a C#N is
    strong in BOTH effects while a disubstituted C#C is very weak in the IR
    but strong in the Raman.
    """
    assignments = []
    all_wns = [p["wavenumber"] for p in peaks]
    for p in peaks:
        hits = kb.lookup(p["wavenumber"], spectrum=spectrum,
                         wavenumbers=all_wns)
        entry = {
            "wavenumber": p["wavenumber"],
            "relative": p["relative"],
            "candidates": [],
            "structure_notes": [],
        }
        for h in hits:
            g = h["group"]
            r = h["range"]
            cand = {
                "group_id": g["id"],
                "name": g["name"],
                "category": g.get("category", ""),
                "range": "%d-%d" % (r["lo"], r["hi"]),
                "tolerance": r.get("tolerance", 0),
                "stated_intensity": r.get("intensity", ""),
                "note": r.get("note", ""),
                "source": g.get("source", ""),
                "measured": _strength_label(p["relative"], r.get("intensity")),
                "specificity": h["specificity"],
                "broad": _is_broad(h, g),
            }
            # a group that needs a second band (or bands) cannot be
            # established on one band alone
            if r.get("requires"):
                if not _all_present(r["requires"], all_wns):
                    cand["broad"] = True
                    cand["needs_also"] = r["requires"]
            if g["id"] in UNRELIABLE:
                cand["caution"] = UNRELIABLE[g["id"]]
                cand["unreliable"] = True
            if g.get("rules"):
                cand["rules"] = g["rules"]
            # Raman evidence: Table 12.1 says a group weak in the IR but
            # strong in the Raman is exactly the one you need the Raman
            # spectrum to see. Mark it so the two can be told apart.
            complement = kb.KB["ir_raman_complementarity"]
            raman_strong = [x.lower() for x in complement["weak_ir_strong_raman"]]
            name_l = g["name"].lower()
            cand["raman_strong"] = any(
                name_l.startswith(x.split(" ")[0].lower()) and
                (x.split(" ")[0].lower() in name_l)
                for x in raman_strong)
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

        # mineral anion and metal-oxygen bands live in the fingerprint region.
        # In an organic spectrum they are only "possible": their narrow
        # windows would otherwise outrank the organic groups.
        for m in _mineral_hits(p["wavenumber"]):
            cand = {
                "group_id": m["id"],
                "name": m["name"],
                "category": "mineral",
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


def _attach_notes(assignments, peaks, tol=8.0):
    """Attach the structural conclusions that this band participates in."""
    for block in kb.DIAG.values():
        for rule in block["rules"]:
            ok, matched = _rule_matches(rule, peaks, tol=tol)
            if not ok:
                continue
            wns = sorted({b["wavenumber"] for group in matched for b in group})
            note = {"then": rule["then"], "bands": wns}
            for a in assignments:
                if any(abs(a["wavenumber"] - w) < tol + 2 for w in wns):
                    a["structure_notes"].append(note)
    return assignments


# ---------------------------------------------------------- structural logic
def infer_structure(peaks, assignments=None, tol=8.0):
    """Structural conclusions following the book's diagnostic logic."""
    findings = []
    seen = set()

    def add(topic, conclusion, confidence):
        key = (topic, conclusion)
        if key in seen:
            return
        seen.add(key)
        findings.append({"topic": topic, "conclusion": conclusion,
                         "confidence": confidence})

    # ---- rules stated as structured band requirements ----
    # The aromatic set is handled separately below (it yields ONE pattern), so
    # skip it here.
    # A confirmed amide suppresses the nitro and carboxylate readings: the
    # book says a 1550 band is shared by three groups and that "there is no
    # chance of confusing the secondary amide with either carboxylate or nitro
    # groups" because each has a second characteristic band (Ch. 8 I.D.2b).
    amide_confirmed = any(
        "amide" in r.get("then", "").lower()
        for cat, blk in kb.DIAG.items()
        for r in blk["rules"]
        if _rule_matches(r, peaks, tol=tol)[0]
        and cat in ("carbonyl_type",)
    )
    for category, block in kb.DIAG.items():
        if category == "aromatic_substitution":
            continue
        if amide_confirmed and category in ("nitrogen_oxygen", "carboxylate_nitro"):
            continue
        for rule in block["rules"]:
            ok, matched = _rule_matches(rule, peaks, tol=tol)
            if not ok:
                continue
            wns = sorted({b["wavenumber"] for group in matched for b in group})
            conclusion = rule["then"]
            if len(wns) > 1:
                conclusion += "  (bands at %s cm^-1)" % ", ".join(
                    str(int(w)) for w in wns)
            add(category.replace("_", " "), conclusion,
                "high" if len(wns) > 1 else "medium")

    # ---- the aromatic decision procedure yields ONE pattern, not several ----
    # (Ch. 5 p.125: the position of the strong all-in-phase out-of-plane bend
    # fixes the substitution pattern; the 690 cm^-1 band is the tie-breaker.)
    arom_best = None
    for rule in kb.DIAG["aromatic_substitution"]["rules"]:
        ok, matched = _rule_matches(rule, peaks, tol=tol)
        if not ok:
            continue
        primary = matched[0][0]
        score = (primary["relative"], len(matched))
        if arom_best is None or score > arom_best[0]:
            arom_best = (score, rule, matched)
    if arom_best is not None:
        rule = arom_best[1]
        matched = arom_best[2]
        wns = sorted({b["wavenumber"] for group in matched for b in group})
        conclusion = rule["then"]
        if len(wns) > 1:
            conclusion += "  (bands at %s cm^-1)" % ", ".join(
                str(int(w)) for w in wns)
        add("aromatic substitution", conclusion, "high")

    # ---- the 3000 cm^-1 divide (Ch. 2, Ch. 3 I.A) ----
    above = [p["wavenumber"] for p in _band_matches(peaks, 3001, 3100)]
    below = [p["wavenumber"] for p in _band_matches(peaks, 2800, 2999)]
    if above and below:
        add("hybridisation",
            "Bands above 3000 (%s cm^-1) and below 3000 (%s cm^-1) show both sp2/sp and "
            "sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A)."
            % (", ".join(str(int(b)) for b in above),
               ", ".join(str(int(b)) for b in below)),
            "high")

    # ---- the vinyl / vinylidene overtone confirmation (Ch. 3 III.B) ----
    for base, label, overtone in ((910, "=CH2 wag of a vinyl", 1820),
                                   (890, "=CH2 wag of a vinylidene", 1780)):
        if _has(peaks, base - 8, base + 8):
            over = _band_matches(peaks, overtone - 25, overtone + 25)
            if over:
                add("overtone check",
                    "The band near %d cm^-1 confirms the %s at %d cm^-1 (2 x %d = %d); the "
                    "overtone appears at or slightly above the calculated value, which the book "
                    "calls negative anharmonicity and uses as confirmation (Ch. 3 III.B)."
                    % (int(over[0]["wavenumber"]), label, base, base, overtone),
                    "high")

    # ---- a lone band above 1800: acid halide or anhydride? ----
    # An anhydride's high carbonyl band sits at 1810-1855 (a cyclic anhydride
    # higher still, e.g. maleic at 1846), so a band there with a C-O band in
    # the anhydride range is an anhydride, not an acid halide.
    if _has(peaks, 1800, 1860) and not _has(peaks, 1770, 1835):
        if _has(peaks, 1000, 1150):
            add("carbonyl",
                "A C=O band at 1810-1855 cm^-1 with a C-O band near 1050-1100: an "
                "anhydride, whose two carbonyls are coupled into a doublet "
                "(Ch. 7 III.D).", "medium")
        else:
            add("carbonyl",
                "A single C=O above 1800 cm^-1 with no partner band: an acid halide "
                "(Table 7.7). Check that it is not the overtone of a strong "
                "out-of-plane band near 900 (2 x 910 = 1820).", "low")

    # ---- methyl on a heteroatom (Table 2.4) ----
    # The CH3 umbrella deformation is the reference band; other C-H bends in
    # the same region must not be read as evidence of a heteroatom.
    for p in _band_matches(peaks, 1355, 1400, tol=10):
        hits = kb.methyl_heteroatom(p["wavenumber"], tol=10)
        if hits:
            els = ", ".join("%s (CH3-X near %d)" % (e, v) for e, v in hits)
            add("methyl position",
                "The CH3 symmetric (umbrella) deformation at %d cm^-1 is consistent with a "
                "methyl on %s (Table 2.4)." % (int(p["wavenumber"]), els),
                "medium")

    # ---- the book's signature secondary-amide contour (Ch. 8 I.D.2c) ----
    if _has(peaks, 1640, 1660) and _has(peaks, 1530, 1570):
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
    try:
        from . import minerals as mineral_mod
        # Organic vs inorganic. The reliable discriminator is the CH bending
        # PAIR: an organic compound shows the methyl umbrella deformation near
        # 1375 together with the CH2/CH3 deformation near 1460. Only 4 % of the
        # 965 reference mineral spectra have that pair, while every organic
        # compound does - it is what the C-H stretches at 2800-3000 come
        # from. So its presence means the sample is organic and the mineral
        # families do not apply.
        wns = [p["wavenumber"] for p in peaks]
        # the CH bending pair: the methyl umbrella near 1375 and the CH2/CH3
        # deformation near 1450-1465. Both windows are tried wide and narrow,
        # because a CH2 band can sit at 1445 or 1470.
        has_ch_pair = (
            (any(1370 <= w <= 1390 for w in wns) and
             any(1445 <= w <= 1475 for w in wns)) or
            (any(1360 <= w <= 1400 for w in wns) and
             any(1435 <= w <= 1480 for w in wns))
        )
        has_c_h_stretch = sum(1 for p in peaks
                              if 2800 <= p["wavenumber"] <= 3000
                              and p["relative"] >= 0.35) >= 2
        # an S-H stretch at 2565 is a characteristic organic band (a thiol or
        # thiophenol), so its presence also means the sample is not a mineral
        has_s_h = any(2540 <= w <= 2590 for w in wns)
        if has_ch_pair or has_c_h_stretch or has_s_h:
            fam_hits = []
        else:
            fam_hits = mineral_mod.identify(peaks)
    except Exception:
        fam_hits = []
    for f in fam_hits[:1]:
        if f["pattern_margin"] < MIN_MINERAL_PATTERN:
            continue
        bands = ", ".join(str(int(h["wn"])) for h in f["hits"][:6])
        add("mineral family",
            "The band set at %s cm^-1 matches the %s signature (log-likelihood %+.2f, "
            "%d of the family's characteristic bands present). A mineral anion is "
            "identified by a SET of fingerprint-region bands, never by a single "
            "band: the carbonate nu3 near 1410 cm^-1, for instance, occurs in 42 %% "
            "of carbonates but 60 %% of all other minerals "
            "(Chukanov et al., 'IR Spectra of Minerals and Related Compounds')."
            % (bands, f["name"], f["llr"], f["n_hits"]),
            "medium" if f["combined"] < 0.8 else "high")

    # ---- the 1550 cm^-1 three-way discrimination (Ch. 8 I.D.2b) ----
    # Only worth stating when the partner band is actually near 1350-1360
    # and the amide reading has not already settled the question.
    if _has(peaks, 1530, 1570) and _has(peaks, 1330, 1380) and not amide_confirmed:
        add("1550 cm^-1 discrimination",
            "A band near 1550 with a second band near 1360 is a carboxylate ion; with a "
            "second band near 1350 it is a nitro group; the secondary amide needs Amide I "
            "near 1650 (Ch. 8 I.D.2b).", "medium")

    # ---- alkene substitution class, with the book's intensity rule ----
    # A C=C conclusion requires that the 1630-1680 band is NOT better explained
    # as a carbonyl. Ning Ex. 5.1 reads a 1649 band as an amide carbonyl, and
    # Mayo Ch. 8 puts the amide C=O at 1650, so any established carbonyl in
    # this window suppresses the olefin reading.
    carbonyl_windows = [(1690, 1700), (1650, 1665), (1640, 1660),
                        (1755, 1735), (1725, 1700), (1700, 1675)]
    carbonyl_established = any(
        _rule_matches(r, peaks, tol=tol)[0]
        for cat, blk in kb.DIAG.items()
        if cat in ("carbonyl_type", "carbonyl_below_1700")
        for r in blk["rules"]
    )
    olefin_bands = []
    for p in _band_matches(peaks, 1630, 1680):
        if carbonyl_established and any(lo <= p["wavenumber"] <= hi
                                        for lo, hi in carbonyl_windows):
            continue
        olefin_bands.append(p)
    strong_olefin = [p for p in olefin_bands if p["relative"] >= 0.25]
    weak_olefin = [p for p in olefin_bands if p["relative"] < 0.25]
    if strong_olefin:
        add("alkene",
            "C=C present; the medium-to-strong band at %s cm^-1 points to a vinyl, cis or "
            "vinylidene olefin (Ch. 3 II.A)."
            % ", ".join(str(int(b["wavenumber"])) for b in strong_olefin), "high")
    elif weak_olefin:
        add("alkene",
            "C=C present; the weak band at %s cm^-1 points to a trans, trisubstituted or "
            "tetrasubstituted olefin (Ch. 3 II.A)."
            % ", ".join(str(int(b["wavenumber"])) for b in weak_olefin), "medium")

    return findings


def measure_shape(x, y, wavenumber, window=12.0):
    """Measure the shape of a band, as Ning Ch. 5.5.1.1 requires.

    Returns a dict with:
      "width"    - full width at half maximum, in cm^-1
      "asymmetry" - (left width - right width) / total width
      "shape"    - "sharp", "blunt" or "broad"

    Ning's rule: an alkyne gives a sharp band near 3300, a hydroxyl a blunt
    band, and a primary amine a blunt and branched (saddle-shaped) band.
    """
    x = np.asarray(x, float)
    y = np.asarray(y, float)
    if len(x) < 10:
        return {"width": None, "asymmetry": None, "shape": "unknown"}

    # work on the peaks-up scale
    idx = int(np.argmin(np.abs(x - wavenumber)))
    lo = max(0, idx - int(window * 4))
    hi = min(len(x), idx + int(window * 4))
    seg_x, seg_y = x[lo:hi], y[lo:hi]
    if len(seg_x) < 5:
        return {"width": None, "asymmetry": None, "shape": "unknown"}

    base = np.percentile(seg_y, 10)
    peak = float(np.max(seg_y))
    if peak - base <= 0:
        return {"width": None, "asymmetry": None, "shape": "unknown"}
    half = base + 0.5 * (peak - base)

    above = seg_y >= half
    if not above.any():
        return {"width": None, "asymmetry": None, "shape": "unknown"}
    # the x axis is usually descending, so take the min/max explicitly
    edges = seg_x[above]
    left = float(edges.min())
    right = float(edges.max())
    width = right - left
    centre = float(x[idx])
    left_w = centre - left
    right_w = right - centre
    asym = (left_w - right_w) / width if width else 0.0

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
    for region in kb.KB.get("regions", {}).get("list", []):
        lo, hi = region["lo"], region["hi"]
        if lo > hi:
            lo, hi = hi, lo          # the book writes these high-to-low
        in_region = [p for p in peaks if lo <= p["wavenumber"] <= hi]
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


def analyze(x, y, raman_x=None, raman_y=None, tol=6.0, prominence=None,
            spectrum="ir"):
    """Full analysis of a spectrum (optionally with a Raman spectrum).

    `spectrum` is "ir" or "raman": it says which spectrum is being read, which
    decides the C#C / C#N reading (see assign_bands).
    """
    from .peakfind import detect_orientation

    orientation = detect_orientation(y)
    peaks = find_peaks(x, y, orientation=orientation, prominence=prominence)
    raman_peaks = None
    if raman_x is not None:
        raman_orientation = detect_orientation(raman_y)
        raman_peaks = find_peaks(raman_x, raman_y, orientation=raman_orientation,
                                 prominence=prominence)
    assignments = assign_bands(peaks, raman_peaks, tol=tol, spectrum=spectrum)
    assignments = _attach_notes(assignments, peaks)
    findings = infer_structure(peaks, assignments)

    # Ning Ch. 5.5.1.1: frequency, intensity AND band shape must all agree.
    for a in assignments:
        a["shape"] = measure_shape(x, y, a["wavenumber"])

    # Ning Ch. 5.5.2: walk the spectrum from the high wavenumber edge down,
    # region by region.
    walkthrough = region_walkthrough(peaks, assignments)

    # Raman cross-check using the book's IR/Raman complementarity table.
    raman_notes = []
    if raman_peaks:
        raman_wns = [p["wavenumber"] for p in raman_peaks]
        hits = [w for w in raman_wns if abs(w - 1647) < 30]
        if hits:
            raman_notes.append(
                "Raman band near %d cm^-1 supports a C=C group that may be weak or "
                "symmetry-forbidden in the IR (Table 12.1)" % int(hits[0]))
        hits = [w for w in raman_wns if 2100 < w < 2260]
        if hits:
            raman_notes.append(
                "Raman band near %d cm^-1 supports a C#C or C#N group, which is weak in the "
                "IR but always strong in the Raman (Table 12.1)" % int(hits[0]))
        hits = [w for w in raman_wns if 2550 < w < 2620]
        if hits:
            raman_notes.append(
                "Raman band near %d cm^-1 supports an S-H group, which may not be seen in the "
                "IR at all (Table 12.1)" % int(hits[0]))

    return {
        "n_peaks": len(peaks),
        "peaks": peaks,
        "assignments": assignments,
        "findings": findings,
        "walkthrough": walkthrough,
        "raman_peaks": raman_peaks,
        "raman_notes": raman_notes,
        "orientation": orientation,
    }
