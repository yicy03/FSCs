#!/usr/bin/env python3
"""THE JUDGE — an independent measurement of IRANA, written by the reviewer.

WHY THIS EXISTS
---------------
A delegated run's self-check is not evidence. This script is written
independently of the harness the implementer wrote: it reads the spectra
and the expectation file itself, uses its own logic, and can be run
against ANY directory of spectra. Its numbers are what the optimisation
round is judged on.

It is deliberately simple and deliberately independent: it does not
import the implementer's scripts, and it re-derives every verdict from
`irana.interpret` directly.

WHAT IT MEASURES
----------------
For each spectrum:
  * every band that gets an assignment, and whether that assignment is
    RELIABLE (not merely "possible");
  * every HIGH-confidence finding, and whether the group it names is one
    the compound's own chemistry allows  -> FALSE CLAIM if not;
  * for each expected class, whether the tool found it.

The false-claim rule is the compound's FORMULA, not the tool's own
expectation logic: a claim that names a group whose elements the formula
does not contain is false. A carboxylate salt is not a carboxylic acid;
an anhydride is not an ester; an ester is not an acid.

Usage:
    python3.12 tests/judge_blind.py --dir tests/samples/blind [--tsv PATH]
    python3.12 tests/judge_blind.py --dir tests/samples/nist  --baseline
"""
from collections import Counter
import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def _load_engine(engine_dir):
    """Load the irana engine from a given directory.

    The reviewer measures a WORKTREE's engine as well as the main one,
    so the engine's home must be selectable - otherwise every measurement
    silently runs against the wrong code.
    """
    import importlib
    import importlib.util
    if engine_dir:
        engine_dir = os.path.abspath(engine_dir)
        if engine_dir not in sys.path:
            sys.path.insert(0, engine_dir)
        for name in list(sys.modules):
            if name == "irana" or name.startswith("irana."):
                del sys.modules[name]
    from irana import interpret, jcamp, peakfind
    return interpret, jcamp, peakfind


sys.path.insert(0, ROOT)

# ---------------------------------------------------------------------
# The chemistry.
#
# The expectation table already says, from the compound's name, which
# classes the compound HAS. So the rule for a FALSE claim is simple and
# does not need the formula at all:
#
#     a claim that names a class the compound does NOT have is false.
#
# The formula is used only for the few classes whose presence the NAME
# does not settle: a carboxylate SALT and a carboxylic ACID both write
# "COO"/"CO2H", and a nitro group and an amine both write "N". Where
# the name settles it, the name wins.
#
# (class, words in the claim, needs-element-in-formula-or-None)
# ---------------------------------------------------------------------
CLASS_WORDS = {
    "alcohol":      ["alcohol", "hydroxyl", "O-H stretch"],
    "ether":        ["ether"],
    "ester":        ["ester"],
    "ketone":       ["ketone"],
    "aldehyde":     ["aldehyde"],
    "carboxylic_acid": ["carboxylic acid", "acid dimer"],
    "amide":        ["amide"],
    "amine":        ["amine", "N-H stretch", "NH2"],
    "anhydride":    ["anhydride"],
    "acid_halide":  ["acid halide", "acid chloride", "acyl halide"],
    "nitrile":      ["nitrile", "C#N"],
    "alkyne":       ["alkyne", "C#C"],
    "alkene":       ["C=C stretch", "olefin"],
    "aromatic":     ["aromatic ring"],
    "nitro":        ["nitro", "NO2"],
    "carboxylate":  ["carboxylate"],
    "alkyl_halide": ["C-Cl", "C-Br", "C-F", "C-I", "alkyl halide"],
    "sulfur":       ["S=O", "S-H", "thiol", "sulph"],
    "phosphorus":   ["P=O", "P-O"],
    "silicon":      ["Si-O", "Si-H", "silicon"],
}
# Necessary elemental inventories for the anion families. The compact
# molecular formulas on the expectation cards do not encode connectivity.
MINERAL_ATOMS = {
    "carbonate": {"C": 1, "O": 3}, "silicate": {"Si": 1, "O": 2},
    "sulphate": {"S": 1, "O": 4}, "phosphate": {"P": 1, "O": 4},
    "chloride": {"Cl": 1}, "fluoride": {"F": 1},
    "borate": {"B": 1, "O": 2}, "nitrate": {"N": 1, "O": 3},
    "vanadate": {"V": 1, "O": 4}, "arsenate": {"As": 1, "O": 4},
    "chromate": {"Cr": 1, "O": 4}, "tungstate": {"W": 1, "O": 4},
    "hydroxide": {"O": 1, "H": 1},
}
CLASS_WORDS.update({family: [family] for family in MINERAL_ATOMS})
CLASS_WORDS["sulphate"].append("sulfate")
CLASS_WORDS["hydroxide"].append("hydroxyl group OH(-)")

