#!/usr/bin/env python3
"""Edit the knowledge base with explicit, auditable patches.

Every change is stated as (group_id, range_index, field, old, new) so the
edit is reviewable and the old value is verified before the new one is
written.  A patch whose OLD value does not match is refused, so a stale
patch cannot silently rewrite the wrong field.
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KB_PATH = os.path.join(ROOT, "data", "group_frequencies.json")


def load():
    with open(KB_PATH, encoding="utf-8") as fh:
        return json.load(fh)


def save(kb):
    with open(KB_PATH, "w", encoding="utf-8") as fh:
        json.dump(kb, fh, indent=1, ensure_ascii=False)
        fh.write("\n")


def apply(kb, patches):
    """patches: list of (group_id, range_index, field, old, new)."""
    by_id = {g["id"]: g for g in kb["groups"]}
    applied, refused = [], []
    for gid, idx, field, old, new in patches:
        g = by_id.get(gid)
        if g is None:
            refused.append("%s: no such group" % gid)
            continue
        ranges = g["ranges"]
        if idx >= len(ranges):
            refused.append("%s: no range %d" % (gid, idx))
            continue
        r = ranges[idx]
        if field in r:
            if r[field] != old:
                refused.append("%s[%d].%s is %r, not %r"
                               % (gid, idx, field, r[field], old))
                continue
            r[field] = new
        else:
            if old is not None:
                refused.append("%s[%d] has no %s (wanted %r)"
                               % (gid, idx, field, old))
                continue
            r[field] = new
        applied.append("%s[%d].%s: %r -> %r" % (gid, idx, field, old, new))
    return applied, refused


def main():
    kb = load()
    patches = json.load(open(sys.argv[1], encoding="utf-8"))
    applied, refused = apply(kb, patches)
    for line in applied:
        print("APPLIED  %s" % line)
    for line in refused:
        print("REFUSED  %s" % line)
    if refused:
        print("\n%d refused - nothing written" % len(refused))
        return 1
    save(kb)
    print("\n%d patches applied and written" % len(applied))
    return 0


if __name__ == "__main__":
    sys.exit(main())
