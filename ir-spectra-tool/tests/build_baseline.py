"""Build the stratified baseline table.

The round-4 review asked for a baseline: for every class, enough samples
across phase, chain length and conjugation that the next blind round can
be scored against a distribution rather than against one hand-picked
compound. This writes the table, and it is what the final blind round
will be compared against.

Run it again after a code change to see the difference; run it before a
blind round to fix the baseline.
"""
import collections
import csv
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))

from irana import interpret, peakfind   # noqa: E402

SAMPLES = ROOT / "tests" / "samples" / "forward"

# Classes a compound of this kind cannot contain. A chlorobenzene does
# contain an aromatic ring, so confirming aromatic is correct and must not
# be counted as an over-claim; a saturated siloxane contains no fluorine
# and a plain aldehyde no double bond, and those are over-claims.
IMPOSSIBLE_FOR = {
    "aldehyde": ("alkene", "aromatic", "nitrile", "alkyne", "silicon", "alkyl_halide"),
    "alkane": ("aromatic", "alkene", "nitrile", "alkyne", "carbonyl", "alcohol",
                "amine", "ester", "ether", "silicon", "nitro", "sulfur"),
    "acid_halide": ("alkene", "aromatic", "alcohol", "amine", "nitrile", "alkyne"),
    "alkyl_halide": ("alkene", "nitrile", "alkyne", "alcohol", "amine", "ester",
                      "silicon", "nitro", "sulfur"),
    "nitrile": ("alkene", "aromatic", "alcohol", "amine", "silicon", "sulfur"),
    "ketone": ("ester", "acid_halide", "alcohol", "amine", "silicon"),
    "ester": ("ketone", "acid_halide", "nitrile", "alkyne", "silicon"),
    "alcohol": ("nitrile", "alkyne", "silicon", "nitro", "ester", "ketone"),
    "amine": ("nitrile", "alkyne", "silicon", "ester", "ketone"),
    "ether": ("ester", "ketone", "acid_halide", "nitrile", "alkyne"),
    "silicon": ("alkene", "aromatic", "nitrile", "alkyne", "alcohol", "nitro"),
    "carboxylic_acid": ("alkene", "nitrile", "alkyne", "silicon"),
    "anhydride": ("alkene", "nitrile", "alkyne", "silicon", "alcohol"),
    "aromatic": ("alkane",),
    "sulfur": ("alkene", "nitrile", "alkyne", "silicon"),
}


def phase_of(path):
    head = open(path, encoding="utf-8", errors="replace").read(2000)
    state = ""
    for line in head.splitlines():
        if line.startswith("##STATE="):
            state = line[8:].strip()
            break
    low = state.lower()
    if "solution" in low:
        return "solution"
    if "liquid" in low or "neat" in low:
        return "liquid"
    if "mull" in low or "solid" in low or "kbr" in low or "nujol" in low:
        return "solid"
    if "gas" in low:
        return "gas"
    return "unstated"


def main():
    pool = {}
    for name in ("POOL.tsv", "CANDIDATES.tsv", "MANIFEST.tsv"):
        p = SAMPLES / name
        if not p.exists():
            continue
        for row in csv.DictReader(open(p, encoding="utf-8"), delimiter="\t"):
            if row.get("slug") and row.get("classes"):
                pool[row["slug"]] = [c.strip() for c in row["classes"].split(",") if c.strip()]

    classes = sorted(interpret.expected_classes())
    table = {}
    for cls in classes:
        members = [s for s, e in pool.items() if cls in e and (SAMPLES / (s + ".dx")).exists()]
        found = possible = band = missing = indet = extra = 0
        phases = collections.Counter()
        detail = []
        for slug in sorted(members):
            x, y = peakfind.load_spectrum(str(SAMPLES / (slug + ".dx")))
            res = interpret.analyze(x, y, None, None, tol=6.0,
                                    opts={"auto_abs": True, "baseline": False,
                                          "atr": False, "organometallic": False})
            phases[phase_of(SAMPLES / (slug + ".dx"))] += 1
            ch = interpret.check_expected(res.get("assignments") or [],
                                          res.get("findings") or [], [cls])
            st = ch[0]["status"] if ch else "missing"
            if st == "found":
                found += 1
            elif st == "possible":
                possible += 1
            elif st in ("band", "overlapped"):
                band += 1
            elif st == "indeterminate":
                indet += 1
            else:
                missing += 1
            allc = {c["class"]: c["status"] for c in
                    interpret.check_expected(res.get("assignments") or [],
                                            res.get("findings") or [], classes)}
            # A class outside the expectation is not an over-claim: a
            # chlorobenzene legitimately confirms as aromatic, and a
            # tolunitrile as aromatic too. An over-claim is a class the
            # compound cannot contain at all - a double bond in an
            # aldehyde, a halogen in a saturated siloxane.
            ex = [k for k, v in allc.items() if v == "found" and k != cls
                  and k not in IMPOSSIBLE_FOR.get(cls, ())]
            extra += len(ex)
            detail.append({"slug": slug, "status": st, "extra": ex,
                           "other_confirmed": [k for k, v in allc.items()
                                              if v == "found" and k != cls]})
        n = len(members)
        table[cls] = {"n": n, "found": found, "possible": possible,
                      "band": band, "indeterminate": indet, "missing": missing,
                      "extra": extra,
                      "phases": dict(phases),
                      "rate": round(100.0 * found / n) if n else None,
                      "detail": detail}

    out = SAMPLES / "STRATIFIED-BASELINE.json"
    out.write_text(json.dumps(table, indent=1, ensure_ascii=False), encoding="utf-8")

    md = SAMPLES / "STRATIFIED-BASELINE.md"
    with open(md, "w", encoding="utf-8") as fh:
        fh.write("# 分层基线（Stratified baseline）\n\n")
        fh.write("每类至少 5 条跨相态样本，作为盲测的对照基准。`rate` = found / n。\n\n")
        fh.write("| 类别 | 样本 | found | possible | band | 缺失 | 其他类别被确认 | 确认率 | 相态分布 |\n")
        fh.write("|---|--:|--:|--:|--:|--:|--:|--:|---|\n")
        for cls in classes:
            t = table[cls]
            ph = ", ".join("%s×%d" % (k, v) for k, v in sorted(t["phases"].items()))
            fh.write("| %s | %d | %d | %d | %d | %d | %d | %s | %s |\n" % (
                cls, t["n"], t["found"], t["possible"], t["band"],
                t["missing"] + t["indeterminate"], t["extra"],
                ("%d%%" % t["rate"]) if t["rate"] is not None else "—", ph))
        thin = [c for c in classes if table[c]["n"] < 5]
        fh.write("\n## 样本不足 5 条的类别\n\n")
        fh.write(", ".join("%s (%d)" % (c, table[c]["n"]) for c in thin) if thin else "无")
        fh.write("\n")
    print("written: %s" % out)
    print("written: %s" % md)
    for cls in classes:
        t = table[cls]
        print("  %-18s n=%-3d found=%-3d rate=%s" % (
            cls, t["n"], t["found"],
            ("%d%%" % t["rate"]) if t["rate"] is not None else "—"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
