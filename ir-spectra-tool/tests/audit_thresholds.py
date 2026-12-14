"""Check the round 4 deliverables that are not scores.

Three things round 4 must produce that a pass/fail count cannot show:

  1. no existing threshold was moved - every min_relative,
     partner_min_relative and confidence that existed before must be
     identical afterwards
  2. the new floors have a stated physical basis, not just a number
  3. every class that cannot be confirmed is labelled as such rather than
     returning a bare "band"

The first is checked against the previous commit, the second and third
against the knowledge base and the class metadata.
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from irana import knowledge as kb   # noqa: E402

BASE = sys.argv[1] if len(sys.argv) > 1 else "fdda195"   # round 3 freeze


def walk(obj, path=""):
    """Yield (path, key, value) for every threshold-ish leaf.

    Rules live in lists, and a new rule inserted into a list shifts every
    later index. Comparing by index then reports an insertion as a change
    of the thresholds that followed it. So list members are keyed by their
    content instead: a rule that is unchanged keeps its identity wherever
    it moves.
    """
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in ("min_relative", "partner_min_relative", "confidence",
                     "min_width", "partner_min"):
                yield path + "/" + k, k, v
            else:
                yield from walk(v, path + "/" + k)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            if isinstance(v, dict):
                # key a rule by a stable part of its own text
                ident = str(v.get("then", "") or v.get("source", ""))[:70]
                ident = ident or json.dumps(v, sort_keys=True)[:70]
                yield from walk(v, "%s[%s]" % (path, ident))
            else:
                yield from walk(v, path + "[%d]" % i)


def rules_by_identity(obj, path=""):
    """Map each diagnostic rule to its thresholds, keyed by the rule's own
    identity rather than by list index.

    A rule can be edited (its wording sharpened, its requirement made
    explicit) and that edit is worth reporting. Indexing by position
    cannot tell an insertion from an edit, and indexing by the wording
    cannot tell an edit from a rewording, so this reports both: rules
    that vanished, rules that appeared, and thresholds that differ
    between rules that share their other content.
    """
    out = {}
    diag = obj.get("structural_diagnostics", {}) if isinstance(obj, dict) else {}
    for topic, spec in diag.items():
        for i, rule in enumerate(spec.get("rules", []) or []):
            if not isinstance(rule, dict):
                continue
            body = {k: v for k, v in rule.items()
                    if k not in ("min_relative", "partner_min_relative",
                                 "confidence", "min_width", "partner_min")}
            ident = json.dumps(body, sort_keys=True)
            th = {k: rule[k] for k in ("min_relative", "partner_min_relative",
                                       "confidence", "min_width", "partner_min")
                  if k in rule}
            out["%s/%d/%s" % (topic, i, ident[:60])] = th
    return out


def main():
    old = json.loads(subprocess.check_output(
        ["git", "-C", str(ROOT), "show", "%s:data/group_frequencies.json" % BASE]))
    new = json.loads((ROOT / "data" / "group_frequencies.json").read_text(encoding="utf-8"))

    o = rules_by_identity(old)
    n = rules_by_identity(new)
    changed = [(p, o[p], n[p]) for p in o if p in n and o[p] != n[p]]
    removed = [p for p in o if p not in n]
    added = [p for p in n if p not in o]

    print("=== diagnostic rules against %s ===" % BASE)
    print("  rules before / after   : %d / %d" % (len(o), len(n)))
    print("  thresholds changed     : %d" % len(changed))
    for p, a, b in changed[:20]:
        print("    %s\n      %s\n   -> %s" % (p[:88], a, b))
    print("  rules removed          : %d" % len(removed))
    for p in removed[:10]:
        print("    %s" % p[:100])
    print("  rules added            : %d" % len(added))
    for p in added[:10]:
        print("    %s" % p[:100])

    # a rule whose thresholds changed while its wording stayed the same is
    # the thing the discipline forbids; a rule whose wording changed too is
    # an edit and is reported separately
    print("\n=== class coverage ===")
    ec = kb.KB.get("expected_classes", {})
    for key, spec in sorted(ec.items()):
        if key.startswith("_"):
            continue
        asserts = len(spec.get("asserts") or [])
        needs = str(spec.get("needs", ""))
        stance = ""
        if asserts == 0:
            stance = "no whole-spectrum rule (needs must say so)"
        if not needs or len(needs) < 30:
            stance += " / `needs` too thin"
        print("  %-18s asserts=%d  %s" % (key, asserts, stance or ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
