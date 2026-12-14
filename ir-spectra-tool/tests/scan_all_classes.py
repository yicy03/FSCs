"""Scan every expected class against a spectrum, and flag over-claims.

The forward blind rounds score the classes the compound is expected to
carry. That misses the most serious failure mode: the tool confirming a
class the compound does not have. This scan asks about every class and
reports the ones it would confirm, so a false "found" is visible.

Run it on a round directory and diff the result against the same scan on
the previous version.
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
    out = {}
    for c in checks:
        out[c["class"]] = c["status"]
    return out


def main():
    rounds = sys.argv[1:] or ["round1"]
    for rnd in rounds:
        base = SAMPLES / rnd
        cand = base / "CANDIDATES.tsv"
        if not cand.exists():
            print("no %s" % cand)
            continue
        rows = list(csv.DictReader(open(cand, encoding="utf-8"), delimiter="\t"))
        print("\n=== %s : full-class scan ===" % rnd)
        found_all = []
        for r in rows:
            slug = r["slug"]
            expect = [k.strip() for k in r["classes"].split(",") if k.strip()]
            res = scan(slug)
            if res is None:
                print("  %-26s (no file)" % slug)
                continue
            confirmed = sorted(k for k, v in res.items() if v == "found")
            extra = [k for k in confirmed if k not in expect]
            print("  %-26s expect=%-20s confirmed=%s%s"
                  % (slug, ",".join(expect), ",".join(confirmed) or "-",
                     ("   <-- EXTRA: " + ",".join(extra)) if extra else ""))
            for k in extra:
                found_all.append((slug, k))
        out = base / "full-scan.json"
        out.write_text(json.dumps(found_all, indent=1, ensure_ascii=False), encoding="utf-8")
        print("  extra confirmations written to %s" % out)


if __name__ == "__main__":
    raise SystemExit(main())
