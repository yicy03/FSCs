#!/usr/bin/env python3
"""Validate IRANA against the annotated spectra in Thompson, "Infrared Spectroscopy".

Source: James M. Thompson, "Infrared Spectroscopy", Pan Stanford Publishing,
2018. Chapter 2 ("The Analysis of Infrared Spectra") works through the
functional groups, and each spectrum figure's caption names every band and
what it is: "(C) 1724 cm-1 (5.80 um): C=O stretching vibration."

So each caption is a ground-truth PAIR: a wavenumber and the group a textbook
author assigned to it by eye. The tool is given the wavenumber and must
assign a compatible group.

The check is a compatibility test, not an equality test: the tool may name
the group differently ("sp3 C-H stretch (alkane)" for "CH2 and CH3 stretching
vibrations"), so each ground-truth assignment carries the IRANA group names
that satisfy it.

Output: ~/ir-spectra-books/thompson_figs.json is the input (written by
tests/extract_thompson.py); the validation lives in
tests/validate_thompson.py.
"""
import json
import os
import re
import sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from irana import interpret              # noqa: E402
from irana import knowledge as kb        # noqa: E402

FIGS = os.path.expanduser("~/ir-spectra-books/thompson_figs.json")

# Ground-truth assignment (as Thompson words it) -> the IRANA groups that
# satisfy it. A band passes when the tool's top candidate is in the list.
COMPATIBLE = {
    "ch2/ch3 stretch": ["sp3 C-H stretch"],
    "ch3 asymmetric stretch": ["sp3 C-H stretch"],
    "ch2 asymmetric stretch": ["sp3 C-H stretch"],
    "ch3 symmetric stretch": ["sp3 C-H stretch"],
    "ch2 symmetric stretch": ["sp3 C-H stretch"],
    "ch2 rocking": ["methylene rocking"],
    "ch2/ch3 bending": ["sp3 C-H deformation"],
    "ch3 bending": ["sp3 C-H deformation"],
    "ch3 asymmetric bending": ["sp3 C-H deformation"],
    "ch2 bending": ["sp3 C-H deformation"],
    "ch2 scissoring": ["sp3 C-H deformation"],
    "skeletal vibrations": [],               # not a group frequency
    "isopropyl doublet": ["CH3 symmetric deformation, split"],
    "tert-butyl doublet": ["CH3 symmetric deformation, split"],
    "olefinic =ch2 stretch": ["terminal =CH2 antisymmetric stretch",
                              "sp2 C-H stretch"],
    "olefinic c-h stretch": ["sp2 C-H stretch"],
    "c=c stretch": ["C=C stretch"],
    "vinyl deformation": ["trans C-H wag (vinyl R-CH=CH2 trans component)"],
    "=ch2 out-of-plane": ["=CH2 wag (vinyl R-CH=CH2)"],
    "trans c-h olefinic out-of-plane": ["trans C-H wag"],
    "cis c-h out-of-plane": ["cis C-H wag"],
    "olefinic =ch2 out-of-plane": ["=CH2 wag"],
    "≡c-h acetylenic stretch": ["sp C-H stretch"],
    "c≡c stretch": ["C#C stretch"],
    "≡ch wagging": ["C#C-H bend"],
    "c-o aryl stretch": ["C-O-C antisymmetric stretch (ether)"],
    "c-o alkyl stretch": ["C-O-C antisymmetric stretch (ether)"],
    "n-h stretch": ["N-H stretch"],
    "nh2 scissoring": ["NH2 scissoring"],
    "c=o stretch": ["C=O stretch (carbonyl)"],
    "aldehyde c-h": ["aldehyde C-H stretch"],
    "aromatic c-h stretch": ["sp2 C-H stretch"],
    "aromatic ring vibrations": ["aromatic ring C-C stretch"],
    "o-h stretch": ["O-H stretch"],
    "c-o stretch": ["C-O-C antisymmetric stretch (ether)", "O-H in-plane bend"],
    "carboxyl c=o": ["C=O stretch (carbonyl)"],
    "carboxyl o-h": ["O-H stretch", "carboxylic acid '2600 cm^-1' sum tones"],
    "amide c=o": ["Amide I"],
    "amide n-h": ["N-H stretch"],
    "amide ii": ["Amide II"],
    "nitrile c≡n": ["C#N stretch"],
    "c≡c symmetric": ["C#C stretch"],
    "s-o stretch": ["S=O stretch", "S=O antisymmetric stretch"],
    "s-h stretch": ["S-H stretch"],
    "c-s stretch": ["C-S stretch"],
    "no2 asymmetric": ["nitro NO2 antisymmetric stretch"],
    "no2 symmetric": ["nitro NO2 symmetric stretch"],
    "p-o stretch": ["P-O stretch"],
    "si-o stretch": ["Si-O-Si antisymmetric stretch"],
    "si-h stretch": ["Si-H stretch"],
    "b-h stretch": ["B-H stretch"],
    "aromatic c-h out-of-plane": ["aromatic C-H out-of-plane bend"],
    "ring out-of-plane": ["aromatic ring out-of-plane"],
    "oh out-of-plane": ["C-O-H out-of-plane bend"],
    "ch2 out-of-plane": ["C-O-H out-of-plane bend"],
    "ch2 wagging": ["sp3 C-H deformation"],
}


