#!/usr/bin/env python3
"""Set KB values by (group, range index, field) without needing the old text.

The strict patcher refuses a patch whose OLD value does not match
exactly, which is right for a value but painful for a long note.  This
one shows the CURRENT value and then replaces it, so the change is still
auditable.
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
    by_id = {g["id"]: g for g in kb["groups"]}
    for item in spec:
        gid = item["group"]
        idx = item["range"]
        field = item["field"]
        new = item["new"]
        g = by_id.get(gid)
        if g is None:
            print("REFUSED  %s: no such group" % gid)
            continue
        ranges = g["ranges"]
        if idx >= len(ranges):
            print("REFUSED  %s: no range %d" % (gid, idx))
            continue
        r = ranges[idx]
        old = r.get(field)
        if field in r:
            r[field] = new
        else:
            r[field] = new
        print("SET      %s[%d].%s" % (gid, idx, field))
        print("   old: %s" % (str(old)[:180]))
        print("   new: %s" % (str(new)[:180]))
    with open(KB_PATH, "w", encoding="utf-8") as fh:
        json.dump(kb, fh, indent=1, ensure_ascii=False)
        fh.write("\n")
    print("\nwritten")


if __name__ == "__main__":
    main()