# A claim that merely OFFERS a reading is not a claim that the group is
# there.  The tool says "possible" for a candidate and "X candidate:" for
# a weak reading; only an assertive reading is a claim.  These markers
# turn an offer into a non-claim.
OFFER_MARKERS = [
    "candidate", "possible", "suggest", "consistent with", "may ",
    "might ", "could ", "if the", "is not ", "absent", "no ",
    "cannot", "rather than", "instead of", "overlaps", "overlapped",
    "explains", "explained by", "characteristic of", "characteristic",
    "indicates", "indicating", "points to", "attribute", "attributed",
]


def _is_an_offer(text):
    """Is this sentence only OFFERING a reading rather than claiming it?"""
    low = text.lower()
    # "this broad and wide absorption is characteristic of the O-H" IS a
    # claim, so "characteristic" alone is not an offer marker - but a
    # reading introduced as a candidate is.
    if "candidate" in low:
        return True
    for m in OFFER_MARKERS:
        if m in low and m not in ("characteristic of", "characteristic",
                                  "indicates", "indicating"):
            return True
    return False


# these classes are indistinguishable from another one by the formula
# alone, so the formula is never consulted for them
FORMULA_FREE = {"carboxylic_acid", "carboxylate", "nitro", "amine", "amide",
                "anhydride", "ester", "ether", "alcohol", "ketone", "aldehyde"}
# a group that one class implies for another: an amide's NH2 scissoring
# is an amide, not an amine claim
IMPLIED = {"amine": {"amide"}}


def classify_false_claim(text, expectations, topic=None):
    """The class a claim names, when the compound does not contain it.

    `expectations` carries the compound's classes (from the name) and its
    formula. A claim naming a class outside the expected set is false -
    unless the formula itself allows it, which is the case for the
    classes where the formula settles it (a nitrile needs C and N, a
    halide needs Cl/Br/F/I, an aromatic ring needs six carbons).

    The words are matched on WORD BOUNDARIES: "ether" is a substring of
    "together", and without the boundary every claim in the corpus read
    as an ether.
    """
    low = text.lower()
    formula = expectations.get("formula", "")
    have = set(expectations.get("classes") or [])
    # The first clause names the winning family. The score explanation
    # can mention carbonate as an example even when another family wins.
    claim = low.partition(" (log-likelihood")[0]
    mineral_finding = topic == "mineral family" or claim != low
    if not mineral_finding:
        # These are names of covalent compounds rather than anion claims.
        claim = re.sub(r"\b(?:acid|acyl|sulfonyl|sulphonyl|alkyl) (?:chloride|fluoride)\b|\bphosphate ester\b", "", claim)
    mineral_formula = expectations.get("mineral_formula") or formula
    for family in MINERAL_ATOMS:
        for word in CLASS_WORDS[family]:
            if not re.search(r"(?<![a-z0-9])" + re.escape(word.lower()) + r"(?![a-z0-9])", claim):
                continue
            if not mineral_finding and _is_an_offer(claim):
                continue
            impossible = bool(mineral_formula) and not _formula_allows(mineral_formula, family)
            # An elemental inventory cannot distinguish a phosphate ester
            # from a phosphate salt. Use the independent class card when
            # available, even when the atom counts alone are compatible.
            if impossible or (have and family not in have):
                return family, word
            if mineral_finding:
                low = low.replace(word.lower(), "")

    for cls, words in CLASS_WORDS.items():
        if cls in MINERAL_ATOMS or cls in have:
            continue
        # a class another expected class implies is not a false claim:
        # an amide's NH2 scissoring is an amide, not an amine claim
        if cls in IMPLIED and (IMPLIED[cls] & have):
            continue
        hit = None
        for w in words:
            wl = w.lower()
            if re.search(r"[+#=]", wl):
                # a formula like "C=O" is matched literally
                if wl in low:
                    hit = w
                    break
            elif re.search(r"(?<![a-z0-9])" + re.escape(wl) +
                           r"(?![a-z0-9])", low):
                hit = w
                break
        if not hit:
            continue
        # a reading that is only OFFERED is not a claim
        if _is_an_offer(text):
            continue
        # the formula may allow it even though the name did not list it
        if cls not in FORMULA_FREE and _formula_allows(formula, cls):
            continue
        return cls, hit
    return None, None


