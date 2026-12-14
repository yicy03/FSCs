"""Rebuild the forward candidate pool with every compound's expected classes.

The candidate list grew across rounds and one rewrite replaced the file,
which left most of the downloaded spectra without their expected classes
recorded. Without those labels a later round cannot choose samples and
the pool sweep cannot tell an over-claim from a correct confirmation.

This merges every known list - the committed one, the current one and
any per-round list - keyed by slug, and writes the union. Where two
sources disagree the classes are unioned rather than one being dropped,
because a compound can legitimately exercise more than one class.
"""
import csv
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SAMPLES = ROOT / "tests" / "samples" / "forward"


def rows_from_tsv(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as fh:
        return list(csv.DictReader(fh, delimiter="\t"))


def rows_from_py():
    """The candidate tuples inside select_forward_set.py.

    They are written as ("slug", "Name", ["alias"], ["class"], "why"),
    and they span several lines, so the module is parsed rather than
    split on commas.
    """
    import ast
    src = (ROOT / "tests" / "select_forward_set.py").read_text(encoding="utf-8")
    out = []
    try:
        tree = ast.parse(src)
    except SyntaxError:
        return out
    for node in ast.walk(tree):
        if not isinstance(node, ast.Tuple) or len(node.elts) < 4:
            continue
        try:
            slug = ast.literal_eval(node.elts[0])
            name = ast.literal_eval(node.elts[1])
        except Exception:
            continue
        if not isinstance(slug, str) or not slug.startswith("fb_"):
            continue
        aliases, classes, why = [], [], ""
        for el in node.elts[2:]:
            try:
                val = ast.literal_eval(el)
            except Exception:
                continue
            if isinstance(val, list) and not aliases:
                aliases = [str(v) for v in val]
            elif isinstance(val, list):
                classes = [str(v) for v in val]
            elif isinstance(val, str) and not why:
                why = val
        out.append({"slug": slug, "name": str(name),
                    "aliases": "|".join(aliases),
                    "classes": ",".join(classes), "why": why})
    return out


def main():
    pool = {}

    def add(r, src):
        slug = (r.get("slug") or "").strip()
        if not slug:
            return
        cls = [c.strip() for c in (r.get("classes") or "").split(",") if c.strip()]
        e = pool.setdefault(slug, {"slug": slug, "name": r.get("name", ""),
                                   "aliases": r.get("aliases", ""),
                                   "classes": [], "why": "", "src": set()})
        e["src"].add(src)
        for c in cls:
            if c not in e["classes"]:
                e["classes"].append(c)
        if not e["name"]:
            e["name"] = r.get("name", "")
        if not e["aliases"]:
            e["aliases"] = r.get("aliases", "")
        if r.get("why") and not e["why"]:
            e["why"] = r["why"]

    for r in rows_from_py():
        add(r, "select_forward_set.py")
    for r in rows_from_tsv(SAMPLES / "CANDIDATES.tsv"):
        add(r, "CANDIDATES.tsv")
    for d in sorted(SAMPLES.glob("round*")):
        for r in rows_from_tsv(d / "CANDIDATES.tsv"):
            add(r, d.name)
    try:
        committed = subprocess.check_output(
            ["git", "-C", str(ROOT), "show", "HEAD:tests/samples/forward/CANDIDATES.tsv"],
            stderr=subprocess.DEVNULL).decode("utf-8", "replace")
        import io
        for r in csv.DictReader(io.StringIO(committed), delimiter="\t"):
            add(r, "committed")
    except Exception:
        pass

    have = {f[:-3] for f in os.listdir(SAMPLES) if f.endswith(".dx")}
    labelled = [e for e in pool.values() if e["classes"]]
    downloaded = [e for e in labelled if e["slug"] in have]

    out = SAMPLES / "POOL.tsv"
    with open(out, "w", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["slug", "name", "aliases", "classes",
                                          "downloaded", "why"],
                           delimiter="\t", lineterminator="\n")
        w.writeheader()
        for e in sorted(labelled, key=lambda x: x["slug"]):
            w.writerow({"slug": e["slug"], "name": e["name"],
                        "aliases": e["aliases"], "classes": ",".join(e["classes"]),
                        "downloaded": "yes" if e["slug"] in have else "no",
                        "why": e["why"]})
    print("pool entries      : %d" % len(pool))
    print("with classes      : %d" % len(labelled))
    print("downloaded+labelled: %d" % len(downloaded))
    print("written: %s" % out)

    import collections
    c = collections.Counter()
    for e in labelled:
        for x in e["classes"]:
            c[x] += 1
    print("\nclass coverage over the whole pool:")
    for k, v in c.most_common():
        print("  %-18s %d" % (k, v))
    missing = [k for k in sorted(__import__("irana").interpret.expected_classes())
               if k not in c]
    print("\nclasses with no pool entry: %s" % (", ".join(missing) if missing else "none"))
    return 0


if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))
    raise SystemExit(main())
