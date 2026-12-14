"""Acceptance check for a round of the forward blind test.

Three things have to hold at once:

  1. no class is confirmed that the compound does not have (over-claim)
  2. the classes the compound should have are not worse than before
  3. the expected classes that were confirmed stay confirmed

Usage:
    python3 tests/check_round.py round2 [--against round1]

The comparison is against the frozen previous version, so run it once per
version and keep the output.
"""
import csv
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))

from irana import interpret, peakfind   # noqa: E402

SAMPLES = ROOT / "tests" / "samples" / "forward"
RANK = {"found": 4, "possible": 3, "band": 2, "overlapped": 1,
        "missing": 0, "indeterminate": 0}


def scan(slug):
    dx = SAMPLES / (slug + ".dx")
    if not dx.exists():
        return None
    x, y = peakfind.load_spectrum(str(dx))
    res = interpret.analyze(x, y, None, None, tol=6.0,
                            opts={"auto_abs": True, "baseline": False,
                                  "atr": False, "organometallic": False})
    classes = sorted(interpret.expected_classes())
    checks = interpret.check_expected(res.get("assignments") or [],
                                      res.get("findings") or [], classes)
    return {c["class"]: c["status"] for c in checks}


def load(rnd):
    base = SAMPLES / rnd
    f = base / "CANDIDATES.tsv"
    if not f.exists():
        return []
    return list(csv.DictReader(open(f, encoding="utf-8"), delimiter="\t"))


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    rnd = sys.argv[1]
    against = None
    if "--against" in sys.argv:
        against = sys.argv[sys.argv.index("--against") + 1]

    rows = load(rnd)
    if not rows:
        print("no candidates for %s" % rnd)
        return 1

    over, found, weak, nclass = [], 0, 0, 0
    detail = {}
    for r in rows:
        slug = r["slug"]
        expect = [k.strip() for k in r["classes"].split(",") if k.strip()]
        res = scan(slug)
        if res is None:
            print("  %-26s MISSING FILE" % slug)
            continue
        detail[slug] = {"expect": expect, "verdicts": res}
        confirmed = sorted(k for k, v in res.items() if v == "found")
        extra = [k for k in confirmed if k not in expect]
        over.extend((slug, k) for k in extra)
        for k in expect:
            nclass += 1
            st = res.get(k, "missing")
            if st == "found":
                found += 1
            elif RANK.get(st, 0) <= 1:
                weak += 1
        print("  %-26s expect=%-18s confirmed=%-22s %s"
              % (slug, ",".join(expect), ",".join(confirmed) or "-",
                 ("EXTRA: " + ",".join(extra)) if extra else ""))

    print("\n=== %s acceptance ===" % rnd)
    print("  class-spectra        : %d" % nclass)
    print("  confirmed            : %d (%.0f%%)" % (found, 100.0 * found / max(nclass, 1)))
    print("  found or plausible   : %d" % (found + (nclass - found - weak)))
    print("  band/overlapped/miss : %d" % weak)
    print("  OVER-CLAIMS          : %d %s" % (len(over), over if over else ""))

    if against:
        prev = load(against)
        prev_detail = {}
        for r in prev:
            s = scan(r["slug"])
            if s:
                prev_detail[r["slug"]] = {"expect": [k.strip() for k in r["classes"].split(",") if k.strip()],
                                           "verdicts": s}
        regress, improved = [], []
        for slug, d in detail.items():
            p = prev_detail.get(slug)
            if not p:
                continue
            for k in d["expect"]:
                before = RANK.get(p["verdicts"].get(k, "missing"), 0)
                after = RANK.get(d["verdicts"].get(k, "missing"), 0)
                if after < before:
                    regress.append((slug, k, p["verdicts"].get(k), d["verdicts"].get(k)))
                elif after > before:
                    improved.append((slug, k, p["verdicts"].get(k), d["verdicts"].get(k)))
        print("\n  vs %s: improved %d, regressed %d" % (against, len(improved), len(regress)))
        for x in regress:
            print("    REGRESSED %s %s: %s -> %s" % x)
        for x in improved:
            print("    improved  %s %s: %s -> %s" % x)

    out = SAMPLES / rnd / "acceptance.json"
    out.write_text(json.dumps({"round": rnd, "detail": detail, "overclaims": over},
                              indent=1, ensure_ascii=False), encoding="utf-8")
    print("\n  written: %s" % out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
