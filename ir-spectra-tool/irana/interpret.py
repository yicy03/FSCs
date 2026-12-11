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


def _rule_matches(rule, peaks, tol=8.0, carbonyl=(), overtones=()):
    """Return distinct witnesses for each required band, plus optional support."""
    tol = rule.get("tolerance", tol)
    if any(_band_matches(peaks, *window, tol) for window in rule.get("exclude", [])):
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
        hits = {p["wavenumber"]: p for window in alternatives for p in _band_matches(peaks, *window, tol)}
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
    chosen = kb.distinct_matches(options[:len(windows)])
    if chosen is None:
        return False, []
    matched = [[opts[wn]] for opts, wn in zip(options, chosen)]
    if "count" in rule or "strong_fraction" in rule:
        matched[0] = list(options[0].values())
        if len(matched[0]) < rule.get("count", 1):
            return False, []
    for opts in options[len(windows):]:
        extra = next((wn for wn in opts if wn not in chosen), None)
        if extra is not None:
            matched.append([opts[extra]])
            chosen.append(extra)
    if rule.get("weaker_first") and matched[0][0]["relative"] >= matched[1][0]["relative"]:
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
        all_present = True
        for w in signature.get("bands", []):
            if not _band_matches(peaks, w[0], w[1], tol):
                all_present = False
                break
        if all_present:
            return False, []
    return True, matched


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


def assign_bands(peaks, raman_peaks=None, tol=6.0, spectrum="ir", opts=None):
    """Assign each observed band to candidate groups.

    `spectrum` says which spectrum is being read, "ir" or "raman". It decides
    between groups that share a region: the book's Table 12.1 says a C#N is
    strong in BOTH effects while a disubstituted C#C is very weak in the IR
    but strong in the Raman.

    `opts` may carry {"organometallic": True} to include the Nakamoto
    organometallic library; it is off by default.
    """
    opts = opts or {}
    assignments = []
    all_wns = [p["wavenumber"] for p in peaks]
    for p in peaks:
        hits = kb.lookup(p["wavenumber"], spectrum=spectrum,
                         wavenumbers=all_wns, opts=opts)
        entry = {
            "wavenumber": p["wavenumber"],
            "relative": p["relative"],
            "candidates": [],
            "structure_notes": [],
        }
        demotions = _ir_demotions(p, tol) if spectrum == "ir" else {}
        for h in hits:
            g = h["group"]
            r = h["range"]
            stated = r.get(spectrum, r.get("intensity", ""))
            cand = {
                "group_id": g["id"],
                "name": g["name"],
                "category": g.get("category", ""),
                "range": "%d-%d" % (r["lo"], r["hi"]),
                "tolerance": r.get("tolerance", 0),
                "stated_intensity": stated,
                "note": r.get("note", ""),
                "source": r.get("source", g.get("source", "")),
                "measured": _strength_label(p["relative"], stated),
                "specificity": h["specificity"],
                "broad": h["broad"],
            }
            # a group that needs a second band (or bands) cannot be
            # established on one band alone
            if not h["supported"]:
                cand["needs_also"] = r["requires"]
            if r.get("tentative"):
                cand["caution"] = r["tentative"]
            if g["id"] in demotions:
                cand["broad"] = True
                cand["caution"] = demotions[g["id"]]
            if h["caution"]:
                cand["caution"] = h["caution"]
                cand["unreliable"] = True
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