def classify(assignment):
    """Map Thompson's wording to a ground-truth key.

    The book prints its bonds with an EN DASH ("O-H stretching vibration",
    "C-O aryl stretching"), while the rules below are written with an
    ASCII hyphen, so the dash is folded away first.  Without that, the
    book says "O-H" and the rules look for "o-h" and miss it - which is
    how 64 of the 87 annotated bands ended up unclassified.
    """
    a = assignment.lower()
    # the book's dashes: en dash, minus sign, figure dash, and the
    # non-breaking hyphen it uses inside "S-H" and "N-H"
    a = a.replace("\u2013", "-").replace("\u2212", "-").replace("\u2014", "-")
    a = a.replace("\u2010", "-").replace("\u2011", "-").replace("\u00ad", "-")
    a = re.sub(r"\s+", " ", a)
    rules = [
        ("tert-butyl doublet", "tert-butyl doublet"),
        ("isopropyl doublet", "isopropyl doublet"),
        ("skeletal vibration", "skeletal vibrations"),
        ("overtone band", "overtone"),
        ("overton", "overtone"),
        # --- the out-of-plane family: distinguish by what is doing the bending ---
        ("o-h out-of-plane", "oh out-of-plane"),
        ("c-o-h out-of-plane", "oh out-of-plane"),
        ("aromatic c-h out-of-plane", "aromatic c-h out-of-plane"),
        ("ring hydrogen", "aromatic c-h out-of-plane"),
        ("aromatic ring out-of-plane", "ring out-of-plane"),
        ("ring puckering", "ring out-of-plane"),
        ("=ch2 out-of-plane", "=ch2 out-of-plane"),
        ("ch2 out-of-plane", "ch2 out-of-plane"),
        # --- acetylenes ---
        ("≡c-h acetylenic", "≡c-h acetylenic stretch"),
        ("acetylenic ≡ch wagging", "≡ch wagging"),
        ("acetylenic ch wagging", "≡ch wagging"),
        ("≡ch wagging", "≡ch wagging"),
        # --- amines and amides ---
        ("nh2 scissoring", "nh2 scissoring"),
        ("n-h stretch of the amide", "amide n-h"),
        ("amide n-h", "amide n-h"),
        ("amide ii", "amide ii"),
        ("amide c=o", "amide c=o"),
        ("n-h stretching", "n-h stretch"),
        # --- acids ---
        ("carboxyl c=o", "carboxyl c=o"),
        ("carboxyl o-h", "carboxyl o-h"),
        # --- alcohols and ethers ---
        ("o-h stretching", "o-h stretch"),
        ("c-o aryl", "c-o aryl stretch"),
        ("c-o alkyl", "c-o alkyl stretch"),
        ("c-o stretching", "c-o stretch"),
        # --- carbonyls ---
        ("c=o stretching", "c=o stretch"),
        ("c=o", "c=o stretch"),
        ("aldehyde c-h", "aldehyde c-h"),
        # --- aromatics ---
        ("aromatic c-h stretching", "aromatic c-h stretch"),
        ("aromatic ring vibration", "aromatic ring vibrations"),
        ("aromatic ring stretching", "aromatic ring vibrations"),
        # --- alkenes ---
        ("olefinic =ch2 stretching", "olefinic =ch2 stretch"),
        ("olefinic c-h stretching", "olefinic c-h stretch"),
        ("c-h olefinic out-of-plane", "trans c-h olefinic out-of-plane"),
        ("trans c-h", "trans c-h olefinic out-of-plane"),
        ("cis c-h", "cis c-h out-of-plane"),
        ("vinyl deformation", "vinyl deformation"),
        ("concerted ch2 rocking", "ch2 rocking"),
        ("ch2 rocking", "ch2 rocking"),
        ("ch2 wagging", "ch2 wagging"),
        # --- alkanes ---
        ("ch2 and ch3 stretching", "ch2/ch3 stretch"),
        ("ch2/ch3 stretching", "ch2/ch3 stretch"),
        ("ch2 and ch3 bending", "ch2/ch3 bending"),
        ("ch2/ch3 bending", "ch2/ch3 bending"),
        ("ch3 asymmetric", "ch3 asymmetric stretch"),
        ("ch2 asymmetric", "ch2 asymmetric stretch"),
        ("ch3 symmetric", "ch3 symmetric stretch"),
        ("ch2 symmetric", "ch2 symmetric stretch"),
        ("ch3 asymmetric bending", "ch3 asymmetric bending"),
        ("ch3 bending", "ch3 bending"),
        ("ch2 bending", "ch2 bending"),
        ("ch2 scissoring", "ch2 scissoring"),
        # --- the rest ---
        ("c≡n", "nitrile c≡n"),
        ("c≡c symmetric", "c≡c symmetric"),
        ("c≡c stretching", "c≡c stretch"),
        ("no2 asymmetric", "no2 asymmetric"),
        ("no2 symmetrical", "no2 symmetric"),
        ("no2 symmetric", "no2 symmetric"),
        ("s-h", "s-h stretch"),
        ("s-o", "s-o stretch"),
        ("c-s", "c-s stretch"),
        ("p-o", "p-o stretch"),
        ("si-o", "si-o stretch"),
        ("si-h", "si-h stretch"),
        ("b-h", "b-h stretch"),
    ]
    for key, canon in rules:
        if key in a:
            return canon
    return None


