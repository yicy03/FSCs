#!/usr/bin/env python3
"""Patch a STRUCTURAL DIAGNOSTIC rule in the knowledge base.

The rules live under structural_diagnostics, not under groups, so they
need their own patcher.  A rule is identified by the window it
matches, and the whole rule is replaced, so the change is auditable.
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KB_PATH = os.path.join(ROOT, "data", "group_frequencies.json")


def main():
    spec = json.load(open(sys.argv[1], encoding="utf-8"))
    with open(KB_PATH, encoding="utf-8") as fh:
        kb = json.load(fh)
    blocks = kb["structural_diagnostics"]
    applied, refused = [], []
    for item in spec:
        category = item["category"]
        window = item["match"]
        new = item["new"]
        block = blocks.get(category)
        if block is None:
            refused.append("%s: no such category" % category)
            continue
        hit = None
        for rule in block.get("rules", []):
            if rule.get("bands") == window:
                hit = rule
                break
        if hit is None:
            refused.append("%s: no rule with bands %s" % (category, window))
            continue
        old = json.dumps(hit, sort_keys=True)
        hit.clear()
        hit.update(new)
        applied.append("%s: %s -> %s" % (category, old[:150],
                                          json.dumps(new, sort_keys=True)[:150]))
    for line in applied:
        print("APPLIED  %s" % line)
    for line in refused:
        print("REFUSED  %s" % line)
    if refused:
        print("\n%d refused - nothing written" % len(refused))
        return 1
    with open(KB_PATH, "w", encoding="utf-8") as fh:
        json.dump(kb, fh, indent=1, ensure_ascii=False)
        fh.write("\n")
    print("\n%d rules patched and written" % len(applied))
    return 0


if __name__ == "__main__":
    sys.exit(main())