def infer_structure(peaks, assignments=None, tol=8.0, spectrum="ir", opts=None):
    """Structural conclusions following the book's diagnostic logic."""
    opts = opts or {}
    findings = []
    seen = set()

    def add(topic, conclusion, confidence):
        key = (topic, conclusion)
        if key in seen:
            return
        seen.add(key)
        findings.append({"topic": topic, "conclusion": conclusion,
                         "confidence": confidence})

    def record(category, rule, matched):
        wns = sorted({band["wavenumber"] for group in matched for band in group})
        conclusion = rule["then"]
        if len(wns) > 1:
            conclusion += "  (bands at %s cm^-1)" % ", ".join(_wn_text(wn) for wn in wns)
        elif not conclusion.lower().startswith(("possible", "a weak band")):
            conclusion = "Possible interpretation: " + conclusion
        add(category.replace("_", " "), conclusion, "high" if len(wns) > 1 else "low")
        for assignment in assignments or []:
            if assignment["wavenumber"] in wns:
                assignment["structure_notes"].append({"then": conclusion, "bands": wns})

    for assignment in assignments or []:
        assignment["structure_notes"] = []
    positions = [p["wavenumber"] for p in peaks]
    overtones = {}
    for wn in positions:
        for hit in kb.lookup(wn, category="overtone", wavenumbers=positions, opts=opts):
            if hit["group"]["id"] == "oop_overtone" and hit["supported"]:
                overtones[wn] = hit["range"]
    carbonyl_peaks = [p for p in peaks if spectrum != "ir" or "carbonyl" not in _ir_demotions(p, tol)]
    carbonyl = set()
    contour = False
    amide_partners = set()
    carbonyl_categories = ("carbonyl_type", "carbonyl_below_1700")
    for category in carbonyl_categories:
        for rule in kb.DIAG.get(category, {}).get("rules", []):
            ok, matched = _rule_matches(rule, carbonyl_peaks, tol, overtones=overtones)
            if ok:
                for group in matched[:rule.get("carbonyl_bands", 1)]:
                    carbonyl.update(p["wavenumber"] for p in group)
                contour |= rule.get("contour", False)
                if rule.get("amide_pair"):
                    amide_partners.update(p["wavenumber"] for p in matched[1])
    aromatic = None
    for category, block in kb.DIAG.items():
        for rule in block["rules"]:
            available = peaks if category not in ("nitrogen_oxygen", "carboxylate_nitro", "amine_type") else [
                p for p in peaks if p["wavenumber"] not in amide_partners]
            if category in carbonyl_categories:
                available = carbonyl_peaks
            if rule.get("demote_ir") and spectrum != "ir":
                continue
            ok, matched = _rule_matches(rule, available, tol, carbonyl, overtones)
            if not ok:
                continue
            if category == "aromatic_substitution":
                if not (_has(peaks, 1570, 1610, tol) or _has(peaks, 1490, 1510, tol)):
                    continue
                score = (matched[0][0]["relative"], len(matched))
                if aromatic is None or score > aromatic[0]:
                    aromatic = (score, rule, matched)
            else:
                record(category, rule, matched)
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
    for p in _band_matches(peaks, 1355, 1400, tol=10):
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
    has_ch_pair = any(1360 <= wn <= 1400 for wn in positions) and any(1435 <= wn <= 1480 for wn in positions)
    has_ch_stretch = sum(2800 <= p["wavenumber"] <= 3000 and p["relative"] >= 0.35 for p in peaks) >= 2
    has_sh = any(2540 <= wn <= 2590 for wn in positions)
    fam_hits = [] if has_ch_pair or has_ch_stretch or has_sh else mineral_mod.identify(peaks)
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
    if _has(peaks, 1530, 1570) and _has(peaks, 1330, 1380) and not amide_partners:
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
        add("alkene",
            "Possible C=C stretch; the weak band at %s cm^-1 points to a trans, trisubstituted or "
            "tetrasubstituted olefin (Ch. 3 II.A)."
            % ", ".join(str(int(b["wavenumber"])) for b in weak_olefin), "medium")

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
    y = np.asarray(y, float)
    if len(x) < 10:
        return {"width": None, "asymmetry": None, "shape": "unknown"}

    if (orientation or detect_orientation(y)) == "transmittance":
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
    opts = opts or {}
    if spectrum == "ir":
        processed = prep.preprocess(x, y, opts)
        x, y = processed["x"], processed["y"]
        orientation = processed["orientation"]
        prep_notes = processed["notes"]
    else:
        orientation = detect_orientation(y)
        prep_notes = []

    peaks = find_peaks(x, y, orientation=orientation, prominence=prominence)
    raman_peaks = None
    if raman_x is not None:
        raman_orientation = detect_orientation(raman_y)
        raman_peaks = find_peaks(raman_x, raman_y, orientation=raman_orientation,
                                 prominence=prominence)
    assignments = assign_bands(peaks, raman_peaks, tol=tol, spectrum=spectrum,
                               opts=opts)

    # Ning Ch. 5.5.1.1: frequency, intensity AND band shape must all agree.
    # The shape is measured BEFORE the structural reasoning, because that
    # reasoning reads it (the 3300 cm^-1 discrimination).
    for a in assignments:
        a["shape"] = measure_shape(x, y, a["wavenumber"], orientation=orientation)

    findings = infer_structure(peaks, assignments, tol=tol, spectrum=spectrum,
                                opts=opts)

    # Ning Ch. 5.5.2: walk the spectrum from the high wavenumber edge down,
    # region by region.
    walkthrough = region_walkthrough(peaks, assignments)

    return {
        "n_peaks": len(peaks),
        "peaks": peaks,
        "assignments": assignments,
        "findings": findings,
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