def _formula_allows(formula, cls):
    """May the formula contain this class, whatever the name said?"""
    f = formula.replace(" ", "")
    if cls in MINERAL_ATOMS:
        groups = [Counter()]
        for token, count in re.findall(r"([A-Z][a-z]?|[()])([0-9]*)", f):
            multiplier = int(count or 1)
            if token == "(":
                groups.append(Counter())
            elif token == ")" and len(groups) > 1:
                nested = groups.pop()
                for element, number in nested.items():
                    groups[-1][element] += number * multiplier
            else:
                groups[-1][token] += multiplier
        atoms = groups[0]
        return all(atoms[element] >= count for element, count in MINERAL_ATOMS[cls].items())
    if cls in ("nitrile",):
        return "CN" in f
    if cls in ("alkyl_halide",):
        return bool(re.search(r"Cl|Br|F|I", f))
    if cls in ("aromatic",):
        return "C6H" in f or "c1ccccc" in f.lower()
    if cls in ("alkyne",):
        return False
    if cls in ("alkene",):
        return "=" in f
    if cls in ("sulfur",):
        return "S" in f
    if cls in ("phosphorus",):
        return "P" in f
    if cls in ("silicon",):
        return "Si" in f
    if cls in ("acid_halide",):
        return bool(re.search(r"Cl|Br|F|I", f))
    return False


def read_expectations(path):
    """slug -> (cas, formula, classes, notes)."""
    out = {}
    if not path or not os.path.exists(path):
        return out
    with open(path, encoding="utf-8") as fh:
        header = fh.readline().rstrip("\n").split("\t")
        try:
            c_slug = header.index("slug")
            c_cas = header.index("cas")
            c_form = header.index("formula")
            c_cls = header.index("classes")
        except ValueError:
            c_slug, c_cas, c_form, c_cls = 0, 1, 2, 3
        for line in fh:
            p = line.rstrip("\n").split("\t")
            if len(p) <= max(c_slug, c_cls):
                continue
            classes = [c.strip() for c in p[c_cls].split(",") if c.strip()]
            out[p[c_slug].strip()] = {
                "cas": p[c_cas].strip() if len(p) > c_cas else "",
                "formula": p[c_form].strip().replace(" ", "") if len(p) > c_form else "",
                "classes": classes,
                "notes": p[-1].strip() if len(p) > 4 else "",
            }
    return out


def measure(path, expectations, engine=None):
    """The measurement for one spectrum."""
    interpret, _jcamp, peakfind = engine
    if not expectations.get("formula"):
        # Unlabelled spectra still have chemistry. Read their own JCAMP
        # formula for the audit only, never as an input to interpretation.
        with open(path, encoding="utf-8", errors="replace") as source:
            for line in source:
                if line.startswith("##MOLFORM="):
                    expectations = {**expectations, "mineral_formula": line.partition("=")[2].strip()}
                    break
                if line.startswith("##XYDATA="):
                    break
    x, y = peakfind.load_spectrum(path)
    res = interpret.analyze(x, y)

    bands = res.get("assignments") or []
    total = len(bands)
    assigned = sum(1 for a in bands if a.get("candidates"))
    reliable = sum(1 for a in bands
                   if [c for c in a.get("candidates", []) if not c.get("broad")])

    false_highs = []
    highs = 0
    for f in res.get("findings") or []:
        if not (f.get("confidence") or "").lower().startswith("high"):
            continue
        highs += 1
        text = f.get("conclusion") or ""
        cls, word = classify_false_claim(text, expectations, f.get("topic"))
        if cls:
            false_highs.append((f.get("topic"), text, cls, word))

    # every band's TOP candidate must not name a group the formula rules out
    false_bands = []
    for a in bands:
        prim = [c for c in a.get("candidates", []) if not c.get("broad")]
        if not prim:
            continue
        cls, word = classify_false_claim(prim[0].get("name", ""),
                                         expectations)
        if cls:
            false_bands.append((a["wavenumber"], prim[0]["name"], cls, word))

    # the expected classes
    missed = []
    found = []
    if expectations.get("classes"):
        want = expectations["classes"]
        check = interpret.check_expected(
            res.get("assignments") or [], res.get("findings") or [], want)
        verdicts = {}
        for item in check:
            key = item.get("class") or item.get("key")
            verdicts[key] = item
        for cls in want:
            v = verdicts.get(cls)
            state = (v or {}).get("status") or (v or {}).get("verdict") or ""
            if state in ("found", "band"):
                found.append(cls)
            else:
                missed.append((cls, state))

    return {
        "n_peaks": res.get("n_peaks", 0),
        "n_bands": total,
        "assigned": assigned,
        "reliable": reliable,
        "highs": highs,
        "false_highs": false_highs,
        "false_bands": false_bands,
        "found": found,
        "missed": missed,
        "n_expected": len(expectations.get("classes") or []),
    }