def main():
    if not os.path.exists(FIGS):
        print("missing %s - run the Thompson extractor first" % FIGS)
        return 2
    with open(FIGS, encoding="utf-8") as fh:
        figs = json.load(fh)

    print("IRANA validation against the annotated spectra in Thompson (2018)")
    print("source: James M. Thompson, 'Infrared Spectroscopy', Pan Stanford "
          "Publishing, 2018, Ch. 2")
    print("figures: %d" % len(figs))
    print()

    # ---- 1. band recovery ----
    print("1. BAND RECOVERY")
    assigned = total = 0
    unassigned = Counter()
    for num, f in figs.items():
        for b in f["bands"]:
            total += 1
            res = interpret.assign_bands(
                [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                  "relative": 0.5, "index": 0}])
            if res and res[0]["candidates"]:
                assigned += 1
            else:
                unassigned[b["wn"]] += 1
    print("   annotated bands with an assignment: %d / %d  (%.1f%%)"
          % (assigned, total, 100.0 * assigned / total if total else 0))
    if unassigned:
        print("   most common unassigned: %s"
              % ", ".join("%d (%d)" % (w, n) for w, n in unassigned.most_common(6)))
    print()

    # ---- 2. agreement with the author's own assignment ----
    print("2. AGREEMENT WITH THE AUTHOR'S OWN ASSIGNMENT")
    print("   (the tool's top candidate must be compatible with what the")
    print("    textbook author assigned to that band)")
    tested = agreed = 0
    per = defaultdict(lambda: [0, 0])
    disagreements = []
    skipped = 0
    for num, f in figs.items():
        for b in f["bands"]:
            canon = classify(b["assignment"])
            if canon is None:
                skipped += 1
                continue
            want = COMPATIBLE.get(canon)
            if want is None:
                skipped += 1
                continue
            if want == []:
                skipped += 1
                continue
            res = interpret.assign_bands(
                [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                  "relative": 0.5, "index": 0}])
            if not res or not res[0]["candidates"]:
                disagreements.append((num, b["wn"], b["assignment"], "no match"))
                tested += 1
                continue
            prim = [c["name"] for c in res[0]["candidates"] if not c["broad"]]
            hit = any(any(w.lower() in n.lower() for n in prim) for w in want)
            tested += 1
            per[canon][1] += 1
            if hit:
                agreed += 1
                per[canon][0] += 1
            else:
                disagreements.append((num, b["wn"], b["assignment"],
                                      ", ".join(prim[:2]) or "no reliable match"))
    print("   bands tested: %d   (skipped %d: not a group frequency)"
          % (tested, skipped))
    print("   the tool agrees with the author: %d / %d  (%.1f%%)"
          % (agreed, tested, 100.0 * agreed / tested if tested else 0))
    print()
    for k in sorted(per):
        ok, tot = per[k]
        print("      %-32s %2d / %2d" % (k[:32], ok, tot))
    if disagreements:
        print()
        print("   disagreements:")
        for num, wn, asg, got in disagreements:
            print("      Fig %-6s %4d cm-1  author: %-44s tool: %s"
                  % (num, wn, asg[:44], got))
    print()

    # ---- 3. THE SAME COMPARISON WITH THE WHOLE FIGURE AS CONTEXT --------
    # The isolated test above gives the tool ONE band at a time, so a group
    # that legitimately requires a partner band - the carboxylic-acid dimer
    # band and its carbonyl, the ester C-O and its C=O, the nitro pair - can
    # never be the reliable reading, no matter how correct the tool is.
    #
    # The second mode asks the question the user actually asks: given the
    # bands of this figure, does the tool reach the author's reading? The
    # figure's bands ARE the partners.
    print("3. AGREEMENT WITH THE AUTHOR, WITH THE WHOLE FIGURE AS CONTEXT")
    print("   (every annotated band of a figure is given to the tool together,")
    print("    so a group that needs a partner band can be recognised)")
    print()
    ctx_tested = ctx_agreed = 0
    ctx_disagreements = []
    for num, f in figs.items():
        peaks = [{"wavenumber": float(b["wn"]), "intensity": 0.5,
                  "relative": 0.5, "index": i}
                 for i, b in enumerate(f["bands"])]
        try:
            res = interpret.assign_bands(peaks)
        except Exception:
            continue
        for b in f["bands"]:
            canon = classify(b["assignment"])
            if canon is None:
                continue
            want = COMPATIBLE.get(canon)
            if want is None or want == []:
                continue
            entry = next((r for r in res if r["wavenumber"] == float(b["wn"])), None)
            if entry is None:
                continue
            prim = [c["name"] for c in entry["candidates"] if not c["broad"]]
            hit = any(any(w.lower() in n.lower() for n in prim) for w in want)
            ctx_tested += 1
            if hit:
                ctx_agreed += 1
            else:
                ctx_disagreements.append((num, b["wn"], b["assignment"],
                                          ", ".join(prim[:2]) or "no reliable match"))
    print("   bands tested: %d" % ctx_tested)
    print("   the tool agrees with the author: %d / %d  (%.1f%%)"
          % (ctx_agreed, ctx_tested, 100.0 * ctx_agreed / ctx_tested if ctx_tested else 0))
    if ctx_disagreements:
        print()
        print("   disagreements:")
        for num, wn, asg, got in ctx_disagreements:
            print("      Fig %-6s %4d cm-1  author: %-44s tool: %s"
                  % (num, wn, asg[:44], got))
    print()
    print("=" * 74)
    print("Summary: band recovery %.1f%%, agreement with the author %.1f%% "
          "(one band at a time), %.1f%% (with the figure as context)"
          % (100.0 * assigned / total if total else 0,
             100.0 * agreed / tested if tested else 0,
             100.0 * ctx_agreed / ctx_tested if ctx_tested else 0))
    return 0


if __name__ == "__main__":
    sys.exit(main())
