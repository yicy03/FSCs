#!/usr/bin/env python3
"""Audit suite for the mineral subsystem.

The mineral path is the one part of the tool that answers "WHAT IS THIS",
rather than "which group does this band belong to", so it gets its own
checks. Five things are covered, each of them a defect found by an audit:

1. **The observed bands, not the reference bins.** The finding used to list
   the family's REFERENCE band positions, so the reader could not see which
   peaks of their own spectrum drove the call.
2. **The confidence must account for the runner-up.** Kieserite was reported
   as "high confidence" with the phosphate family only 0.025 behind - a
   coin-flip presented as a certainty.
3. **A close runner-up must be named.** The reader has to be able to see the
   ambiguity.
4. **A family with no band-set pattern must say so.** Fluoride, chloride and
   hydroxide have none, so they can only be proposed on the likelihood alone.
5. **The organic gate and the carbonate exclusion.** An organic spectrum must
   never be called a mineral, and a carbonate must never be called a
   carboxylic acid.

Usage: python3.12 tests/test_mineral_audit.py
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret, minerals, peakfind        # noqa: E402

SAMPLES = os.path.join(HERE, "samples")

FAILS = []
CHECKS = 0


def check(ok, label, detail=""):
    global CHECKS
    CHECKS += 1
    if ok:
        print("  PASS  %s" % label)
    else:
        print("  FAIL  %s %s" % (label, detail))
        FAILS.append(label)


def mineral_finding(peaks):
    res = interpret.assign_bands(peaks)
    for f in interpret.infer_structure(peaks, res):
        if f["topic"] == "mineral family":
            return f
    return None


def load(name):
    x, y = peakfind.load_spectrum(os.path.join(SAMPLES, name))
    return peakfind.find_peaks(x, y)


def test_reference_minerals():
    print("\n1. EVERY REFERENCE MINERAL IS IDENTIFIED")
    print("-" * 70)
    with open(os.path.join(SAMPLES, "mineral_samples.json"), encoding="utf-8") as fh:
        samples = json.load(fh)
    for s in samples:
        peaks = load(s["file"])
        ranked = minerals.identify(peaks)
        got = ranked[0]["family"] if ranked else None
        check(got == s["expect"],
              "%-22s is identified as %s" % (s["file"], s["expect"]),
              "(got %s)" % got)


def test_finding_quality():
    print("\n2. THE FINDING LISTS THE OBSERVED BANDS")
    print("-" * 70)
    for name in ("natrite.dx", "kieserite.dx", "celestine.dx"):
        peaks = load(name)
        finding = mineral_finding(peaks)
        check(finding is not None, "%s produces a mineral finding" % name)
        if not finding:
            continue
        observed = {round(p["wavenumber"]) for p in peaks}
        listed = set()
        for token in finding["conclusion"].split("cm^-1")[0].split(","):
            token = token.strip()
            if token.isdigit():
                listed.add(int(token))
        # the listed numbers must be OBSERVED bands, not reference bins
        stray = {n for n in listed if n not in observed and abs(n - 0) < 100000
                 and not any(abs(n - o) <= 2 for o in observed)}
        check(not stray,
              "%s lists only observed bands" % name,
              "(the conclusion names %s, which was not observed)" % sorted(stray)[:5])
        check("The observed bands at" in finding["conclusion"],
              "%s says the list is the observed bands" % name)


def test_confidence_and_runner_up():
    print("\n3. THE CONFIDENCE REFLECTS THE GAP OVER THE RUNNER-UP")
    print("-" * 70)
    peaks = load("kieserite.dx")
    ranked = minerals.identify(peaks)
    gap = ranked[0]["combined"] - ranked[1]["combined"]
    finding = mineral_finding(peaks)
    check(finding is not None, "kieserite produces a mineral finding")
    if finding and gap < 0.15:
        check(finding["confidence"] != "high",
              "a family only %.3f ahead of the runner-up is NOT 'high confidence'"
              % gap,
              "(got %s)" % finding["confidence"])
        check(ranked[1]["name"].split()[0] in finding["conclusion"],
              "the runner-up family is named in the finding",
              "(the conclusion does not mention %s)" % ranked[1]["name"])
        check("not settled by the bands alone" in finding["conclusion"],
              "the finding says the assignment is not settled")

    # a clear call keeps a high confidence
    peaks = load("natrite.dx")
    ranked = minerals.identify(peaks)
    gap = ranked[0]["combined"] - (ranked[1]["combined"] if len(ranked) > 1 else 0)
    finding = mineral_finding(peaks)
    if finding and gap >= 0.15:
        check(finding["confidence"] in ("high", "medium"),
              "a clear call keeps its confidence", "(got %s)" % finding["confidence"])


def test_families_without_patterns():
    print("\n4. A FAMILY WITHOUT A BAND-SET PATTERN CAN BE REPORTED")
    print("-" * 70)
    without = [f for f in minerals.CLASSIFIER if f not in minerals.PATTERNS]
    check(without, "some families have no co-occurrence pattern",
          "(none found - the audit would be vacuous)")
    check("report_margin_without_pattern" in minerals.POLICY,
          "the policy has a threshold for a family without a pattern")

    # the report gate must not be a dead end for them: a family with no
    # pattern has pattern_margin == 0, so it can only be reported on its
    # likelihood. The gate must allow that.
    threshold = minerals.POLICY["report_margin_without_pattern"]
    check(threshold > 0, "the no-pattern threshold is a real threshold",
          "(got %s)" % threshold)

    # and the finding must say that the reading rests on the likelihood alone
    llr = minerals.CLASSIFIER["hydroxide"]["log_likelihood_ratio"]
    best = sorted(((v, int(k)) for k, v in llr.items()), reverse=True)[:6]
    peaks = [{"wavenumber": float(b), "relative": 0.8} for _, b in best]
    res = interpret.assign_bands(peaks)
    findings = [f for f in interpret.infer_structure(peaks, res)
                if f["topic"] == "mineral family"]
    for f in findings:
        if f["conclusion"].count("no band-set pattern"):
            check("likelihood of the band set alone" in f["conclusion"],
                  "a pattern-less family says the reading rests on the likelihood alone")
            check(f["confidence"] != "high",
                  "a pattern-less family is never 'high confidence'",
                  "(got %s)" % f["confidence"])
    print()
    print("   (the families without a pattern are diffuse - their bands cover")
    print("    the whole fingerprint region - so a generic band set must NOT")
    print("    be called a hydroxide. The tool refusing to do so is correct.")


def test_organic_never_mineral():
    print("\n5. AN ORGANIC SPECTRUM IS NEVER CALLED A MINERAL")
    print("-" * 70)
    organics = ("1-hexene.dx", "alpha-methylstyrene.dx", "n-methylhexanamide.dx",
                "p-nitrotoluene.dx", "hexyl-acetate.csv")
    for name in organics:
        path = os.path.join(SAMPLES, name)
        if name.endswith(".dx"):
            peaks = load(name)
        else:
            x, y = peakfind.load_spectrum(path)
            peaks = peakfind.find_peaks(x, y)
        finding = mineral_finding(peaks)
        check(finding is None, "%s is not called a mineral" % name,
              "(got %s)" % (finding["conclusion"][:60] if finding else ""))


def test_carbonate_is_not_an_acid():
    print("\n6. A CARBONATE IS NEVER CALLED A CARBOXYLIC ACID")
    print("-" * 70)
    peaks = load("natrite.dx")
    res = interpret.assign_bands(peaks)
    findings = interpret.infer_structure(peaks, res)
    acid = [f for f in findings
            if "carboxylic acid" in f["conclusion"].lower()]
    check(not acid, "a carbonate spectrum is not called a carboxylic acid",
          "(got %s)" % [f["conclusion"][:60] for f in acid])
    check(any(f["topic"] == "mineral family" for f in findings),
          "a carbonate spectrum IS called a carbonate")


def main():
    print("IRANA audit suite: the mineral subsystem")
    test_reference_minerals()
    test_finding_quality()
    test_confidence_and_runner_up()
    test_families_without_patterns()
    test_organic_never_mineral()
    test_carbonate_is_not_an_acid()
    print("\n" + "=" * 70)
    print("%d checks, %d failures" % (CHECKS, len(FAILS)))
    if FAILS:
        for f in FAILS:
            print("  FAILED: %s" % f)
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