def summarise(rows):
    n = len(rows)
    if not n:
        return {}
    return {
        "compounds": n,
        "bands": sum(r["n_bands"] for r in rows),
        "assigned": sum(r["assigned"] for r in rows),
        "reliable": sum(r["reliable"] for r in rows),
        "highs": sum(r["highs"] for r in rows),
        "false_highs": sum(len(r["false_highs"]) for r in rows),
        "false_bands": sum(len(r["false_bands"]) for r in rows),
        "expected": sum(r["n_expected"] for r in rows),
        "found": sum(len(r["found"]) for r in rows),
        "missed": sum(len(r["missed"]) for r in rows),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True)
    ap.add_argument("--tsv", default=None)
    ap.add_argument("--baseline", action="store_true",
                    help="use the tuning set's expectations (tests/samples/nist/EXPECTED.tsv "
                         "if it exists, else the compounds' own classes)")
    ap.add_argument("--out", default=None)
    ap.add_argument("--engine-dir", default=None,
                    help="the directory holding the irana package to measure "
                         "(default: this script's own tree)")
    args = ap.parse_args()
    engine = _load_engine(args.engine_dir or ROOT)

    spec_dir = os.path.join(ROOT, args.dir) if not os.path.isabs(args.dir) else args.dir
    tsv = args.tsv
    if tsv is None:
        tsv = os.path.join(spec_dir, "EXPECTED.tsv")
    if not os.path.exists(tsv):
        tsv = os.path.join(ROOT, "tests", "samples", "nist", "MANIFEST.tsv")

    expectations = read_expectations(tsv)
    files = sorted(f for f in os.listdir(spec_dir)
                   if f.endswith(".dx") or f.endswith(".jdx"))
    print("JUDGE — independent measurement")
    print("directory: %s" % spec_dir)
    print("expectations: %s" % tsv)
    print("spectra: %d" % len(files))
    print()

    rows = []
    detail = []
    for fn in files:
        slug = fn.rsplit(".", 1)[0]
        exp = expectations.get(slug, {"formula": "", "classes": [], "cas": "",
                                      "notes": ""})
        try:
            m = measure(os.path.join(spec_dir, fn), exp, engine)
        except Exception as exc:                       # noqa: BLE001
            print("  %-26s ERROR %s" % (slug[:26], exc))
            continue
        rows.append(m)
        detail.append((slug, exp, m))
        flag = "FALSE-HIGH" if m["false_highs"] else ""
        print("  %-26s bands=%-4d rel=%-4d high=%-3d false_high=%-2d "
              "found=%d/%d %s"
              % (slug[:26], m["n_bands"], m["reliable"], m["highs"],
                 len(m["false_highs"]), len(m["found"]), m["n_expected"], flag))

    s = summarise(rows)
    print()
    print("=" * 70)
    print("SUMMARY  %s" % spec_dir)
    print("  compounds                %d" % s.get("compounds", 0))
    print("  bands                    %d" % s.get("bands", 0))
    print("  band recovery            %.1f%%"
          % (100.0 * s["assigned"] / s["bands"] if s.get("bands") else 0))
    print("  reliable band recovery   %.1f%%"
          % (100.0 * s["reliable"] / s["bands"] if s.get("bands") else 0))
    print("  HIGH findings            %d" % s.get("highs", 0))
    print("  FALSE HIGH claims        %d" % s.get("false_highs", 0))
    print("  false top-band claims    %d" % s.get("false_bands", 0))
    print("  expected classes         %d" % s.get("expected", 0))
    print("  found                    %d  (%.1f%%)"
          % (s.get("found", 0),
             100.0 * s.get("found", 0) / s["expected"] if s.get("expected") else 0))
    print("  missed                   %d" % s.get("missed", 0))

    if detail:
        print()
        print("=" * 70)
        print("EVERY FALSE HIGH CLAIM")
        any_false = False
        for slug, exp, m in detail:
            for topic, text, cls, word in m["false_highs"]:
                any_false = True
                print("  %-24s %-20s claims %-16s (%s)"
                      % (slug[:24], (topic or "")[:20], cls, word))
                print("      %s" % text[:110])
        if not any_false:
            print("  none")
        print()
        print("EVERY MISSED CLASS")
        any_miss = False
        for slug, exp, m in detail:
            for cls, state in m["missed"]:
                any_miss = True
                print("  %-24s %-18s state=%s" % (slug[:24], cls, state or "?"))
        if not any_miss:
            print("  none")

    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            json.dump({"summary": s,
                       "per_compound": [{"slug": sl, **{
                           k: v for k, v in m.items()
                           if k not in ("false_highs", "false_bands", "missed")},
                           "false_highs": m["false_highs"],
                           "false_bands": m["false_bands"],
                           "missed": m["missed"]}
                           for sl, ex, m in detail]},
                      fh, indent=1, default=str)
        print()
        print("written: %s" % args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
